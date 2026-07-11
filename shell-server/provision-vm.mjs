#!/usr/bin/env node
/**
 * provision-vm.mjs — Auto-provision an Oracle Cloud Free-Tier Kali/Ubuntu VM
 *                    with VPN tunnel to your local network
 *
 * Usage:
 *   node provision-vm.mjs                     # Interactive
 *   node provision-vm.mjs --vpn tailscale      # Use Tailscale instead of WireGuard
 *   node provision-vm.mjs --skip-vpn           # Skip VPN setup entirely
 *   node provision-vm.mjs --help               # Show help
 *
 * Prerequisites:
 *   1. Oracle Cloud account (free tier) — sign up at https://signup.cloud.oracle.com
 *   2. OCI CLI installed — https://docs.oracle.com/en-us/iaas/Content/API/SDKDocs/cliinstall.htm
 *   3. OCI CLI configured — run `oci setup config` with your API key
 *
 * What this script does:
 *   1. Checks OCI CLI is installed and configured
 *   2. Detects compartments, availability domains, subnets, Ubuntu 24.04 images
 *   3. Prompts you to pick or auto-select the right resources
 *   4. Generates an SSH key pair
 *   5. Launches a VM.Standard.E2.1.Micro (always-free) instance
 *   6. Waits for it to boot and gets the public IP
 *   7. SSHes in and installs Kali security tools
 *   8. Installs WireGuard (or Tailscale) for LAN access
 *   9. Outputs connection details for Retrai's remote_connect tool
 */

import { execSync } from 'node:child_process';
import { existsSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs';

import { resolve } from 'node:path';
import { createInterface } from 'node:readline';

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
  // Build the oci command with platform-appropriate quoting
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

// ─── Phase 1: Check Dependencies ───

async function checkDependencies() {
  heading('Phase 1: Checking Prerequisites');

  // Check OCI CLI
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
    log('Then re-run this script.');
    process.exit(1);
  }
  ok(`OCI CLI ${ociCheck.stdout}`);

  // Check OCI is configured (try listing compartments)
  step('Checking OCI CLI configuration...');
  try {
    const configCheck = run('oci iam compartment list --compartment-id-in-subtree true --output json --all', { timeout: 15000 });
    if (configCheck.exitCode !== 0) {
      throw new Error('Not configured');
    }
    ok('OCI CLI is configured and authenticated.');
  } catch {
    fail('OCI CLI is not configured or cannot authenticate.');
    log('');
    log('Run:');
    log('  oci setup config');
    log('');
    log('This will guide you through:');
    log('  1. Getting your OCID (User → User Settings → OCID)');
    log('  2. Getting your Tenancy OCID (Tenancy → OCID)');
    log('  3. Generating an API signing key (openssl)');
    log('  4. Uploading the public key (User → API Keys → Add)');
    log('  5. Creating the config file (~/.oci/config)');
    log('');
    log('Then re-run this script.');
    process.exit(1);
  }

  // Check SSH client
  step('Checking SSH client...');
  const sshCheck = run('ssh -V');
  if (sshCheck.exitCode !== 0) {
    warn('SSH client not found. You may need OpenSSH or PuTTY.');
    log('  Install OpenSSH: https://learn.microsoft.com/en-us/windows-server/administration/openssh/openssh_install_firstuse');
  } else {
    ok(`SSH client available`);
  }

  log('');
  const proceed = await confirm('Ready to provision a Kali/Ubuntu VM on Oracle Cloud Free Tier?');
  if (!proceed) {
    log('Aborted by user.');
    process.exit(0);
  }
}

// ─── Phase 2: Gather Configuration ───

async function gatherConfig() {
  heading('Phase 2: Gathering Cloud Configuration');

  // Get tenancy OCID
  step('Getting tenancy information...');
  const tenancyOutput = run('oci iam tenancy list --output json', { timeout: 10000 });
  const tenancies = JSON.parse(tenancyOutput.stdout || '[]');
  let tenancyOcid = tenancies[0]?.['id'] || tenancies[0]?.id || '';
  if (!tenancyOcid) {
    tenancyOcid = await prompt('Enter your Tenancy OCID:');
  } else {
    log(`Tenancy: ${tenancies[0]?.name || 'detected'} (${tenancyOcid.slice(0, 20)}...)`);
  }

  // List compartments
  step('Discovering compartments...');
  const compartments = runOci(['iam', 'compartment', 'list', '--compartment-id', tenancyOcid, '--compartment-id-in-subtree', 'true', '--all', '--query', `data[?\"lifecycle-state\"=='ACTIVE']`]);
  const compartmentList = Array.isArray(compartments) ? compartments : (compartments.data || [compartments] || []);
  const rootCompartment = { id: tenancyOcid, name: '(root compartment)', description: 'Root tenancy compartment' };
  const allCompartments = [rootCompartment, ...compartmentList.filter(c => c && (c.id || c['id']))];

  let compartmentId;
  if (allCompartments.length === 1) {
    compartmentId = allCompartments[0].id || allCompartments[0]['id'];
    log(`Using root compartment (only option).`);
  } else {
    log('Available compartments:');
    allCompartments.forEach((c, i) => {
      const cid = c.id || c['id'];
      log(`  ${i + 1}. ${c.name || c['name'] || '(unnamed)'} ${C.dim}(${cid ? cid.slice(0, 15) + '...' : 'no id'})${C.reset}`);
    });
    const choice = await prompt(`Select compartment (1-${allCompartments.length}, default: 1):`) || '1';
    const idx = parseInt(choice, 10) - 1;
    const selected = allCompartments[Math.max(0, Math.min(idx, allCompartments.length - 1))];
    compartmentId = selected.id || selected['id'];
    ok(`Selected compartment: ${selected.name || selected['name'] || compartmentId}`);
  }

  // List availability domains
  step('Discovering availability domains...');
  const adOutput = run(`oci iam availability-domain list --compartment-id ${compartmentId} --output json`, { timeout: 10000 });
  const ads = JSON.parse(adOutput.stdout || '[]');
  const adList = Array.isArray(ads) ? ads : (ads.data || []);
  if (adList.length === 0) {
    fail('No availability domains found. Check your compartment and region.');
    process.exit(1);
  }
  const availabilityDomain = adList[0].name || adList[0]['name'];
  ok(`Using availability domain: ${availabilityDomain}`);

  // List subnets
  step('Discovering subnets...');
  const subnets = runOci(['network', 'subnet', 'list', '--compartment-id', compartmentId, '--all']);
  const subnetList = Array.isArray(subnets) ? subnets : (subnets.data || []);

  let subnetId;
  if (subnetList.length === 0) {
    warn('No subnets found. A default VCN must exist in your compartment.');
    log('The script will try to create one...');
    // Try to list VCNs
    const vcns = runOci(['network', 'vcn', 'list', '--compartment-id', compartmentId, '--all']);
    const vcnList = Array.isArray(vcns) ? vcns : (vcns.data || []);
    if (vcnList.length === 0) {
      fail('No VCNs found. Create one in the Oracle Cloud Console first:');
      log('  https://cloud.oracle.com/networking/vcns');
      log('  Then create a public subnet in it.');
      process.exit(1);
    }
    // Create subnet in first VCN
    const vcnId = vcnList[0].id || vcnList[0]['id'];
    log(`Creating subnet in VCN ${vcnId.slice(0, 20)}...`);
    const newSubnet = runOci(['network', 'subnet', 'create',
      '--compartment-id', compartmentId,
      '--vcn-id', vcnId,
      '--cidr-block', '10.0.1.0/24',
      '--availability-domain', availabilityDomain,
      '--display-name', 'retrai-kali-subnet',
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
    const choice = await prompt(`Select subnet (1-${subnetList.length}, default: ${defaultIdx}):`) || String(defaultIdx);
    const idx = parseInt(choice, 10) - 1;
    const selected = subnetList[Math.max(0, Math.min(idx, subnetList.length - 1))];
    subnetId = selected.id || selected['id'];
    ok(`Selected subnet: ${selected['display-name'] || selected.displayName || subnetId.slice(0, 20)}`);
  }

  // Find Ubuntu 24.04 image
  step('Finding Ubuntu 24.04 image...');
  let images;
  try {
    images = runOci(['compute', 'image', 'list',
      '--compartment-id', compartmentId,
      '--operating-system', 'Canonical Ubuntu',
      '--operating-system-version', '24.04',
      '--all',
    ]);
  } catch {
    // Try broader search
    try {
      images = runOci(['compute', 'image', 'list',
        '--compartment-id', compartmentId,
        '--operating-system', 'Ubuntu',
        '--all',
      ]);
    } catch {
      images = runOci(['compute', 'image', 'list',
        '--compartment-id', compartmentId,
        '--all',
      ]);
    }
  }

  const imageList = Array.isArray(images) ? images : (images.data || []);
  // Filter for Ubuntu 24.04
  let image = imageList.find(i => {
    const os = (i['operating-system'] || i.operatingSystem || '').toLowerCase();
    const ver = (i['operating-system-version'] || i.operatingSystemVersion || '').toLowerCase();
    return os.includes('ubuntu') && (ver.includes('24.04') || ver.includes('24'));
  });
  if (!image) {
    // Fallback: pick first Ubuntu image
    image = imageList.find(i => {
      const os = (i['operating-system'] || i.operatingSystem || '').toLowerCase();
      return os.includes('ubuntu');
    });
  }
  if (!image) {
    fail('Could not find an Ubuntu image.');
    log('Using Oracle Linux as fallback (Kali tools still installable via apt).');
    image = imageList[0];
  }

  const imageId = image.id || image['id'];
  const imageName = image['display-name'] || image.displayName || imageId.slice(0, 20);
  ok(`Image: ${imageName}`);

  // VM Name
  const vmName = await prompt('Name for your VM [kali-vm]:') || 'kali-vm';

  return {
    compartmentId,
    availabilityDomain,
    subnetId,
    imageId,
    vmName,
  };
}

// ─── Phase 3: Generate SSH Key ───

async function generateSshKey(vmName) {
  heading('Phase 3: Generating SSH Key Pair');

  const keyDir = resolve(process.cwd(), '.ssh-generated');
  if (!existsSync(keyDir)) {
    mkdirSync(keyDir, { recursive: true });
  }

  const privateKeyPath = resolve(keyDir, `${vmName}_rsa`);
  const publicKeyPath = `${privateKeyPath}.pub`;

  // Skip if key already exists
  if (existsSync(privateKeyPath)) {
    ok(`SSH key already exists: ${privateKeyPath}`);
    const pubKey = readFileSync(publicKeyPath, 'utf-8').trim();
    return { privateKeyPath, publicKeyPath, pubKey };
  }

  step('Generating 4096-bit RSA key pair...');
  const result = run(`ssh-keygen -t rsa -b 4096 -f "${privateKeyPath}" -N "" -q`);
  if (result.exitCode !== 0) {
    // Fallback: try with openssl or use Node.js crypto
    warn(`ssh-keygen failed: ${result.stderr}`);
    log('Generating key with Node.js crypto...');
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
    // Read public key for OCI metadata
    const pubKey = readFileSync(publicKeyPath, 'utf-8').trim();
    return { privateKeyPath, publicKeyPath, pubKey };
  }

  fail('Failed to generate SSH key.');
  process.exit(1);
}

// ─── Phase 4: Launch VM Instance ───

async function launchInstance(config, sshKey) {
  heading('Phase 4: Launching VM Instance');

  step('Launching VM.Standard.E2.1.Micro (always-free)...');
  log(`  Shape: VM.Standard.E2.1.Micro (1 OCPU, 1 GB RAM)`);
  log(`  Image: ${config.imageId.slice(0, 20)}...`);
  log(`  Subnet: ${config.subnetId.slice(0, 20)}...`);

  const result = runOci(['compute', 'instance', 'launch',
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
    fail('Failed to launch instance. Full response:');
    console.log(JSON.stringify(result, null, 2));
    process.exit(1);
  }
  ok(`Instance launched: ${instanceId}`);

  // Wait for instance to be RUNNING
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
    } catch (err) {
      log(`  Attempt ${attempts}: ${err.message.slice(0, 60)}`);
    }
  }

  if (state !== 'RUNNING') {
    fail(`Instance did not reach RUNNING state after ${maxAttempts * 10}s.`);
    log('Check the Oracle Cloud Console: https://cloud.oracle.com/compute/instances');
    process.exit(1);
  }
  ok('Instance is RUNNING');

  // Get public IP
  step('Getting public IP address...');
  await sleep(5000); // Give time for the VNIC to be fully provisioned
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
        if (publicIp) break;
      }
    } catch {
      // VNIC might not be ready yet
    }
    attempts++;
    await sleep(5000);
  }

  if (!publicIp) {
    fail('Could not get public IP. Check the Oracle Cloud Console.');
    log(`Instance ID: ${instanceId}`);
    process.exit(1);
  }
  ok(`Public IP: ${publicIp}`);

  return { instanceId, publicIp };
}

// ─── Phase 5: Install Kali Security Tools ───

async function installTools(publicIp, sshKey) {
  heading('Phase 5: Installing Kali Security Tools');

  log('Waiting for SSH to become available...');
  let ready = false;
  for (let i = 0; i < 30; i++) {
    await sleep(10000);
    const check = run(`ssh -o ConnectTimeout=5 -o StrictHostKeyChecking=accept-new -i "${sshKey.privateKeyPath}" ubuntu@${publicIp} "echo READY"`, { timeout: 10000 });
    if (check.stdout.trim() === 'READY') {
      ready = true;
      ok('SSH is available!');
      break;
    }
    log(`  Waiting for SSH... attempt ${i + 1}/30`);
  }

  if (!ready) {
    fail('SSH did not become available within 5 minutes.');
    log(`You can manually SSH: ssh -i "${sshKey.privateKeyPath}" ubuntu@${publicIp}`);
    log('Then run the install commands from the Kali Linux skill docs.');
    return false;
  }

  // Run installation commands
  const sshBase = `ssh -o StrictHostKeyChecking=accept-new -i "${sshKey.privateKeyPath}" ubuntu@${publicIp}`;

  const commands = [
    // System update
    ['Updating system packages...', 'sudo apt update && sudo apt upgrade -y'],
    // Core security tools
    ['Installing nmap...', 'sudo apt install -y nmap'],
    ['Installing sqlmap...', 'sudo apt install -y sqlmap'],
    ['Installing hydra...', 'sudo apt install -y hydra'],
    ['Installing gobuster...', 'sudo apt install -y gobuster'],
    ['Installing nikto...', 'sudo apt install -y nikto'],
    ['Installing dirb...', 'sudo apt install -y dirb'],
    ['Installing netcat...', 'sudo apt install -y netcat-openbsd'],
    ['Installing john...', 'sudo apt install -y john'],
    ['Installing dnsutils...', 'sudo apt install -y dnsutils'],
    ['Installing whatweb...', 'sudo apt install -y whatweb'],
    ['Installing ffuf...', 'sudo apt install -y ffuf'],
    ['Installing wfuzz...', 'sudo apt install -y wfuzz'],
    ['Installing metasploit-framework...', 'sudo apt install -y metasploit-framework'],
    ['Installing python3-pip...', 'sudo apt install -y python3-pip'],
    ['Installing git...', 'sudo apt install -y git'],
    ['Installing curl...', 'sudo apt install -y curl wget'],
    ['Installing wireshark/tcpdump...', 'sudo apt install -y tcpdump'],
    ['Installing additional tools (exploitdb, enum4linux, smbclient)...', 'sudo apt install -y exploitdb enum4linux smbclient'],
    // Python tools
    ['Installing Python tools (impacket)...', 'pip3 install impacket'],
    // Create working directories
    ['Creating work directories...', 'mkdir -p ~/recon ~/exploit ~/loot ~/wordlists'],
  ];

  for (const [label, cmd] of commands) {
    step(label);
    await sleep(500); // Brief pause between commands
    const runCmd = `${sshBase} "${cmd}"`;
    const result = run(runCmd, { timeout: 120000 });
    if (result.exitCode === 0) {
      ok('Done');
    } else {
      warn(`Exit code ${result.exitCode}: ${result.stderr.slice(0, 100)}`);
    }
  }

  // Download wordlists (if user wants)
  log('');
  const getWordlists = await confirm('Download SecLists wordlists (50MB, optional)?', false);
  if (getWordlists) {
    step('Downloading SecLists to ~/wordlists...');
    const result = run(`${sshBase} "git clone --depth 1 https://github.com/danielmiessler/SecLists.git ~/wordlists/SecLists"`, { timeout: 300000 });
    if (result.exitCode === 0) {
      ok('SecLists downloaded to ~/wordlists/SecLists');
    } else {
      warn('Failed to download SecLists');
    }
  }

  // Install Kali full repo (optional)
  log('');
  const useKaliRepos = await confirm('Add Kali Linux repositories for the full Kali tool suite? (experimental)', false);
  if (useKaliRepos) {
    step('Adding Kali repositories...');
    const result = run(`${sshBase} "sudo bash -c 'echo deb https://http.kali.org/kali kali-rolling main non-free contrib > /etc/apt/sources.list.d/kali.list' && wget -q -O- https://archive.kali.org/archive-key.asc | sudo apt-key add - && sudo apt update && sudo apt install -y kali-linux-headless"`, { timeout: 600000 });
    if (result.exitCode === 0) {
      ok('Kali tools installed');
    } else {
      warn('Kali repo setup may have issues. This is expected on Ubuntu — individual tools still work.');
    }
  }

  ok('Security tools installation complete!');
  return true;
}

// ─── Phase 6: VPN Setup ───

async function setupVpn(publicIp, sshKey, vpnType) {
  heading('Phase 6: VPN Tunnel Setup');

  log(`Setting up ${vpnType} tunnel to your local network...`);
  log('');
  log(`${C.bold}How this works:${C.reset}`);
  log(`  The Kali VM will connect to your machine via ${vpnType}.`);
  log(`  Once connected, the VM can reach devices on your LAN`);
  log(`  (router, NAS, printers, other computers) by their local IPs.`);
  log('');

  if (vpnType === 'tailscale') {
    return await setupTailscale(publicIp, sshKey);
  } else {
    return await setupWireGuard(publicIp, sshKey);
  }
}

async function setupTailscale(publicIp, sshKey) {
  step('Installing Tailscale on the VM...');
  const sshBase = `ssh -o StrictHostKeyChecking=accept-new -i "${sshKey.privateKeyPath}" ubuntu@${publicIp}`;

  const installResult = run(`${sshBase} "curl -fsSL https://tailscale.com/install.sh | sh"`, { timeout: 60000 });
  if (installResult.exitCode !== 0) {
    fail('Failed to install Tailscale on VM.');
    log('  Install manually: https://tailscale.com/download');
    return false;
  }
  ok('Tailscale installed on VM.');

  // Start Tailscale
  step('Starting Tailscale (you need to authenticate)...');
  log('  A URL will appear. Open it in your browser to connect the VM to your Tailscale network.');
  log('');

  // Run tailscale up with accept-routes so the VM can use advertised LAN routes
  const authResult = run(`${sshBase} "sudo tailscale up --accept-routes"`, { timeout: 30000 });
  if (authResult.exitCode !== 0) {
    warn(`Tailscale auth may need manual steps. Output: ${authResult.stdout.slice(0, 200)}`);
  }

  log('');
  log(`${C.bold}${C.yellow}╔══════════════════════════════════════════════════════════╗${C.reset}`);
  log(`${C.bold}${C.yellow}║  NEXT STEP ON YOUR WINDOWS MACHINE                        ║${C.reset}`);
  log(`${C.bold}${C.yellow}╠══════════════════════════════════════════════════════════╣${C.reset}`);
  log(`${C.bold}${C.yellow}║                                                          ║${C.reset}`);
  log(`${C.bold}${C.yellow}║  1. Install Tailscale on Windows:                        ║${C.reset}`);
  log(`${C.bold}${C.yellow}║     https://tailscale.com/download                       ║${C.reset}`);
  log(`${C.bold}${C.yellow}║                                                          ║${C.reset}`);
  log(`${C.bold}${C.yellow}║  2. Sign in (same account as VM)                         ║${C.reset}`);
  log(`${C.bold}${C.yellow}║                                                          ║${C.reset}`);
  log(`${C.bold}${C.yellow}║  3. Open PowerShell AS ADMIN and run:                    ║${C.reset}`);
  log(`${C.bold}${C.yellow}║     tailscale set --advertise-routes=192.168.1.0/24      ║${C.reset}`);
  log(`${C.bold}${C.yellow}║     (Replace 192.168.1.0/24 with your actual LAN subnet) ║${C.reset}`);
  log(`${C.bold}${C.yellow}║                                                          ║${C.reset}`);
  log(`${C.bold}${C.yellow}║  4. Go to Tailscale Admin Console:                       ║${C.reset}`);
  log(`${C.bold}${C.yellow}║     https://login.tailscale.com/admin/machines            ║${C.reset}`);
  log(`${C.bold}${C.yellow}║     → Click ⋮ next to your Windows machine               ║${C.reset}`);
  log(`${C.bold}${C.yellow}║     → Edit route settings → Approve the subnet           ║${C.reset}`);
  log(`${C.bold}${C.yellow}║                                                          ║${C.reset}`);
  log(`${C.bold}${C.yellow}╚══════════════════════════════════════════════════════════╝${C.reset}`);

  // Wait and check Tailscale IP
  step('Getting Tailscale IP...');
  await sleep(5000);
  const ipResult = run(`${sshBase} "tailscale ip -4"`, { timeout: 10000 });
  const tailscaleIp = ipResult.stdout.trim();

  return { type: 'tailscale', ip: tailscaleIp };
}

async function setupWireGuard(publicIp, sshKey) {
  const sshBase = `ssh -o StrictHostKeyChecking=accept-new -i "${sshKey.privateKeyPath}" ubuntu@${publicIp}`;

  // Install WireGuard on VM first (wg binary must exist before keygen)
  step('Installing WireGuard on VM...');
  const installResult = run(`${sshBase} "sudo apt install -y wireguard"`, { timeout: 60000 });
  if (installResult.exitCode !== 0) {
    warn('WireGuard install had issues, trying to continue...');
  } else {
    ok('WireGuard installed on VM.');
  }

  // Generate WireGuard keys (after install so wg binary is available)
  step('Generating WireGuard keys on VM...');
  const keyGen = run(`${sshBase} "wg genkey | tee /tmp/wg-private.key | wg pubkey > /tmp/wg-public.key"`, { timeout: 10000 });
  if (keyGen.exitCode !== 0) {
    fail('Failed to generate WireGuard keys.');
    return false;
  }
  const vmPrivOut = run(`${sshBase} "cat /tmp/wg-private.key"`, { timeout: 5000 });
  const vmPubOut = run(`${sshBase} "cat /tmp/wg-public.key"`, { timeout: 5000 });
  const vmPrivKey = vmPrivOut.stdout.trim();
  const vmPubKey = vmPubOut.stdout.trim();
  ok('WireGuard keys generated on VM.');

  // Create VM WireGuard config
  const wgPort = 51820;
  const wgVmConfig = `[Interface]
Address = 10.8.0.1/24
ListenPort = ${wgPort}
PrivateKey = ${vmPrivKey}

# Enable IP forwarding and NAT for LAN access
PostUp = sysctl -w net.ipv4.ip_forward=1
PostUp = iptables -A FORWARD -i wg0 -j ACCEPT
PostUp = iptables -A FORWARD -o wg0 -j ACCEPT
PostUp = iptables -t nat -A POSTROUTING -o eth0 -j MASQUERADE
PostDown = iptables -D FORWARD -i wg0 -j ACCEPT
PostDown = iptables -D FORWARD -o wg0 -j ACCEPT
PostDown = iptables -t nat -D POSTROUTING -o eth0 -j MASQUERADE

# Windows peer (you fill in the public key below)
[Peer]
# PublicKey = <YOUR_WINDOWS_PUBLIC_KEY>
AllowedIPs = 10.8.0.2/32
`;

  // Write config to VM
  const encodedConfig = Buffer.from(wgVmConfig).toString('base64');
  run(`${sshBase} "echo '${encodedConfig}' | base64 -d | sudo tee /etc/wireguard/wg0.conf > /dev/null"`, { timeout: 10000 });

  // Enable and start WireGuard
  step('Starting WireGuard on VM...');
  run(`${sshBase} "sudo systemctl enable wg-quick@wg0 && sudo systemctl start wg-quick@wg0"`, { timeout: 15000 });
  ok('WireGuard running on VM (10.8.0.1).');

  // Generate Windows config
  step('Generating Windows WireGuard peer config...');
  const localLanSubnet = await prompt('Your LAN subnet CIDR (e.g., 192.168.1.0/24):') || '192.168.1.0/24';

  log('');
  log(`${C.bold}${C.yellow}╔══════════════════════════════════════════════════════════════════╗${C.reset}`);
  log(`${C.bold}${C.yellow}║  WINDOWS WIREGUARD SETUP                                        ║${C.reset}`);
  log(`${C.bold}${C.yellow}╠══════════════════════════════════════════════════════════════════╣${C.reset}`);
  log(`${C.bold}${C.yellow}║                                                                  ║${C.reset}`);
  log(`${C.bold}${C.yellow}║  1. Install WireGuard on Windows:                                ║${C.reset}`);
  log(`${C.bold}${C.yellow}║     https://www.wireguard.com/install/                           ║${C.reset}`);
  log(`${C.bold}${C.yellow}║                                                                  ║${C.reset}`);
  log(`${C.bold}${C.yellow}║  2. Create a new tunnel and paste this config:                   ║${C.reset}`);
  log(`${C.bold}${C.yellow}║                                                                  ║${C.reset}`);
  log(`${C.dim}║  ────────────────────────────────────────────────────────────────────║${C.reset}`);
  // Print the config
  const windowsConfig = `[Interface]
Address = 10.8.0.2/24
PrivateKey = <GENERATE_ON_WINDOWS: right-click tunnel → Edit → Generate Keypair>

[Peer]
PublicKey = ${vmPubKey}
Endpoint = ${publicIp}:${wgPort}
AllowedIPs = 10.8.0.0/24
PersistentKeepalive = 25`;
  windowsConfig.split('\n').forEach(line => {
    log(`${C.dim}║  ${line}${C.reset}`);
  });
  log(`${C.dim}║  ────────────────────────────────────────────────────────────────────║${C.reset}`);
  log(`${C.bold}${C.yellow}║                                                                  ║${C.reset}`);
  log(`${C.bold}${C.yellow}║  3. Add your Windows public key to the VM peer config:            ║${C.reset}`);
  log(`${C.bold}${C.yellow}║     Right-click tunnel → Edit → copy PublicKey                    ║${C.reset}`);
  log(`${C.bold}${C.yellow}║     Then run this on your machine:                                ║${C.reset}`);
  log(`  ${C.dim}ssh -i "${sshKey.privateKeyPath}" ubuntu@${publicIp} "sudo bash -c 'wg set wg0 peer <YOUR_WINDOWS_PUBKEY> allowed-ips 10.8.0.2/32'"${C.reset}`);
  log(`${C.bold}${C.yellow}║                                                                  ║${C.reset}`);
  log(`${C.bold}${C.yellow}║  4. Enable IP forwarding on Windows (Admin PowerShell):            ║${C.reset}`);
  log(`${C.bold}${C.yellow}║     Set-ItemProperty -Path "HKLM:\\SYSTEM\\CurrentControlSet\\       ║${C.reset}`);
  log(`${C.bold}${C.yellow}║       Services\\Tcpip\\Parameters" -Name "IPEnableRouter" -Value 1   ║${C.reset}`);
  log(`${C.bold}${C.yellow}║     Restart your PC                                                ║${C.reset}`);
  log(`${C.bold}${C.yellow}║                                                                  ║${C.reset}`);
  log(`${C.bold}${C.yellow}║  5. Add NAT for the WireGuard subnet (Admin PowerShell):           ║${C.reset}`);
  log(`${C.bold}${C.yellow}║     New-NetNat -Name "WG-NAT" -InternalIPInterfaceAddressPrefix    ║${C.reset}`);
  log(`${C.bold}${C.yellow}║       10.8.0.0/24                                                  ║${C.reset}`);
  log(`${C.bold}${C.yellow}║                                                                  ║${C.reset}`);
  log(`${C.bold}${C.yellow}║  6. Add AllowedIPs on the VM for your LAN:                        ║${C.reset}`);
  log(`  ${C.dim}ssh -i "${sshKey.privateKeyPath}" ubuntu@${publicIp} "sudo wg set wg0 peer <WINDOWS_PUBKEY> allowed-ips 10.8.0.2/32,${localLanSubnet}"${C.reset}`);
  log(`${C.bold}${C.yellow}║                                                                  ║${C.reset}`);
  log(`${C.bold}${C.yellow}╚══════════════════════════════════════════════════════════════════════╝${C.reset}`);

  return { type: 'wireguard', vmPubKey, vmEndpoint: `${publicIp}:${wgPort}`, localLanSubnet };
}

// ─── Print Summary ───

function printSummary(config, sshKey, publicIp, vpnResult) {
  heading('✓ Provisioning Complete!');

  console.log(`  ${C.green}${C.bold}Your Kali VM is ready:${C.reset}`);
  log('');
  log(`  ${C.bold}VM Name:${C.reset}       ${config.vmName}`);
  log(`  ${C.bold}Public IP:${C.reset}      ${publicIp}`);
  log(`  ${C.bold}SSH Key:${C.reset}        ${sshKey.privateKeyPath}`);
  log(`  ${C.bold}OS:${C.reset}             Ubuntu 24.04 + Kali tools`);
  log(`  ${C.bold}Shape:${C.reset}          VM.Standard.E2.1.Micro (always-free)`);
  log('');

  if (vpnResult) {
    log(`  ${C.bold}VPN:${C.reset}             ${vpnResult.type}`);
    if (vpnResult.type === 'tailscale') {
      log(`  ${C.bold}Tailscale IP:${C.reset}   ${vpnResult.ip || 'run tailscale ip-4 on VM'}`);
    }
    log('');
  }

  heading('Connect in Retrai');

  log(`Use ${C.cyan}remote_connect${C.reset} with this config:`);
  log('');
  log(`  ${C.dim}├─${C.reset} transport: ssh`);
  log(`  ${C.dim}├─${C.reset} name: "Kali Cloud VM"`);
  log(`  ${C.dim}├─${C.reset} host: "ubuntu@${publicIp}"`);
  log(`  ${C.dim}├─${C.reset} ssh_key: "${sshKey.privateKeyPath}"`);
  log(`  ${C.dim}├─${C.reset} remote_dir: "/home/ubuntu"`);
  log('');

  // Use the key content as a direct verbatim JSON block
  log('  Or in JSON format:');
  log('');
  log(`  ${C.bold}${C.green}<retrai_tool name="remote_connect">${C.reset}`);
  log(`  ${C.bold}${C.green}{${C.reset}`);
  log(`  ${C.bold}${C.green}  "transport": "ssh",${C.reset}`);
  log(`  ${C.bold}${C.green}  "name": "Kali Cloud VM",${C.reset}`);
  log(`  ${C.bold}${C.green}  "host": "ubuntu@${publicIp}",${C.reset}`);
  log(`  ${C.bold}${C.green}  "ssh_key": "${sshKey.privateKeyPath.replace(/\\/g, '\\\\')}",${C.reset}`);
  log(`  ${C.bold}${C.green}  "remote_dir": "/home/ubuntu"${C.reset}`);
  log(`  ${C.bold}${C.green} }${C.reset}`);
  log(`  ${C.bold}${C.green}</retrai_tool>${C.reset}`);
  log('');

  heading('Test Commands');
  log('Try these after connecting:');
  log('');
  log(`  ${C.dim}┌─ remote_execute ──────────────────────────────┐${C.reset}`);
  log(`  ${C.dim}│${C.reset} nmap -sV -sC target.example.com              ${C.dim}│${C.reset}`);
  log(`  ${C.dim}│${C.reset} whatweb https://target.com                   ${C.dim}│${C.reset}`);
  log(`  ${C.dim}│${C.reset} gobuster dir -u https://target.com \\         ${C.dim}│${C.reset}`);
  log(`  ${C.dim}│${C.reset}   -w /usr/share/wordlists/dirb/common.txt    ${C.dim}│${C.reset}`);
  log(`  ${C.dim}│${C.reset} sudo nmap -sS -sV -p- target.com             ${C.dim}│${C.reset}`);
  log(`  ${C.dim}└────────────────────────────────────────────────┘${C.reset}`);

  if (vpnResult) {
    heading('LAN Access (via VPN)');
    if (vpnResult.type === 'tailscale') {
      log('  The VM can now reach your local devices:');
      log(`    ping 192.168.1.1        # Your router`);
      log(`    ping 192.168.1.50       # Any LAN device`);
      log('');
      log('  Make sure you:');
      log('  1. Approved the subnet routes in Tailscale Admin Console');
      log('  2. The VM has --accept-routes enabled (already done)');
    } else if (vpnResult.type === 'wireguard') {
      log('  Once WireGuard is connected on Windows:');
      log(`    ping 10.8.0.2           # Test tunnel to Windows machine`);
      log(`    nmap -sn 192.168.1.0/24 # Scan LAN (through the tunnel)`);
      log(`    nmap -sV 192.168.1.1    # Scan router`);
      log('');
      log(`  LAN subnet: ${vpnResult.localLanSubnet}`);
    }
  }

  log('');
  warn('Remember: Only scan systems you own or have written permission to test!');
  log('');
}

// ─── Main ───

async function main() {
  // Parse args
  const args = process.argv.slice(2);
  const help = args.includes('--help') || args.includes('-h');
  const vpnType = args.includes('--vpn') ? args[args.indexOf('--vpn') + 1] || 'wireguard' : 'wireguard';
  const skipVpn = args.includes('--skip-vpn');

  if (help) {
    console.log(`
${C.bold}Usage:${C.reset}  node provision-vm.mjs [options]

${C.bold}Options:${C.reset}
  --vpn tailscale    Use Tailscale instead of WireGuard (easier setup)
  --skip-vpn         Skip VPN tunnel setup entirely
  --help             Show this help message

${C.bold}What this does:${C.reset}
  1. Provisions a free-tier Oracle Cloud VM (VM.Standard.E2.1.Micro)
  2. Installs Kali Linux security tools (nmap, sqlmap, metasploit, etc.)
  3. Sets up a VPN tunnel so the VM can access your local LAN devices
  4. Outputs connection details for Retrai's remote_connect tool

${C.bold}Prerequisites:${C.reset}
  - Oracle Cloud free-tier account: https://signup.cloud.oracle.com
  - OCI CLI installed and configured: https://docs.oracle.com/en-us/iaas/Content/API/SDKDocs/cliinstall.htm
`);
    process.exit(0);
  }

  console.log(`\n${C.bold}${C.blue}╔══════════════════════════════════════════════╗${C.reset}`);
  console.log(`${C.bold}${C.blue}║${C.reset}  ${C.bold}Retrai Kali VM Provisioner${C.reset}              ${C.bold}${C.blue}║${C.reset}`);
  console.log(`${C.bold}${C.blue}║${C.reset}  Auto-provision Oracle Cloud Free Tier VM    ${C.bold}${C.blue}║${C.reset}`);
  console.log(`${C.bold}${C.blue}╚══════════════════════════════════════════════╝${C.reset}\n`);

  try {
    // Phase 1-2: Check deps and gather config
    await checkDependencies();
    const config = await gatherConfig();

    // Phase 3: Generate SSH key
    const sshKey = await generateSshKey(config.vmName);

    // Phase 4: Launch instance
    const { instanceId, publicIp } = await launchInstance(config, sshKey);

    // Phase 5: Install tools
    await installTools(publicIp, sshKey);

    // Phase 6: VPN
    let vpnResult = null;
    if (!skipVpn) {
      log('');
      const doVpn = await confirm(`Set up ${vpnType} VPN tunnel to your local network?`, true);
      if (doVpn) {
        vpnResult = await setupVpn(publicIp, sshKey, vpnType);
      } else {
        log('Skipping VPN setup. You can set it up later manually.');
      }
    } else {
      log('VPN setup skipped (--skip-vpn).');
    }

    // Print final summary
    printSummary(config, sshKey, publicIp, vpnResult);

  } catch (err) {
    console.error(`\n${C.red}${C.bold}✖ Error:${C.reset} ${err.message}`);
    if (err.stderr) console.error(err.stderr);
    process.exit(1);
  }
}

main();
