#!/usr/bin/env node

/**
 * puter-deploy.mjs — Deploy this frontend-react app to Puter Hosting
 *
 * A Node.js script that uses the @heyputer/puter.js SDK (Node 24+) to
 * authenticate and deploy the built app to Puter Hosting.
 *
 * Usage:
 *   node puter-deploy.mjs
 *
 * First run opens a browser for login; the token is cached to .puter-token
 * so subsequent runs are silent.
 */

import { readFileSync, readdirSync, statSync, existsSync, writeFileSync } from 'fs';
import { join, relative } from 'path';
import { init, getAuthToken } from '@heyputer/puter.js/src/init.cjs';

const DIST_DIR = 'dist';
const SITE_NAME = 'retrai-workspace';
const UPLOAD_DIR = `retrai-deploy-${SITE_NAME}`;
const TOKEN_FILE = '.puter-token';

/**
 * Recursively collect all files in a directory with their contents.
 */
function collectFiles(dirPath, baseDir = dirPath) {
  const entries = readdirSync(dirPath);
  const files = [];

  for (const entry of entries) {
    const fullPath = join(dirPath, entry);
    const relPath = relative(baseDir, fullPath).replace(/\\/g, '/');
    const stat = statSync(fullPath);

    if (stat.isDirectory()) {
      files.push(...collectFiles(fullPath, baseDir));
    } else {
      const content = readFileSync(fullPath);
      files.push({ path: relPath, content, size: stat.size, mime: getMimeType(relPath) });
    }
  }

  return files;
}

function getMimeType(filePath) {
  const ext = filePath.split('.').pop().toLowerCase();
  const mimes = {
    'html': 'text/html',
    'js': 'application/javascript',
    'mjs': 'application/javascript',
    'css': 'text/css',
    'json': 'application/json',
    'png': 'image/png',
    'jpg': 'image/jpeg',
    'jpeg': 'image/jpeg',
    'gif': 'image/gif',
    'svg': 'image/svg+xml',
    'ico': 'image/x-icon',
    'webp': 'image/webp',
    'woff': 'font/woff',
    'woff2': 'font/woff2',
    'ttf': 'font/ttf',
    'txt': 'text/plain',
    'xml': 'application/xml',
    'md': 'text/markdown',
  };
  return mimes[ext] || 'application/octet-stream';
}

async function main() {
  console.log(`\n  === Puter Hosting Deploy: ${SITE_NAME} ===\n`);

  // 1. Check if dist/ exists
  if (!existsSync(DIST_DIR)) {
    console.log(`  ❌ ${DIST_DIR}/ directory not found.`);
    console.log('  Run "npm run build" first.\n');
    process.exit(1);
  }

  // 2. Authenticate — use cached token if available, otherwise browser login
  let token;
  if (existsSync(TOKEN_FILE)) {
    token = readFileSync(TOKEN_FILE, 'utf-8').trim();
    console.log('  🔑 Using cached auth token from .puter-token\n');
  } else {
    console.log('  🔑 No cached token found. Opening browser for Puter login...\n');
    token = await getAuthToken();
    writeFileSync(TOKEN_FILE, token, 'utf-8');
    console.log('  ✅ Token cached to .puter-token\n');
  }

  // 3. Initialize Puter client
  const puter = init(token);

  // 4. Collect local files
  console.log(`  📂 Reading files from ${DIST_DIR}/ ...`);
  const files = collectFiles(DIST_DIR);
  console.log(`  📦 Found ${files.length} files to upload\n`);

  // 5. Upload files to Puter FS
  console.log('  📤 Uploading to Puter FS...');
  const filePaths = [];

  for (const file of files) {
    const remotePath = `${UPLOAD_DIR}/${file.path}`;
    try {
      // Ensure parent directory exists
      const parentDir = remotePath.split('/').slice(0, -1).join('/');
      try { await puter.fs.mkdir(parentDir, { recursive: true }); } catch {}

      // Write file with overwrite
      await puter.fs.write(remotePath, file.content, { overwrite: true });
      filePaths.push(remotePath);
      console.log(`    ✓ ${file.path} (${(file.size / 1024).toFixed(1)}KB)`);
    } catch (err) {
      console.log(`    ✗ ${file.path} — ${err.message || 'upload failed'}`);
    }
  }

  console.log(`\n  ✅ Uploaded ${filePaths.length}/${files.length} files to puter:${UPLOAD_DIR}/\n`);

  // 6. Create or update hosting site
  console.log('  🌐 Creating hosting site...');
  try {
    let site;
    // Try create first
    try {
      site = await puter.hosting.create({
        name: SITE_NAME,
        root: UPLOAD_DIR,
      });
    } catch (createErr) {
      // Site might already exist — try update
      const msg = String(createErr?.message || '').toLowerCase();
      if (msg.includes('exist')) {
        console.log('  ⚠️ Site already exists, updating...');
        site = await puter.hosting.update({
          name: SITE_NAME,
          root: UPLOAD_DIR,
        });
      } else {
        throw createErr;
      }
    }

    const url = site?.url || site?.siteUrl || `https://${SITE_NAME}.puter.site`;
    console.log(`\n  ✅ Deployed successfully!`);
    console.log(`  🔗 ${url}\n`);
    return url;
  } catch (err) {
    console.log(`\n  ❌ Hosting creation failed: ${err?.message || 'Unknown error'}`);
    console.log('  Your files are still uploaded to Puter FS at:');
    console.log(`    puter:${UPLOAD_DIR}/\n`);
    console.log('  Try using the Hosting tab in the app instead.\n');
    process.exit(1);
  }
}

// Run if executed directly
main().catch(err => {
  console.error('Deploy failed:', err?.message || err);
  process.exit(1);
});
