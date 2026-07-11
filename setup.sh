#!/usr/bin/env bash
# ============================================================================
# setup.sh — Retrai One-Click Installer (Linux / macOS / WSL)
# ============================================================================
# Run this script to:
#   1. Install/configure the Retrai shell server as a system service
#   2. Provision an Oracle Cloud Kali VM with VPN tunnel
#
# Usage:  bash setup.sh        (interactive menu)
#         bash setup.sh --help (show help)
#
# This script checks for Node.js and then launches the appropriate setup script.
# ============================================================================

set -euo pipefail

# ─── Config ───

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SHELL_SERVER_DIR="$SCRIPT_DIR/shell-server"
MIN_NODE_MAJOR=18

# ─── ANSI Colors ───

BOLD='\033[1m'
DIM='\033[2m'
GREEN='\033[32m'
YELLOW='\033[33m'
RED='\033[31m'
CYAN='\033[36m'
BLUE='\033[34m'
RESET='\033[0m'

# ─── Helpers ───

log()  { echo -e "${DIM}│${RESET} $*"; }
ok()   { echo -e "  ${GREEN}✔${RESET} $*"; }
warn() { echo -e "  ${YELLOW}⚠${RESET} $*"; }
fail() { echo -e "  ${RED}✖${RESET} $*"; }
step() { echo -e "\n${BOLD}${CYAN}◆${RESET} ${BOLD}$*${RESET}"; }
header() {
  echo ""
  echo -e "${BOLD}${BLUE}  ╔══════════════════════════════════════════════════╗${RESET}"
  echo -e "${BOLD}${BLUE}  ║     Retrai Setup — One-Click Installer          ║${RESET}"
  echo -e "${BOLD}${BLUE}  ╚══════════════════════════════════════════════════╝${RESET}"
  echo ""
}

# ─── Check Node.js ───

check_node() {
  step "Checking Node.js..."

  if ! command -v node &>/dev/null; then
    fail "Node.js is not installed or not on PATH."
    echo ""
    echo "  Install it from: https://nodejs.org/"
    echo "  Or use a version manager:"
    echo "    curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash"
    echo "    nvm install 20"
    echo ""
    return 1
  fi

  local version
  version=$(node --version 2>/dev/null | sed 's/v//;s/\..*//')
  if [ -z "$version" ] || [ "$version" -lt "$MIN_NODE_MAJOR" ]; then
    fail "Node.js $(node --version 2>/dev/null || echo 'not found') — need v${MIN_NODE_MAJOR}+"
    echo "  Download: https://nodejs.org/"
    return 1
  fi

  ok "Node.js $(node --version) detected"
  return 0
}

# ─── Menu ───

show_menu() {
  clear 2>/dev/null || true
  header

  echo "  ${BOLD}${CYAN}═════ Retrai Setup Menu ═════${RESET}"
  echo ""
  echo "  ${BOLD}1${RESET}  Setup Shell Server as Admin Service"
  echo "       Installs the shell server as a startup service with"
  echo "       elevated privileges (launchd/systemd)."
  echo -e "       ${DIM}Requires: sudo privileges${RESET}"
  echo ""
  echo "  ${BOLD}2${RESET}  Provision Kali VM on Oracle Cloud Free Tier"
  echo "       Creates a free-tier VM, installs Kali security tools,"
  echo "       and sets up a WireGuard VPN tunnel."
  echo -e "       ${DIM}Requires: OCI CLI configured${RESET}"
  echo ""
  echo "  ${BOLD}3${RESET}  Check Service Status"
  echo "       Shows whether the shell server service is running."
  echo ""
  echo "  ${BOLD}4${RESET}  Install Shell Server Dependencies Only"
  echo "       Just runs npm install in shell-server/"
  echo ""
  echo "  ${BOLD}5${RESET}  Provision Kali VM (Tailscale VPN)"
  echo "       Same as option 2 but uses Tailscale for easier setup."
  echo -e "       ${DIM}Requires: OCI CLI + Tailscale account${RESET}"
  echo ""
  echo "  ${BOLD}0${RESET}  Exit"
  echo ""
  read -r -p $'  \033[36m?\033[0m Select option (0-5): ' CHOICE
  echo ""
}

# ─── Run Node.js Script ───

run_node_script() {
  local script="$1"
  shift
  if [ ! -f "$SHELL_SERVER_DIR/$script" ]; then
    fail "shell-server/$script not found."
    echo "  Make sure this script is in the project root."
    return 1
  fi
  (cd "$SHELL_SERVER_DIR" && exec node "$script" "$@")
}

# ─── Option 1: Setup Shell Server ───

setup_shell_server() {
  step "Shell Server Setup"
  echo ""
  echo "  This will install the Retrai shell server as a system service"
  echo "  running with elevated privileges."
  echo ""
  echo "  The server listens on: ws://127.0.0.1:9234"
  echo ""

  if [ "$(id -u)" -ne 0 ]; then
    warn "Not running as root/sudo."
    echo "  Service registration requires root privileges."
    echo "  Some features may be limited."
    echo ""
  fi

  echo "  Running setup-client.mjs..."
  echo ""
  run_node_script "setup-client.mjs" || true
  echo ""
  read -r -p "  Press Enter to return to menu..."
}

# ─── Option 2: Provision Kali VM ───

provision_vm() {
  step "Kali VM Provisioning"
  echo ""
  echo "  This will:"
  echo "    1. Launch a VM.Standard.E2.1.Micro on Oracle Cloud"
  echo "    2. Install Kali security tools"
  echo "    3. Set up a WireGuard VPN tunnel"
  echo ""
  echo -e "  ${YELLOW}⚠ Requires: OCI CLI installed and configured${RESET}"
  echo "    https://docs.oracle.com/en-us/iaas/Content/API/SDKDocs/cliinstall.htm"
  echo ""
  read -r -p "  Continue? (Y/n): " CONTINUE
  if [[ "$CONTINUE" =~ ^[Nn] ]]; then
    return
  fi

  run_node_script "provision-vm.mjs" || true
  echo ""
  read -r -p "  Press Enter to return to menu..."
}

# ─── Option 3: Check Status ───

check_status() {
  step "Service Status"
  echo ""

  # Check OS type
  local os
  os="$(uname -s)"

  case "$os" in
    Darwin)
      if sudo launchctl list com.retrai.shell-server &>/dev/null 2>&1; then
        ok 'launchd service "com.retrai.shell-server" is loaded'
      else
        warn 'launchd service "com.retrai.shell-server" is NOT installed'
        echo "  Use option 1 to install it."
      fi
      ;;
    Linux)
      if systemctl is-active retrai-shell-server &>/dev/null 2>&1; then
        ok 'systemd service "retrai-shell-server" is active'
      else
        warn 'systemd service "retrai-shell-server" is NOT active'
        echo "  Use option 1 to install it."
      fi
      ;;
    *)
      warn "Unknown OS: $os"
      ;;
  esac
  echo ""

  # Check if port 9234 is listening
  if command -v ss &>/dev/null; then
    if ss -tlnp | grep -q ":9234"; then
      ok "Shell server is RUNNING on port 9234"
    else
      warn "Shell server is NOT currently running on port 9234"
    fi
  elif command -v netstat &>/dev/null; then
    if netstat -an | grep ":9234" | grep -q "LISTEN"; then
      ok "Shell server is RUNNING on port 9234"
    else
      warn "Shell server is NOT currently running on port 9234"
    fi
  elif command -v lsof &>/dev/null; then
    if lsof -i :9234 &>/dev/null; then
      ok "Shell server is RUNNING on port 9234"
    else
      warn "Shell server is NOT currently running on port 9234"
    fi
  fi
  echo ""

  if command -v node &>/dev/null; then
    ok "Node.js $(node --version) available"
  fi
  echo ""
  read -r -p "  Press Enter to return to menu..."
}

# ─── Option 4: Install Dependencies Only ───

install_deps() {
  step "Installing Shell Server Dependencies"
  echo ""
  if [ ! -f "$SHELL_SERVER_DIR/package.json" ]; then
    fail "shell-server/package.json not found."
    read -r -p "  Press Enter to return to menu..."
    return
  fi

  echo "  Running: npm install --no-audit --no-fund"
  echo ""
  cd "$SHELL_SERVER_DIR"
  npm install --no-audit --no-fund || true
  cd "$SCRIPT_DIR"
  echo ""
  ok "Done"
  echo ""
  read -r -p "  Press Enter to return to menu..."
}

# ─── Option 5: Provision Kali VM (Tailscale) ───

provision_vm_tailscale() {
  step "Kali VM Provisioning (Tailscale VPN)"
  echo ""
  echo "  This will:"
  echo "    1. Launch a VM.Standard.E2.1.Micro on Oracle Cloud"
  echo "    2. Install Kali security tools"
  echo "    3. Set up a Tailscale VPN tunnel (easier than WireGuard)"
  echo ""
  echo -e "  ${YELLOW}⚠ Requires: OCI CLI + Tailscale account${RESET}"
  echo ""
  read -r -p "  Continue? (Y/n): " CONTINUE
  if [[ "$CONTINUE" =~ ^[Nn] ]]; then
    return
  fi

  run_node_script "provision-vm.mjs" "--vpn" "tailscale" || true
  echo ""
  read -r -p "  Press Enter to return to menu..."
}

# ─── Help ───

show_help() {
  echo ""
  echo -e "${BOLD}Usage:${RESET}  bash setup.sh [options]"
  echo ""
  echo -e "${BOLD}Options:${RESET}"
  echo "  --shell-server   Run shell server setup directly (non-interactive)"
  echo "  --provision-vm   Run VM provisioning directly (non-interactive)"
  echo "  --status         Check service status and exit"
  echo "  --help           Show this help message"
  echo ""
  echo -e "${BOLD}Without options,${RESET} the interactive menu is shown."
  echo ""
}

# ─── Main ───

main() {
  local args=("$@")

  # Non-interactive modes
  if [ "${#args[@]}" -gt 0 ]; then
    case "${args[0]}" in
      --shell-server)
        check_node || exit 1
        run_node_script "setup-client.mjs"
        exit $?
        ;;
      --provision-vm)
        check_node || exit 1
        run_node_script "provision-vm.mjs" "${args[@]:1}"
        exit $?
        ;;
      --status)
        check_status_plain
        exit 0
        ;;
      --help|-h)
        show_help
        exit 0
        ;;
      *)
        fail "Unknown option: ${args[0]}"
        show_help
        exit 1
        ;;
    esac
  fi

  # Interactive menu mode
  check_node || {
    echo ""
    read -r -p "  Press Enter to exit..."
    exit 1
  }

  while true; do
    show_menu

    case "$CHOICE" in
      1) setup_shell_server ;;
      2) provision_vm ;;
      3) check_status ;;
      4) install_deps ;;
      5) provision_vm_tailscale ;;
      0)
        ok "Goodbye!"
        exit 0
        ;;
      *)
        warn "Invalid option. Please enter 0-5."
        sleep 1.5
        ;;
    esac
  done
}

# Plain status check (for --status flag, returns 0/1)
check_status_plain() {
  local os
  os="$(uname -s)"
  case "$os" in
    Darwin)
      if sudo launchctl list com.retrai.shell-server &>/dev/null 2>&1; then
        ok 'launchd service "com.retrai.shell-server" is loaded'
        return 0
      fi
      ;;
    Linux)
      if systemctl is-active retrai-shell-server &>/dev/null 2>&1; then
        ok 'systemd service "retrai-shell-server" is active'
        return 0
      fi
      ;;
  esac
  warn "Shell server service is NOT installed"
  return 1
}

main "$@"
