#!/usr/bin/env node
/**
 * provision-judge0-vm.mjs — Provision a clean Oracle Cloud VM with Judge0 CE
 *
 * Standalone script — fully decoupled from provision-vm.mjs.
 * Launches an Ubuntu 24.04 free-tier VM, installs Docker, deploys Judge0,
 * and prints the connection info for you to configure the judge0-proxy Worker.
 *
 * === CRITICAL: This VM is INFRASTRUCTURE, not an AI-accessible endpoint ===
 * No remote_connect block is printed. The AI should never SSH into this VM.
 * You manually wire the IP + token into workers/judge0-proxy.js.
 *
 * Usage:
 *   node provision-judge0-vm.mjs                     # Interactive
 *   node provision-judge0-vm.mjs --inbound-cidr 0.0.0.0/0   # WIDER ACCESS
 *   node provision-judge0-vm.mjs --help              # Show help
 *
 * Prerequisites:
 *   1. Oracle Cloud account (free tier) — https://signup.cloud.oracle.com
 *   2. OCI CLI installed — https://docs.oracle.com/en-us/iaas/Content/API/SDKDocs/cliinstall.htm
 *   3. OCI CLI configured — run `oci setup config` with your API key
 *
 * Security notes:
 *   - The script generates a random AUTH_TOKEN for Judge0
 *   - By default, port 2358 is open to 0.0.0.0/0 (you must restrict it post-provision)
 *   - Restrict to only the Puter Worker's IP ranges via the OCI Console or CLI:
 *     oci network security-list update ... --ingress-security-rules '...'
 *   - This VM has NO security/pentest tooling — it's a clean Judge0 host only
 */

import { execSync } from 'node:child_process';
import { existsSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { randomUUID } from 'node:crypto';

// ─── Colors ───

const C = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  cyan: '\x1b[36m',
  blue: '\x1b[34m',
};

function log(msg) {
  console.log(`${C.dim}│${C.reset} ${msg}`);
}

function step(msg) {
  console.log(`\n${C.bold}${C.cyan}◆${C.reset} ${C.bold}${msg}${C.reset}`);
}

function ok(msg) {
  console.log(`  ${C.green}✔${C.reset} ${msg}`);
}

function warn(msg) {
  console.log(`  ${C.yellow}⚠${C.reset} ${msg}`);
}

function fail(msg) {
  console.log(`  ${C.red}✖${C.reset} ${msg}`);
}

function heading(msg) {
  console.log(`\n${C.bold}${C.blue}━━━ ${msg} ━━━${C.reset}\n`);
}

// ─── Helpers ───

function run(cmd, opts = {}) {
  try {
    const stdout = execSync(cmd, {
      encoding: 'utf-8',
      maxBuffer: 10 * 1024 * 1024,
      timeout: opts.timeout || 60000,
      windowsHide: true,
      ...opts,
    });
    return { stdout: stdout.trim(), stderr: '', exitCode: 0 };
  } catch (err) {
    return {
      stdout: (err.stdout || '').toString().trim(),
      stderr: (err.stderr || '').toString().trim(),
      exitCode: err.status ?? 1,
    };
  }
}

function runOci(args, opts = {}) {
  const cmd = `oci ${args.join(' ')} --output json`;
  const result = run(cmd, opts);
  if (result.exitCode !== 0) {
    throw new Error(`OCI command failed: oci ${args.join(' ')}\n  ${result.stderr || result.stdout}`);
  }
  return JSON.parse(result.stdout || '{}');
}

function prompt(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(`  ${C.cyan}?${C.reset} ${question} `, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

async function confirm(question, defaultYes = true) {
  const hint = defaultYes ? '[Y/n]' : '[y/N]';
  const answer = await prompt(`${question} ${hint}`);
  if (!answer) return defaultYes;
  return answer.toLowerCase() === 'y' || answer.toLowerCase() === 'yes';
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

// ─── Generate a secure random token ───

function generateAuthToken() {
  return randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, '');
}

// ════════════════════════════════════════════════════════════════════════════
//  Phase 1: Check Dependencies
// ════════════════════════════════════════════════════════════════════════════

async function checkDependencies() {
  heading('Phase 1: Checking Prerequisites');

  step('Checking OCI CLI...');
  const ociCheck = run('oci --version');
  if (ociCheck.exitCode !== 0) {
    fail('OCI CLI is not installed or not on PATH.');
    log('');
    log('Install it from:');
    log('  https://docs.oracle.com/en-us/iaas/Content/API/SDKDocs/cliinstall.htm');
    log('');
    log('After installation, run:');
    log('  oci setup config');
    log('');
    process.exit(1);
  }
  ok(`OCI CLI ${ociCheck.stdout}`);

  step('Checking OCI CLI configuration...');
  try {
    const configCheck = run('oci iam compartment list --compartment-id-in-subtree true --output json --all', { timeout: 15000 });
    if (configCheck.exitCode !== 0) throw new Error('Not configured');
    ok('OCI CLI is configured and authenticated.');
  } catch {
    fail('OCI CLI is not configured or cannot authenticate.');
    log('');
    log('Run:');
    log('  oci setup config');
    log('');
    process.exit(1);
  }

  step('Checking SSH client...');
  const sshCheck = run('ssh -V');
  if (sshCheck.exitCode !== 0) {
    warn('SSH client not found. Install OpenSSH or PuTTY.');
  } else {
    ok('SSH client available');
  }

  log('');
  const proceed = await confirm('Provision a Judge0 VM on Oracle Cloud Free Tier?');
  if (!proceed) {
    log('Aborted by user.');
    process.exit(0);
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  Phase 2: Gather Cloud Configuration
// ════════════════════════════════════════════════════════════════════════════

async function gatherConfig() {
  heading('Phase 2: Gathering Cloud Configuration');

  // ── Tenancy ──
  step('Getting tenancy information...');
  const tenancyOutput = run('oci iam tenancy list --output json', { timeout: 10000 });
  const tenancies = JSON.parse(tenancyOutput.stdout || '[]');
  let tenancyOcid = tenancies[0]?.['id'] || tenancies[0]?.id || '';
  if (!tenancyOcid) {
    tenancyOcid = await prompt('Enter your Tenancy OCID:');
  } else {
    log(`Tenancy: ${tenancies[0]?.name || 'detected'} (${tenancyOcid.slice(0, 20)}...)`);
  }

  // ── Compartments ──
  step('Discovering compartments...');
  const compartments = runOci([
    'iam', 'compartment', 'list',
    '--compartment-id', tenancyOcid,
    '--compartment-id-in-subtree', 'true',
    '--all',
    '--query', `data[?\"lifecycle-state\"=='ACTIVE']`,
  ]);
  const compartmentList = Array.isArray(compartments) ? compartments : (compartments.data || []);
  const rootCompartment = { id: tenancyOcid, name: '(root compartment)' };
  const allCompartments = [rootCompartment, ...compartmentList.filter(c => c && (c.id || c['id']))];

  let compartmentId;
  if (allCompartments.length === 1) {
    compartmentId = allCompartments[0].id || allCompartments[0]['id'];
    log('Using root compartment (only option).');
  } else {
    log('Available compartments:');
    allCompartments.forEach((c, i) => {
      const cid = c.id || c['id'];
      log(`  ${i + 1}. ${c.name || c['name'] || '(unnamed)'} ${C.dim}(${cid ? cid.slice(0, 15) + '...' : 'no id'})${C.reset}`);
    });
    const choice = (await prompt(`Select compartment (1-${allCompartments.length}, default: 1):`)) || '1';
    const idx = parseInt(choice, 10) - 1;
    const selected = allCompartments[Math.max(0, Math.min(idx, allCompartments.length - 1))];
    compartmentId = selected.id || selected['id'];
    ok(`Selected compartment: ${selected.name || selected['name'] || compartmentId}`);
  }

  // ── Availability Domain ──
  step('Discovering availability domains...');
  const adOutput = run(`oci iam availability-domain list --compartment-id ${compartmentId} --output json`, { timeout: 10000 });
  const ads = JSON.parse(adOutput.stdout || '[]');
  const adList = Array.isArray(ads) ? ads : (ads.data || []);
  if (adList.length === 0) {
    fail('No availability domains found.');
    process.exit(1);
  }
  const availabilityDomain = adList[0].name || adList[0]['name'];
  ok(`Using availability domain: ${availabilityDomain}`);

  // ── Subnets ──
  step('Discovering subnets...');
  const subnets = runOci(['network', 'subnet', 'list', '--compartment-id', compartmentId, '--all']);
  const subnetList = Array.isArray(subnets) ? subnets : (subnets.data || []);

  let subnetId;
  if (subnetList.length === 0) {
    warn('No subnets found. Checking for VCNs...');
    const vcns = runOci(['network', 'vcn', 'list', '--compartment-id', compartmentId, '--all']);
    const vcnList = Array.isArray(vcns) ? vcns : (vcns.data || []);
    if (vcnList.length === 0) {
      fail('No VCNs found. Create one in the Oracle Cloud Console:');
      log('  https://cloud.oracle.com/networking/vcns');
      process.exit(1);
    }
    const vcnId = vcnList[0].id || vcnList[0]['id'];
    log(`Creating subnet in VCN ${vcnId.slice(0, 20)}...`);
    const newSubnet = runOci([
      'network', 'subnet', 'create',
      '--compartment-id', compartmentId,
      '--vcn-id', vcnId,
      '--cidr-block', '10.0.2.0/24',
      '--availability-domain', availabilityDomain,
      '--display-name', 'judge0-subnet',
    ]);
    subnetId = newSubnet.data?.id || newSubnet.id || newSubnet['id'];
    ok(`Created subnet: ${subnetId.slice(0, 20)}...`);
  } else {
    log(`Found ${subnetList.length} subnet(s):`);
    subnetList.forEach((s, i) => {
      const sid = s.id || s['id'];
      const sn = s['display-name'] || s.displayName || '(unnamed)';
      log(`  ${i + 1}. ${sn} ${C.dim}(${sid ? sid.slice(0, 15) + '...' : 'no id'})${C.reset}`);
    });
    const defaultSubnet = subnetList.find(s => {
      const sn = (s['display-name'] || s.displayName || '').toLowerCase();
      return sn.includes('public') || sn.includes('default');
    }) || subnetList[0];
    const defaultIdx = subnetList.indexOf(defaultSubnet) + 1;
    const choice = (await prompt(`Select subnet (1-${subnetList.length}, default: ${defaultIdx}):`)) || String(defaultIdx);
    const idx = parseInt(choice, 10) - 1;
    const selected = subnetList[Math.max(0, Math.min(idx, subnetList.length - 1))];
    subnetId = selected.id || selected['id'];
    ok(`Selected subnet: ${selected['display-name'] || selected.displayName || subnetId.slice(0, 20)}`);
  }

  // ── Image — Ubuntu 24.04 ──
  step('Finding Ubuntu 24.04 image...');
  let images;
  try {
    images = runOci([
      'compute', 'image', 'list',
      '--compartment-id', compartmentId,
      '--operating-system', 'Canonical Ubuntu',
      '--operating-system-version', '24.04',
      '--all',
    ]);
  } catch {
    try {
      images = runOci([
        'compute', 'image', 'list',
        '--compartment-id', compartmentId,
        '--operating-system', 'Ubuntu',
        '--all',
      ]);
    } catch {
      images = runOci(['compute', 'image', 'list', '--compartment-id', compartmentId, '--all']);
    }
  }

  const imageList = Array.isArray(images) ? images : (images.data || []);
  let image = imageList.find(i => {
    const os = (i['operating-system'] || i.operatingSystem || '').toLowerCase();
    const ver = (i['operating-system-version'] || i.operatingSystemVersion || '').toLowerCase();
    return os.includes('ubuntu') && (ver.includes('24.04') || ver.includes('24'));
  });
  if (!image) {
    image = imageList.find(i => {
      const os = (i['operating-system'] || i.operatingSystem || '').toLowerCase();
      return os.includes('ubuntu');
    });
  }
  if (!image) {
    fail('Could not find an Ubuntu image.');
    process.exit(1);
  }

  const imageId = image.id || image['id'];
  const imageName = image['display-name'] || image.displayName || imageId.slice(0, 20);
  ok(`Image: ${imageName}`);

  const vmName = await prompt('Name for your Judge0 VM [judge0-vm]:') || 'judge0-vm';

  return {
    compartmentId,
    availabilityDomain,
    subnetId,
    imageId,
    vmName,
  };
}

// ════════════════════════════════════════════════════════════════════════════
//  Phase 3: Generate SSH Key
// ════════════════════════════════════════════════════════════════════════════

async function generateSshKey(vmName) {
  heading('Phase 3: Generating SSH Key Pair');

  const keyDir = resolve(process.cwd(), '.ssh-generated');
  if (!existsSync(keyDir)) mkdirSync(keyDir, { recursive: true });

  const privateKeyPath = resolve(keyDir, `${vmName}_rsa`);
  const publicKeyPath = `${privateKeyPath}.pub`;

  if (existsSync(privateKeyPath)) {
    ok(`SSH key already exists: ${privateKeyPath}`);
    const pubKey = readFileSync(publicKeyPath, 'utf-8').trim();
    return { privateKeyPath, publicKeyPath, pubKey };
  }

  step('Generating 4096-bit RSA key pair...');
  const result = run(`ssh-keygen -t rsa -b 4096 -f "${privateKeyPath}" -N "" -q`);
  if (result.exitCode !== 0) {
    warn('ssh-keygen failed, using Node.js crypto...');
    const { generateKeyPairSync } = await import('node:crypto');
    const { publicKey, privateKey } = generateKeyPairSync('rsa', {
      modulusLength: 4096,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    writeFileSync(privateKeyPath, privateKey, { mode: 0o600 });
    writeFileSync(publicKeyPath, publicKey);
  }

  if (existsSync(privateKeyPath)) {
    ok(`SSH key saved: ${privateKeyPath}`);
    const pubKey = readFileSync(publicKeyPath, 'utf-8').trim();
    return { privateKeyPath, publicKeyPath, pubKey };
  }

  fail('Failed to generate SSH key.');
  process.exit(1);
}

// ════════════════════════════════════════════════════════════════════════════
//  Phase 4: Launch VM Instance
// ════════════════════════════════════════════════════════════════════════════

async function launchInstance(config, sshKey) {
  heading('Phase 4: Launching VM Instance');

  step('Launching VM.Standard.E2.1.Micro (always-free)...');
  log(`  Shape: VM.Standard.E2.1.Micro (1 OCPU, 1 GB RAM)`);
  log(`  Image: ${config.imageId.slice(0, 20)}...`);
  log(`  Subnet: ${config.subnetId.slice(0, 20)}...`);

  const result = runOci([
    'compute', 'instance', 'launch',
    '--availability-domain', config.availabilityDomain,
    '--compartment-id', config.compartmentId,
    '--image-id', config.imageId,
    '--shape', 'VM.Standard.E2.1.Micro',
    '--subnet-id', config.subnetId,
    '--display-name', config.vmName,
    '--assign-public-ip', 'true',
    '--metadata', JSON.stringify({ ssh_authorized_keys: sshKey.pubKey }),
  ]);

  const instanceId = result.data?.id || result.id || result['id'];
  if (!instanceId) {
    fail('Failed to launch instance:');
    console.log(JSON.stringify(result, null, 2));
    process.exit(1);
  }
  ok(`Instance launched: ${instanceId}`);

  // Wait for RUNNING state
  step('Waiting for instance to reach RUNNING state...');
  let state = '';
  let attempts = 0;
  const maxAttempts = 30;
  while (state !== 'RUNNING' && attempts < maxAttempts) {
    await sleep(10000);
    attempts++;
    try {
      const status = runOci(['compute', 'instance', 'get', '--instance-id', instanceId]);
      state = status.data?.['lifecycle-state'] || status['lifecycle-state'] || '';
      log(`  Attempt ${attempts}: state = ${state}`);
    } catch {
      log(`  Attempt ${attempts}: retrying...`);
    }
  }

  if (state !== 'RUNNING') {
    fail(`Instance did not reach RUNNING state after ${maxAttempts * 10}s.`);
    log('Check: https://cloud.oracle.com/compute/instances');
    process.exit(1);
  }
  ok('Instance is RUNNING');

  // Get public IP
  step('Getting public IP address...');
  await sleep(5000);
  let publicIp = '';
  attempts = 0;
  while (!publicIp && attempts < 10) {
    try {
      const vnicData = runOci(['compute', 'instance', 'list-vnics', '--instance-id', instanceId]);
      const vnicList = Array.isArray(vnicData) ? vnicData : (vnicData.data || []);
      if (vnicList.length > 0) {
        const vnicId = vnicList[0].id || vnicList[0]['id'];
        const vnicDetail = runOci(['network', 'vnic', 'get', '--vnic-id', vnicId]);
        const detail = vnicDetail.data || vnicDetail;
        publicIp = detail['public-ip'] || detail.publicIp || '';
      }
    } catch {
      // VNIC not ready yet
    }
    if (!publicIp) {
      attempts++;
      await sleep(5000);
    }
  }

  if (!publicIp) {
    fail('Could not get public IP.');
    log(`Instance ID: ${instanceId}`);
    process.exit(1);
  }
  ok(`Public IP: ${publicIp}`);

  return { instanceId, publicIp };
}

// ════════════════════════════════════════════════════════════════════════════
//  Phase 5: Install Docker ONLY — no security tooling
// ════════════════════════════════════════════════════════════════════════════

async function installDocker(publicIp, sshKey) {
  heading('Phase 5: Installing Docker');

  log('Waiting for SSH to become available...');
  let ready = false;
  for (let i = 0; i < 30; i++) {
    await sleep(10000);
    const check = run(
      `ssh -o ConnectTimeout=5 -o StrictHostKeyChecking=accept-new -i "${sshKey.privateKeyPath}" ubuntu@${publicIp} "echo READY"`,
      { timeout: 10000 },
    );
    if (check.stdout.trim() === 'READY') {
      ready = true;
      ok('SSH is available!');
      break;
    }
    log(`  Waiting for SSH... attempt ${i + 1}/30`);
  }

  if (!ready) {
    fail('SSH did not become available within 5 minutes.');
    log(`Manual SSH: ssh -i "${sshKey.privateKeyPath}" ubuntu@${publicIp}`);
    return false;
  }

  const sshBase = `ssh -o StrictHostKeyChecking=accept-new -i "${sshKey.privateKeyPath}" ubuntu@${publicIp}`;

  // Install Docker via official convenience script
  step('Installing Docker Engine...');
  const dockerInstall = run(`${sshBase} "curl -fsSL https://get.docker.com | sh"`, { timeout: 120000 });
  if (dockerInstall.exitCode === 0) {
    ok('Docker installed.');
  } else {
    warn(`Docker install had issues: ${dockerInstall.stderr.slice(0, 200)}`);
  }

  // Add ubuntu user to docker group (no sudo needed for docker commands)
  step('Adding ubuntu user to docker group...');
  run(`${sshBase} "sudo usermod -aG docker ubuntu"`, { timeout: 10000 });
  ok('User added to docker group.');

  // Verify Docker works
  step('Verifying Docker installation...');
  const dockerVer = run(`${sshBase} "docker --version"`, { timeout: 10000 });
  if (dockerVer.exitCode === 0) {
    ok(`Docker ready: ${dockerVer.stdout}`);
  } else {
    warn('Docker verification failed, will try again after reboot/logout.');
  }

  return true;
}

// ════════════════════════════════════════════════════════════════════════════
//  Phase 6: Deploy Judge0 CE
// ════════════════════════════════════════════════════════════════════════════

async function deployJudge0(publicIp, sshKey) {
  heading('Phase 6: Deploying Judge0 CE');

  const authToken = generateAuthToken();
  const sshBase = `ssh -o StrictHostKeyChecking=accept-new -i "${sshKey.privateKeyPath}" ubuntu@${publicIp}`;

  // Ensure Docker group membership is active (newgrp or re-login approach)
  // Use `sudo docker` to avoid needing a new login session
  const docker = 'sudo docker';

  // Pull Judge0 image
  step('Pulling Judge0 CE image...');
  const pullResult = run(`${sshBase} "${docker} pull judge0/judge0-ce:latest"`, { timeout: 120000 });
  if (pullResult.exitCode === 0) {
    ok('Judge0 image pulled.');
  } else {
    warn(`Pull may have failed: ${pullResult.stderr.slice(0, 200)}`);
  }

  // Deploy Judge0 container
  step('Starting Judge0 container...');
  const judge0Cmd = [
    `${docker} run -d --name judge0 -p 2358:2358`,
    `-e INIT_DB=true`,
    `-e AUTH_TOKEN=${authToken}`,
    `judge0/judge0-ce:latest`,
  ].join(' ');

  const runResult = run(`${sshBase} "${judge0Cmd}"`, { timeout: 120000 });
  if (runResult.exitCode === 0) {
    ok('Judge0 container started.');
  } else {
    warn(`Container start had issues: ${runResult.stderr.slice(0, 200)}`);
  }

  // Wait a moment then check the container is running
  await sleep(5000);
  step('Verifying Judge0 is running...');
  const checkResult = run(`${sshBase} "${docker} ps --filter name=judge0 --format '{{.Status}}'"`, { timeout: 10000 });
  if (checkResult.stdout.includes('Up') || checkResult.stdout.includes('healthy')) {
    ok(`Judge0 status: ${checkResult.stdout}`);
  } else {
    // Try with sudo
    const checkResult2 = run(`${sshBase} "${docker} ps --filter name=judge0 --format '{{.Status}}' 2>/dev/null || sudo docker ps --filter name=judge0 --format '{{.Status}}'"`, { timeout: 10000 });
    if (checkResult2.stdout.includes('Up') || checkResult2.stdout.includes('healthy')) {
      ok(`Judge0 status: ${checkResult2.stdout}`);
    } else {
      warn(`Container status: ${checkResult.stdout || 'check manually'}`);
      log('  Run: docker ps on the VM to verify.');
    }
  }

  // Wait for Judge0 to be ready (health check)
  step('Waiting for Judge0 API to be ready...');
  let apiReady = false;
  for (let i = 0; i < 12; i++) {
    await sleep(10000);
    const healthCheck = run(
      `${sshBase} "curl -s -o /dev/null -w '%{http_code}' http://localhost:2358/about"`,
      { timeout: 10000 },
    );
    if (healthCheck.stdout === '200') {
      apiReady = true;
      ok('Judge0 API is ready!');
      break;
    }
    log(`  Waiting for API... attempt ${i + 1}/12 (HTTP ${healthCheck.stdout || 'no response'})`);
  }

  if (!apiReady) {
    warn('Judge0 API may not be ready yet. Check manually:');
    log(`  ssh -i "${sshKey.privateKeyPath}" ubuntu@${publicIp}`);
    log(`  curl http://localhost:2358/about`);
  }

  return { authToken };
}

// ════════════════════════════════════════════════════════════════════════════
//  Phase 7: Configure Security List (open port 2358)
// ════════════════════════════════════════════════════════════════════════════

async function configureFirewall(config, publicIp, providedCidr) {
  heading('Phase 7: Configuring Inbound Firewall Rule');

  const ingressCidr = providedCidr || await prompt(
    'Restrict inbound Judge0 access to this CIDR [0.0.0.0/0 — change to Puter IP range if known]:',
  ) || '0.0.0.0/0';

  if (ingressCidr === '0.0.0.0/0') {
    warn('Opening Judge0 to the entire internet (0.0.0.0/0)!');
    warn('Restrict this post-provision via the OCI Console:');
    log('  https://cloud.oracle.com/networking/vcns');
    log('  → Your VCN → Security Lists → Ingress Rules');
    log('  → Edit the rule for port 2358 → change Source CIDR');
    log('');
    const proceed = await confirm('Continue with 0.0.0.0/0 (you will restrict it manually later)?');
    if (!proceed) {
      log('Aborted. Re-run with --inbound-cidr <YOUR_CIDR>');
      process.exit(0);
    }
  }

  // Find the subnet's security list
  step('Discovering security list for the subnet...');
  try {
    const subnetDetail = runOci(['network', 'subnet', 'get', '--subnet-id', config.subnetId]);
    const subnetData = subnetDetail.data || subnetDetail;
    const secListIds = subnetData['security-list-ids'] || subnetData.securityListIds || [];

    if (secListIds.length > 0) {
      // Add ingress rule for port 2358
      const secListId = secListIds[0];
      step(`Adding ingress rule for port 2358 (${ingressCidr})...`);

      // Get current rules to append
      const secListDetail = runOci(['network', 'security-list', 'get', '--security-list-id', secListId]);
      const secListData = secListDetail.data || secListDetail;
      const currentRules = secListData['ingress-security-rules'] || secListData.ingressSecurityRules || [];

      // Build the new ingress rule
      const judge0Rule = {
        description: 'Judge0 CE code execution API',
        source: ingressCidr,
        protocol: '6', // TCP
        'tcp-options': {
          'destination-port-range': {
            min: 2358,
            max: 2358,
          },
        },
      };

      const allRules = [...currentRules, judge0Rule];

      runOci([
        'network', 'security-list', 'update',
        '--security-list-id', secListId,
        '--ingress-security-rules', JSON.stringify(allRules),
        '--force', // --force is needed for OCI updates that replace lists
      ]);

      ok(`Port 2358 opened to ${ingressCidr}`);
    } else {
      warn('No security list found on subnet. You may need to add a rule manually.');
    }
  } catch (err) {
    warn(`Could not configure firewall automatically: ${err.message}`);
    log('  Add an ingress rule manually:');
    log('    oci network security-list update \\');
    log('      --security-list-id <SEC_LIST_OCID> \\');
    log(`      --ingress-security-rules '...'`);
  }

  return ingressCidr;
}

// ════════════════════════════════════════════════════════════════════════════
//  Phase 8: Print Summary (NO remote_connect block)
// ════════════════════════════════════════════════════════════════════════════

function printSummary(config, sshKey, publicIp, authToken, ingressCidr) {
  heading('✓ Provisioning Complete!');

  console.log(`  ${C.green}${C.bold}Your Judge0 VM is ready:${C.reset}`);
  log('');
  log(`  ${C.bold}VM Name:${C.reset}       ${config.vmName}`);
  log(`  ${C.bold}Public IP:${C.reset}      ${publicIp}`);
  log(`  ${C.bold}SSH Key:${C.reset}        ${sshKey.privateKeyPath}`);
  log(`  ${C.bold}OS:${C.reset}             Ubuntu 24.04 + Docker`);
  log(`  ${C.bold}Shape:${C.reset}          VM.Standard.E2.1.Micro (always-free)`);
  log(`  ${C.bold}Judge0:${C.reset}         http://${publicIp}:2358`);
  log(`  ${C.bold}AUTH_TOKEN:${C.reset}     ${authToken}`);
  log(`  ${C.bold}Firewall:${C.reset}        Port 2358 open to ${ingressCidr}`);
  log('');

  heading('NEXT STEPS — Configure the judge0-proxy Worker');

  log('1. Update workers/judge0-proxy.js with these values:');
  log('');
  log(`  ${C.bold}${C.cyan}const JUDGE0_BASE_URL = 'http://${publicIp}:2358';${C.reset}`);
  log(`  ${C.bold}${C.cyan}const JUDGE0_AUTH_TOKEN = '${authToken}';${C.reset}`);
  log('');
  log('2. Then deploy the Worker to Puter (paste this in Retrai DevTools console):');
  log('');
  log('  const resp = await fetch(\'/workers/judge0-proxy.js\');');
  log('  const source = await resp.text();');
  log('  const result = await puter.workers.create(\'judge0-proxy\', source);');
  log('  console.log(\'Worker deployed at:\', result.url);');
  log('');

  if (ingressCidr === '0.0.0.0/0') {
    warn('⚠️  Judge0 is open to the entire internet!');
    warn('   Restrict this ASAP via the OCI Console:');
    log('     https://cloud.oracle.com/networking/vcns');
    log('     → Edit the ingress rule for port 2358');
    log('     → Change Source CIDR to the Puter Worker IP range');
    log('');
  }

  heading('Connection Info (plain text — NOT for AI use)');
  log('  This VM is INFRASTRUCTURE. Do NOT wire it into the AI\'s SSH access.');
  log('  It should only be reachable by the judge0-proxy Puter Worker, not by chat.');
  log('');
  log(`  Judge0 URL:     http://${publicIp}:2358`);
  log(`  AUTH_TOKEN:     ${authToken}`);
  log(`  Health check:   curl http://${publicIp}:2358/about`);
  log(`  Test submission: curl -X POST http://${publicIp}:2358/submissions \\`);
  log(`    -H "Content-Type: application/json" \\`);
  log(`    -H "X-Auth-Token: ${authToken}" \\`);
  log(`    -d '{"source_code":"cHVibGljIGNsYXNzIEhlbGxvV29ybGQgeyBwdWJsaWMgc3RhdGljIHZvaWQgbWFpbihTdHJpbmdbXSBhcmdzKSB7IFN5c3RlbS5vdXQucHJpbnRsbigiSGVsbG8sIFdvcmxkISIpOyB9IH0=","language_id":62}'`);
  log('');

  warn('Remember: Restrict port 2358 to only the Puter Worker\'s IP range');
  warn('for production use. The AUTH_TOKEN is your second layer of defense.');
  log('');
}

// ════════════════════════════════════════════════════════════════════════════
//  Main
// ════════════════════════════════════════════════════════════════════════════

async function main() {
  const args = process.argv.slice(2);
  const help = args.includes('--help') || args.includes('-h');
  const inboundCidrIdx = args.indexOf('--inbound-cidr');
  const inboundCidr = inboundCidrIdx >= 0 ? args[inboundCidrIdx + 1] : undefined;

  if (help) {
    console.log(`
${C.bold}Usage:${C.reset}  node provision-judge0-vm.mjs [options]

${C.bold}Options:${C.reset}
  --inbound-cidr <CIDR>   Restrict Judge0 port 2358 to this CIDR
                          (default: 0.0.0.0/0 — restrict manually later)
  --help                  Show this help message

${C.bold}What this does:${C.reset}
  1. Provisions a free-tier Oracle Cloud VM (VM.Standard.E2.1.Micro)
  2. Installs Docker (no security/pentest tooling)
  3. Deploys Judge0 CE with a random auth token
  4. Opens port 2358 in the firewall (to the specified CIDR)
  5. Prints connection info for the judge0-proxy Worker config

${C.bold}This VM is INFRASTRUCTURE ONLY:${C.reset}
  - No remote_connect block is generated
  - The AI should NEVER SSH into this VM
  - You manually configure the IP + token in workers/judge0-proxy.js

${C.bold}Prerequisites:${C.reset}
  - Oracle Cloud free-tier account: https://signup.cloud.oracle.com
  - OCI CLI installed and configured: https://docs.oracle.com/en-us/iaas/Content/API/SDKDocs/cliinstall.htm
`);
    process.exit(0);
  }

  console.log(`\n${C.bold}${C.blue}╔══════════════════════════════════════════════╗${C.reset}`);
  console.log(`${C.bold}${C.blue}║${C.reset}  ${C.bold}Judge0 VM Provisioner${C.reset}                    ${C.bold}${C.blue}║${C.reset}`);
  console.log(`${C.bold}${C.blue}║${C.reset}  Oracle Cloud Free Tier · Docker + Judge0   ${C.bold}${C.blue}║${C.reset}`);
  console.log(`${C.bold}${C.blue}╚══════════════════════════════════════════════╝${C.reset}\n`);

  try {
    // Phase 1–2: Dependencies + config
    await checkDependencies();
    const config = await gatherConfig();

    // Phase 3: SSH key
    const sshKey = await generateSshKey(config.vmName);

    // Phase 4: Launch instance
    const { instanceId, publicIp } = await launchInstance(config, sshKey);

    // Phase 5: Install Docker
    const dockerOk = await installDocker(publicIp, sshKey);
    if (!dockerOk) {
      warn('Docker install may have failed. Judge0 deploy may also fail.');
    }

    // Phase 6: Deploy Judge0
    const { authToken } = await deployJudge0(publicIp, sshKey);

    // Phase 7: Firewall
    const ingressCidr = await configureFirewall(config, publicIp, inboundCidr);

    // Phase 8: Summary
    printSummary(config, sshKey, publicIp, authToken, ingressCidr);

  } catch (err) {
    console.error(`\n${C.red}${C.bold}✖ Error:${C.reset} ${err.message}`);
    if (err.stderr) console.error(err.stderr);
    process.exit(1);
  }
}

main();
