# Retrai Setup Scripts

Automated scripts for setting up the Retrai shell server, provisioning a Kali Linux cloud VM with VPN tunnel, and configuring Tailscale for LAN access.

---

## Table of Contents

- [Quick Start](#quick-start)
- [Script Overview](#script-overview)
  - [1. `setup.bat` — Windows One-Click Installer](#1-setupbat--windows-one-click-installer)
  - [2. `setup.sh` — Linux / macOS One-Click Installer](#2-setupsh--linux--macos-one-click-installer)
  - [3. `shell-server/setup-client.mjs` — Shell Server Admin Service](#3-shell-serversetup-clientmjs--shell-server-admin-service)
  - [4. `shell-server/provision-vm.mjs` — Kali VM Cloud Provisioner](#4-shell-serverprovision-vmmjs--kali-vm-cloud-provisioner)
  - [5. `scripts/tailscale-windows.ps1` — Windows Tailscale VPN Setup](#5-scriptstailscale-windowspowershell--windows-tailscale-vpn-setup)
- [Flow Chart](#flow-chart)
- [Prerequisites](#prerequisites)
- [Troubleshooting](#troubleshooting)

---

## Quick Start

### Windows

```cmd
:: Run the interactive menu
setup.bat

:: Non-interactive examples:
setup.bat --shell-server
setup.bat --provision-vm [--vpn tailscale]
setup.bat --status
```

### Linux / macOS

```bash
# Run the interactive menu
bash setup.sh

# Non-interactive from command line:
bash setup.sh --shell-server
bash setup.sh --provision-vm --vpn tailscale
bash setup.sh --status
```

---

## Script Overview

```
project-root/
├── setup.bat                          # Windows interactive installer menu
├── setup.sh                           # Linux/macOS interactive installer menu
├── shell-server/
│   ├── setup-client.mjs               # Registers shell server as a system service
│   ├── provision-vm.mjs               # Provisions Kali VM on Oracle Cloud
│   └── index.mjs                      # The shell server itself (started by the service)
└── scripts/
    └── tailscale-windows.ps1          # Tailscale VPN config for Windows
```

---

### 1. `setup.bat` — Windows One-Click Installer

**Location:** `./setup.bat`  
**Platform:** Windows (cmd.exe)  
**Prerequisites:** Node.js 18+

An interactive menu-driven installer. Detects Node.js version and presents 6 options:

| Option | Action | Requirements |
|--------|--------|-------------|
| **1** | Install shell server as a Windows Scheduled Task (admin/elevated) | Administrator privileges |
| **2** | Provision Kali VM on Oracle Cloud Free Tier (WireGuard VPN) | OCI CLI configured |
| **3** | Check shell server service status | — |
| **4** | Install shell server npm dependencies only | — |
| **5** | Provision Kali VM (Tailscale VPN instead of WireGuard) | OCI CLI + Tailscale account |
| **6** | Run Tailscale Windows VPN setup script | Tailscale account |

**Non-interactive flags:**

```cmd
setup.bat --shell-server      # Run shell server setup directly
setup.bat --provision-vm       # Run VM provisioning directly
setup.bat --status             # Check service status and exit
setup.bat --help               # Show help
```

---

### 2. `setup.sh` — Linux / macOS One-Click Installer

**Location:** `./setup.sh`  
**Platform:** Linux, macOS, WSL  
**Prerequisites:** Node.js 18+

The Unix equivalent of `setup.bat`. Same menu, same options, but installs the shell server using:

- **Linux:** `systemd` service (`retrai-shell-server`)
- **macOS:** `launchd` daemon (`com.retrai.shell-server`)

**Non-interactive flags:**

```bash
bash setup.sh --shell-server          # Run shell server setup directly
bash setup.sh --provision-vm          # Run VM provisioning directly
bash setup.sh --provision-vm --vpn tailscale  # Provision with Tailscale
bash setup.sh --status                # Check service status and exit
bash setup.sh --help                  # Show help
```

**Version check:**

```
Node.js ≥ 18 required. Version is extracted with:
  sed 's/v//;s/\..*//'     (Linux/macOS)
  tokens=1 delims=v.       (Windows batch)
```

---

### 3. `shell-server/setup-client.mjs` — Shell Server Admin Service

**Location:** `shell-server/setup-client.mjs`  
**Platform:** Windows, macOS, Linux  
**Prerequisites:** Node.js 18+

Registers the Retrai shell server (`index.mjs`) as a persistent system service that:

- Starts automatically at boot/login
- Runs with elevated privileges
- Listens on `ws://127.0.0.1:9234` (loopback only)
- Restarts automatically if it crashes

**Service registration by OS:**

| OS | Service Type | Service Name | Privileges |
|----|-------------|--------------|------------|
| Windows | Scheduled Task | `RetraiShellServer` | Highest available |
| macOS | launchd daemon | `com.retrai.shell-server` | root |
| Linux | systemd service | `retrai-shell-server` | root |

**Usage:**

```bash
node setup-client.mjs             # Interactive setup
node setup-client.mjs --uninstall # Remove the service
node setup-client.mjs --status    # Check service status
```

**What it does:**

1. Checks Node.js ≥ 18 (guides installation if missing)
2. Installs npm dependencies (`npm install --no-audit --no-fund`)
3. Registers the OS-level startup service
4. Starts the service immediately
5. Prints summary with management commands

**Health check:** `http://127.0.0.1:9234/health`

---

### 4. `shell-server/provision-vm.mjs` — Kali VM Cloud Provisioner

**Location:** `shell-server/provision-vm.mjs`  
**Platform:** Windows, macOS, Linux (runs wherever Node.js is available)  
**Prerequisites:** [OCI CLI](https://docs.oracle.com/en-us/iaas/Content/API/SDKDocs/cliinstall.htm) installed and configured

Auto-provisions a free-tier Oracle Cloud VM with Kali security tools and a VPN tunnel back to your local network.

**Provisioning phases:**

| Phase | What happens |
|-------|-------------|
| **1** | Checks OCI CLI, SSH client, and permissions |
| **2** | Discovers compartments, availability domains, subnets, and Ubuntu 24.04 images |
| **3** | Generates a 4096-bit RSA SSH key pair |
| **4** | Launches a `VM.Standard.E2.1.Micro` (always-free) instance |
| **5** | Installs 20+ Kali security tools (nmap, sqlmap, metasploit, hydra, gobuster, etc.) |
| **6** | Sets up WireGuard or Tailscale VPN tunnel for LAN access |

**Installed tools:**

```
nmap, sqlmap, hydra, gobuster, nikto, dirb, netcat, john,
dnsutils, whatweb, ffuf, wfuzz, metasploit-framework,
python3-pip, git, curl, wget, tcpdump, exploitdb, enum4linux,
smbclient, impacket (Python), SecLists (optional)
```

**Usage:**

```bash
node provision-vm.mjs                          # Interactive (WireGuard VPN)
node provision-vm.mjs --vpn tailscale           # Tailscale VPN (easier)
node provision-vm.mjs --skip-vpn                # No VPN
node provision-vm.mjs --help                    # Show help
```

**VPN options:**

| VPN | Setup difficulty | What's needed |
|-----|-----------------|---------------|
| **WireGuard** | Moderate | Windows: install WireGuard client, configure tunnel, enable IP forwarding, add NAT |
| **Tailscale** | Easy | Same Tailscale account on VM + Windows, approve subnet routes in admin console |

**Output:** Connection details ready for Retrai's `remote_connect` tool:

```
<retrai_tool name="remote_connect">
{
  "transport": "ssh",
  "name": "Kali Cloud VM",
  "host": "ubuntu@<PUBLIC_IP>",
  "ssh_key": "<PATH_TO_KEY>",
  "remote_dir": "/home/ubuntu"
}
</retrai_tool>
```

---

### 5. `scripts/tailscale-windows.ps1` — Windows Tailscale VPN Setup

**Location:** `scripts/tailscale-windows.ps1`  
**Platform:** Windows PowerShell (must run as Administrator)  
**Prerequisites:** [Tailscale](https://tailscale.com/download) account

Automates the Windows-side Tailset configuration so the Kali VM can reach devices on your local LAN through the VPN tunnel.

**What it does:**

| Step | Action |
|------|--------|
| **1** | Installs Tailscale (via winget → MSI fallback) if missing |
| **2** | Checks/starts the Tailscale service |
| **3** | Auto-detects LAN subnet CIDR from physical network adapters |
| **4** | Signs into Tailscale (interactive browser or pre-auth key) |
| **5** | Enables subnet route advertising (`tailscale set --advertise-routes=<LAN>`) |
| **6** | Opens Admin Console for route approval |
| **7** | Verifies Kali VM peer is reachable |

**Parameters:**

```powershell
.\tailscale-windows.ps1                          # Interactive setup
.\tailscale-windows.ps1 -LanSubnet "10.0.0.0/24" # Fixed LAN subnet
.\tailscale-windows.ps1 -AuthKey "tskey-auth-xxxxx" -LanSubnet "192.168.1.0/24"  # Non-interactive
.\tailscale-windows.ps1 -SkipInstall              # Already installed
.\tailscale-windows.ps1 -AdminConsole             # Just open admin console
```

**3-step post-setup:**

1. Install Tailscale on Windows → [tailscale.com/download](https://tailscale.com/download)
2. Sign in with same account as the Kali VM
3. Approve subnet routes at [login.tailscale.com/admin/machines](https://login.tailscale.com/admin/machines)

---

## Flow Chart

```
┌──────────────────────────────────────────────────────────────────┐
│                     Retrai Setup Flow                             │
└──────────────────────────────────────────────────────────────────┘

                            ┌─────────────┐
                            │ START HERE   │
                            │ (user's PC)  │
                            └──────┬───────┘
                                   │
                            ┌──────▼───────┐
                            │  Node.js 18+ │
                            │  installed?  │
                            └──────┬───────┘
                                   │
                    ┌───── no ─────┴──── yes ─────┐
                    ▼                             ▼
            ┌──────────────┐           ┌───────────────────┐
            │ Install from │           │  Choose your path │
            │ nodejs.org   │           └────────┬──────────┘
            └──────────────┘                    │
                                        ┌───────┴────────┐
                                        │                │
                                  ┌─────▼────┐    ┌─────▼────┐
                                  │ SETUP    │    │ PROVISION│
                                  │ SHELL    │    │ KALI VM  │
                                  │ SERVER   │    │ (cloud)  │
                                  └─────┬────┘    └─────┬────┘
                                        │                │
                                        ▼                ▼
                            ┌───────────────────┐  ┌──────────────────┐
                            │ setup-client.mjs  │  │ provision-vm.mjs │
                            │ registers as OS   │  │ 1. OCI CLI check │
                            │ startup service:  │  │ 2. Pick VCN/sub  │
                            │  Windows: Task    │  │ 3. Gen SSH key   │
                            │  macOS: launchd   │  │ 4. Launch micro  │
                            │  Linux: systemd   │  │    VM instance   │
                            │                   │  │ 5. Install Kali  │
                            │ Listens on:       │  │    security tools│
                            │ ws://127.0.0.1    │  │ 6. Set up VPN    │
                            │       :9234       │  │    tunnel        │
                            └───────────────────┘  └────────┬─────────┘
                                        │                    │
                                        │            ┌───────┴───────┐
                                        │            │               │
                                        │      ┌─────▼────┐   ┌─────▼────┐
                                        │      │ WireGuard│   │ Tailscale│
                                        │      │ (manual  │   │ (easier) │
                                        │      │  config) │   └─────┬────┘
                                        │      └─────┬────┘         │
                                        │            │               │
                                        └──────┬─────┴───────────────┘
                                               │
                                               ▼
                                    ┌──────────────────────┐
                                    │ Windows-side Tailscale │
                                    │ config (if Tailscale)  │
                                    │ tailscale-windows.ps1 │
                                    └──────────────────────┘
                                               │
                                               ▼
                                    ┌──────────────────────┐
                                    │  VM → LAN accessible │
                                    │  via VPN tunnel      │
                                    │                      │
                                    │  Connect via Retrai: │
                                    │  remote_connect → SSH│
                                    │  → Kali tools ready  │
                                    └──────────────────────┘
```

---

## Prerequisites

| Requirement | For | Install |
|-------------|-----|---------|
| Node.js 18+ | All scripts | [nodejs.org](https://nodejs.org/) |
| OCI CLI | VM provisioning | [docs.oracle.com](https://docs.oracle.com/en-us/iaas/Content/API/SDKDocs/cliinstall.htm) |
| Oracle Cloud account | VM provisioning | [signup.cloud.oracle.com](https://signup.cloud.oracle.com) (free tier) |
| Tailscale account | Tailscale VPN | [tailscale.com](https://tailscale.com) (free for personal use) |
| Administrator/sudo | Service registration | Built into OS |
| SSH client | VM provisioning | Windows: OpenSSH Client feature, Linux/macOS: included |

---

## Puter-Only Architecture

Retrai is built around **Puter.js** — a cloud OS SDK that provides all backend services through a single client-side library. The frontend has **no server-side backend, no API keys, and no third-party cloud services**. Every operation goes through Puter's infrastructure.

### Why Puter-only?

| Problem | Puter Solution |
|---------|---------------|
| No backend to deploy | All services run client-side via Puter.js |
| No API keys needed | Puter handles auth, billing, and routing |
| No CORS issues | `puter.net.fetch()` proxies all HTTP requests |
| No file servers | `puter.fs` provides cloud storage |
| No database | `puter.kv` provides persistent key-value storage |
| No AI API keys | `puter.ai.chat()` / `puter.ai.txt2img()` / etc. |

### Service Map

| Category | Puter Function | Local Service/File |
|----------|---------------|-------------------|
| **AI Chat** | `puter.ai.chat()` | `src/services/aiService.ts` |
| **Image Generation** | `puter.ai.txt2img()` | `src/services/aiService.ts` |
| **OCR / Image-to-Text** | `puter.ai.img2txt()` | `src/services/aiService.ts` |
| **Video Generation** | `puter.ai.txt2vid()` | `src/services/puterAI.ts` |
| **Text-to-Speech** | `puter.ai.txt2speech()` | `src/services/ttsService.ts` |
| **Speech-to-Text** | `puter.ai.speech2txt()` | `src/services/aiService.ts` |
| **Voice Modification** | `puter.ai.speech2speech()` | `src/services/ttsService.ts` |
| **Model Discovery** | `puter.ai.listModels()` | `src/services/puterAI.ts` |
| **Web Search** | `puter.ai.chat()` + `web_search:true` | `src/tools/utils/serpSearch.ts` |
| **HTTP Fetch** | `puter.net.fetch()` | `src/services/networkingService.ts` |
| **Raw TCP Sockets** | `puter.net.Socket()` | `src/services/networkingService.ts` |
| **File Storage** | `puter.fs.*` | `src/services/storageService.ts` |
| **Key-Value Store** | `puter.kv.*` | `src/services/storageService.ts` |
| **Authentication** | `puter.auth.*` | `src/services/authService.ts` |
| **Hosting** | `puter.hosting.*` | `src/services/hostingService.ts` |
| **Workers** | `puter.workers.*` | `src/services/workerService.ts` |
| **Apps** | `puter.apps.*` | `src/services/appInfoService.ts` |
| **DNS** | `puter.dns.*` | `src/services/dnsService.ts` |
| **WHOIS** | `puter.net.fetch()` | `src/services/whoisService.ts` |
| **Permissions** | `puter.perms.*` | `src/services/permissionService.ts` |
| **Desktop UI** | `puter.ui.*` | `src/tools/builtin/ui*.ts` |
| **Peer Networking** | `puter.peer.*` | via Puter.js directly |

### How Puter.js is loaded

The app initializes Puter via the global `puter` object injected by the Puter.js SDK script (loaded in `index.html`). The `src/services/puter.ts` module provides a typed wrapper:

```typescript
import { getPuter, isPuterReady } from '@/services/puter';

const puter = getPuter();
const result = await puter.ai.chat('Hello!', { model: 'gpt-4o-mini' });
```

### What this means for development

- **No backend server** — The entire app is a static frontend. No Express, no API routes, no database migrations.
- **No environment variables** — No `API_KEY`, `DATABASE_URL`, or `SECRET` variables to manage.
- **No CORS configuration** — `puter.net.fetch()` proxies all outbound HTTP requests through Puter's WISP protocol.
- **Built-in billing** — Users pay Puter directly for AI usage. The app uses `billed_to: 'user'` on all AI calls.
- **Cross-platform networking** — Raw TCP sockets through `puter.net.Socket()` work from the browser without a local proxy.

### Puter.js SDK Setup

1. **Include the Puter.js script** in your HTML:

   ```html
   <script src="https://js.puter.com/v2/puter.js"></script>
   ```

   This is already done in `index.html`. The script injects the global `puter` object.

2. **Register your app** at [puter.com](https://puter.com) to get an `appID`. This links the app to Puter's infrastructure.

3. **Use `puter.init()`** in your app entry point (already done in `src/main.tsx`):

   ```typescript
   window.puter.init({ appID: 'your-app-id' });
   ```

4. **That's it.** No further configuration needed. All Puter APIs are available immediately:

   ```typescript
   // AI Chat — streaming
   const stream = await puter.ai.chat(messages, { stream: true });
   for await (const part of stream) { console.log(part.text); }

   // File system
   await puter.fs.write('/path/to/file.txt', 'Hello, Puter!');

   // Key-Value store
   await puter.kv.set('myKey', { data: 'anything' });
   const value = await puter.kv.get('myKey');

   // CORS-free HTTP fetch
   const response = await puter.net.fetch('https://api.github.com/repos/puterjs/puter');

   // Image generation
   const image = await puter.ai.txt2img('A futuristic city at sunset');
   ```

### Reference

- [Puter.js Documentation](https://docs.puter.com)
- [Puter.js GitHub](https://github.com/puterjs/puter)
- [Puter Console](https://puter.com/app/console) — explore APIs interactively
