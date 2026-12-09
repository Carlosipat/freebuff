/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { spawn } from 'child_process';
import { existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// ─── Auto-start shell server ───

let shellProc: ReturnType<typeof spawn> | null = null;
let shellStarting = false;

function startShellServer() {
  if (shellProc || shellStarting) return;
  shellStarting = true;

  const shellDir = resolve(__dirname, 'shell-server');

  // Check dependencies first
  if (!existsSync(resolve(shellDir, 'node_modules', 'ws'))) {
    console.log('\n  [shell-server] Installing dependencies...');
    const install = spawn('npm', ['install', '--no-audit', '--no-fund'], {
      cwd: shellDir,
      stdio: 'pipe',
      shell: true,
    });
    install.stdout?.on('data', (d: Buffer) => process.stdout.write(`  [npm] ${d}`));
    install.stderr?.on('data', (d: Buffer) => process.stderr.write(`  [npm] ${d}`));
    install.on('close', (code: number | null) => {
      if (code === 0) {
        console.log('  [shell-server] Dependencies installed');
        bootServer(shellDir);
      } else {
        console.error('  [shell-server] Failed to install dependencies');
        shellStarting = false;
      }
    });
    return;
  }
  bootServer(shellDir);
}

function bootServer(shellDir: string) {
  shellProc = spawn('node', ['index.mjs'], {
    cwd: shellDir,
    stdio: 'pipe',
    shell: true,
  });

  shellProc.stdout?.on('data', (data: Buffer) => {
    const line = data.toString().trim();
    if (line) process.stdout.write(`  ${line}\n`);
  });

  shellProc.stderr?.on('data', (data: Buffer) => {
    const line = data.toString().trim();
    if (line) process.stderr.write(`  ${line}\n`);
  });

  shellProc.on('error', (err: Error) => {
    console.error(`  [shell-server] Error: ${err.message}`);
    shellProc = null;
    shellStarting = false;
  });

  shellProc.on('exit', (code: number | null) => {
    console.log(`  [shell-server] Exited (code ${code})`);
    shellProc = null;
    shellStarting = false;
  });
}

// ─── Vite config ───

export default defineConfig({
  plugins: [
    react(),
    // Inline plugin: auto-start shell server + HTTP restart endpoint
    {
      name: 'shell-server-auto-start',
      configureServer(server) {
        // Shell server disabled
        setTimeout(() => startShellServer(), 1500);

        // HTTP endpoint for browser-triggered shell server restart
        server.middlewares.use((req, res, next) => {
          if (req.url === '/__start-shell-server') {
            if (!shellProc && !shellStarting) {
              startShellServer();
              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ status: 'starting' }));
            } else {
              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({
                status: shellProc ? 'running' : 'starting',
                pid: shellProc?.pid || null,
              }));
            }
            return;
          }
          next();
        });
      },
    },
  ],
  server: {
    port: 5173,
    host: true,
    // Freebuff preview hostnames change per session, so allow the platform
    // domains instead of a single temporary hostname. Add extras with
    // __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS when needed.
    allowedHosts: ['.freebuff.site', '.agent37.app'],
  },
  resolve: {
    alias: {
      '@': '/src',
    },
  },
  optimizeDeps: {
    include: ['pdfjs-dist'],
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/test-setup.ts',
    testTimeout: 15000,
    hookTimeout: 15000,
  },
});
