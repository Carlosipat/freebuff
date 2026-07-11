#!/data/data/com.termux/files/usr/bin/bash
# =============================================================================
# shell-server/termux-setup.sh — Retrai Shell Server for Android (Termux)
# =============================================================================
#
# One-time setup script for running the Retrai shell server on Android via
# Termux. This turns your Android phone into a command execution backend
# that the Retrai web app can connect to for hacking mode.
#
# What it does:
#   1. Updates Termux packages and grants storage access
#   2. Installs Node.js, npm, and build tools
#   3. Installs the Retrai shell server and its npm dependencies
#   4. Installs security tools (nmap, python, git, curl, etc.)
#   5. Creates a 'retrai' command for easy start/stop/status
#   6. Sets up persistent background execution (termux-wake-lock)
#   7. Creates a startup hook so the server starts when Termux opens
#
# Usage in Termux:
#   curl -fsSL https://raw.githubusercontent.com/.../termux-setup.sh | bash
#   # OR copy this file to your phone and run:
#   bash termux-setup.sh
#
# After setup:
#   retrai start     # Start the shell server
#   retrai stop      # Stop the shell server
#   retrai status    # Check if it's running
#   retrai log       # View the server log
#   retrai tunnel    # Start a cloud tunnel (optional)
#
# Requirements:
#   - Termux installed from F-Droid (NOT Google Play — it's outdated)
#   - At least 200MB free storage
#   - Internet connection for package downloads
#
# The shell server listens on ws://127.0.0.1:9234 and the Retrai web app
# running in Chrome on the same phone will connect automatically.
#
# Security:
#   - Listens ONLY on localhost (127.0.0.1) — not accessible from other devices
#   - All commands run as the Termux user (no root needed)
#   - For root access, install 'tsu' on a rooted device
# =============================================================================

set -e

# ─── Configuration ───────────────────────────────────────────────────────────

RETRAI_HOME="$HOME/.retrai"
SHELL_SERVER_DIR="$RETRAI_HOME/shell-server"
PORT=9234
SCRIPT_NAME="$(basename "$0")"
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
CYAN='\033[0;36m'
BOLD='\033[1m'
DIM='\033[2m'
NC='\033[0m'

# ─── Helper Functions ────────────────────────────────────────────────────────

ok()   { echo -e "  ${GREEN}✓${NC} $1"; }
info() { echo -e "  ${BLUE}ℹ${NC} $1"; }
warn() { echo -e "  ${YELLOW}⚠${NC} $1"; }
err()  { echo -e "  ${RED}✗${NC} $1"; }
header() { echo -e "\n${BOLD}${CYAN}═══ $1 ═══${NC}\n"; }

confirm() {
  local prompt="$1"
  local default="${2:-Y}"
  local hint
  if [ "$default" = "Y" ]; then hint="[Y/n]"; else hint="[y/N]"; fi
  echo -en "  ${BOLD}?${NC} $prompt $hint "
  read -r answer
  if [ -z "$answer" ]; then return 0; fi
  case "$answer" in
    [Yy]*) return 0 ;;
    *) return 1 ;;
  esac
}

print_banner() {
  echo ""
  echo -e "  ${BOLD}${CYAN}╔═══════════════════════════════════════════╗${NC}"
  echo -e "  ${BOLD}${CYAN}║     Retrai Shell Server — Termux Setup    ║${NC}"
  echo -e "  ${BOLD}${CYAN}╚═══════════════════════════════════════════╝${NC}"
  echo ""
  info "Android + Termux setup"
  info "Shell server will run on ws://127.0.0.1:$PORT"
  echo ""
}

# ─── Step 1: Check Termux Environment ───────────────────────────────────────

check_termux() {
  header "Checking Environment"

  # Verify we're running in Termux
  if [ ! -d "/data/data/com.termux" ] && [ ! -f "$PREFIX/etc/termux" ]; then
    # Check for common Termux paths
    if [ ! -d "$PREFIX" ] || [ "$(uname -o 2>/dev/null)" != "Android" ]; then
      warn "This script is designed to run in Termux on Android."
      info "Install Termux from F-Droid: https://f-droid.org/packages/com.termux/"
      info "Then run: bash $SCRIPT_NAME"
      echo ""
      if ! confirm "Continue anyway? (may not work correctly)"; then
        exit 1
      fi
    fi
  fi

  ok "Running in Termux environment"

  # Check for required directories
  if [ ! -d "$PREFIX" ]; then
    err "PREFIX not set. Are you running in Termux?"
    exit 1
  fi

  # Check storage permission (optional but recommended)
  if [ -d "$HOME/storage" ]; then
    ok "Storage access granted"
  else
    warn "Storage not yet accessible"
    info "Run 'termux-setup-storage' later to access shared storage"
  fi
}

# ─── Step 2: Update Packages ────────────────────────────────────────────────

update_packages() {
  header "Updating Termux Packages"

  info "Running: pkg update && pkg upgrade..."
  echo ""

  # Update package lists (non-interactive)
  pkg update -y 2>&1 | sed 's/^/  /'
  pkg upgrade -y 2>&1 | sed 's/^/  /'

  ok "Package lists updated and upgraded"
}

# ─── Step 3: Install Core Dependencies ──────────────────────────────────────

install_dependencies() {
  header "Installing Core Dependencies"

  local packages=(
    nodejs-lts
    npm
    git
    python
    nmap
    curl
    wget
    openssl
    termux-services
    termux-tools
    tsu
  )

  info "Installing: ${packages[*]}"
  echo ""

  # Temporarily disable set -e so pkg failures don't abort the whole script
  set +e
  pkg install -y "${packages[@]}" 2>&1 | sed 's/^/  /'
  local PKG_EXIT=$?
  set -e

  if [ "$PKG_EXIT" -ne 0 ]; then
    warn "Some packages failed to install. Continuing with what succeeded..."
  fi

  # Verify installations
  echo ""
  ok "Node.js:  $(node --version 2>/dev/null || echo 'missing')"
  ok "npm:      $(npm --version 2>/dev/null || echo 'missing')"
  ok "Git:      $(git --version 2>/dev/null | head -c 20 || echo 'missing')"
  ok "Python:   $(python --version 2>/dev/null || python3 --version 2>/dev/null || echo 'missing')"
  ok "Nmap:     $(nmap --version 2>/dev/null | head -1 || echo 'missing')"
  ok "OpenSSL:  $(openssl version 2>/dev/null || echo 'missing')"
}

# ─── Step 4: Install Security Tools ─────────────────────────────────────────

install_security_tools() {
  header "Installing Security Tools"

  local pkg_tools=(
    hydra
    sqlmap
  )

  info "Installing available security tools via pkg..."
  echo ""

  # Install what's available
  for tool in "${pkg_tools[@]}"; do
    if pkg install -y "$tool" 2>/dev/null; then
      ok "$tool installed"
    else
      warn "$tool not available in Termux repos (install manually)"
    fi
  done

  # Install Python tools via pip
  info "Installing Python security tools..."
  pip install nmap2 2>/dev/null || true

  echo ""
  ok "Security tools installed"
  info "More tools available via: pkg install <tool>"
  info "  Python:  pip install <package>"
  info "  Git:     git clone <repo> && cd <dir> && python setup.py install"
}

# ─── Step 5: Setup Shell Server ─────────────────────────────────────────────

setup_shell_server() {
  header "Setting Up Retrai Shell Server"

  # Create the retrai directory structure
  mkdir -p "$RETRAI_HOME"
  mkdir -p "$SHELL_SERVER_DIR"
  mkdir -p "$RETRAI_HOME/logs"

  # Determine the source of shell-server files
  local SOURCE_DIR
  if [ -d "$(dirname "$0")/shell-server" ]; then
    # Running from within the retrai project
    SOURCE_DIR="$(dirname "$0")/shell-server"
  elif [ -d "$(dirname "$0")" ] && [ -f "$(dirname "$0")/index.mjs" ]; then
    # Running from shell-server directory itself
    SOURCE_DIR="$(dirname "$0")"
  else
    # Download from the retrai project (fallback)
    warn "Shell server files not found locally."
    info "You need the shell server files (index.mjs + package.json)."
    info "Copy them from the project's shell-server/ directory, or run this"
    info "script from within the retrai project directory."
    echo ""
    if confirm "Create default shell server files from scratch?"; then
      info "Creating default files..."
    else
      warn "Please provide the shell-server directory manually."
      info "Expected files: index.mjs and package.json"
      info "From the retrai project: shell-server/index.mjs"
      return 1
    fi
  fi

  if [ -n "$SOURCE_DIR" ]; then
    # Copy files from source
    cp "$SOURCE_DIR/index.mjs" "$SHELL_SERVER_DIR/index.mjs" 2>/dev/null || true
    cp "$SOURCE_DIR/package.json" "$SHELL_SERVER_DIR/package.json" 2>/dev/null || true
    ok "Shell server files copied to $SHELL_SERVER_DIR"
  fi

  # Verify files exist
  if [ ! -f "$SHELL_SERVER_DIR/index.mjs" ]; then
    err "Shell server index.mjs is missing!"
    warn "Create it manually or download from the Retrai project."
    info "  mkdir -p $SHELL_SERVER_DIR"
    info "  cd $SHELL_SERVER_DIR"
    info "  # Copy index.mjs and package.json here"
    return 1
  fi

  if [ ! -f "$SHELL_SERVER_DIR/package.json" ]; then
    warn "package.json missing — creating default"
    cat > "$SHELL_SERVER_DIR/package.json" << 'JSONEOF'
{
  "name": "retrai-shell-server",
  "version": "2.0.0",
  "private": true,
  "type": "module",
  "dependencies": {
    "ws": "^8.16.0"
  }
}
JSONEOF
    ok "Default package.json created"
  fi

  # Install npm dependencies
  info "Installing npm dependencies..."
  cd "$SHELL_SERVER_DIR"
  npm install --no-audit --no-fund 2>&1 | sed 's/^/  /'

  if [ -d "node_modules" ] && [ -d "node_modules/ws" ]; then
    ok "npm dependencies installed"
  else
    err "npm install failed"
    return 1
  fi

  # Make index.mjs executable
  chmod +x "$SHELL_SERVER_DIR/index.mjs" 2>/dev/null || true
}

# ─── Step 6: Create the 'retrai' Command ────────────────────────────────────

create_retrai_command() {
  header "Creating 'retrai' Command"

  local BIN_DIR="$PREFIX/bin"

  cat > "$BIN_DIR/retrai" << 'SHELLSCRIPT'
#!/data/data/com.termux/files/usr/bin/bash
# retrai — Control the Retrai Shell Server on Android (Termux)
#
# Usage:
#   retrai start       Start the shell server in background
#   retrai stop        Stop the shell server
#   retrai restart     Restart the shell server
#   retrai status      Check if the server is running
#   retrai log         Tail the server log
#   retrai tunnel      Start a cloud tunnel (via borng/ltm)
#   retrai install     Re-install/update the server
#   retrai tools       Install/update security tools
#

RETRAI_HOME="$HOME/.retrai"
SHELL_SERVER_DIR="$RETRAI_HOME/shell-server"
PID_FILE="$RETRAI_HOME/server.pid"
LOG_FILE="$RETRAI_HOME/logs/server.log"
PORT=9234

ensure_dir() {
  mkdir -p "$RETRAI_HOME/logs"
}

is_running() {
  if [ -f "$PID_FILE" ]; then
    local pid
    pid=$(cat "$PID_FILE" 2>/dev/null)
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
      return 0
    fi
  fi
  # Also check if port is in use
  if command -v ss &>/dev/null; then
    ss -tlnp 2>/dev/null | grep -q ":$PORT " && return 0
  fi
  if command -v netstat &>/dev/null; then
    netstat -tlnp 2>/dev/null | grep -q ":$PORT " && return 0
  fi
  return 1
}

cmd_start() {
  ensure_dir
  if is_running; then
    echo "  ✓ Shell server is already running on ws://127.0.0.1:$PORT"
    return 0
  fi

  # Acquire wake lock to keep Termux alive in background
  if command -v termux-wake-lock &>/dev/null; then
    termux-wake-lock 2>/dev/null || true
  fi

  echo "  Starting Retrai Shell Server on ws://127.0.0.1:$PORT..."
  cd "$SHELL_SERVER_DIR"

  # Start server in background, redirecting output to log
  nohup node index.mjs >> "$LOG_FILE" 2>&1 &
  local pid=$!
  echo "$pid" > "$PID_FILE"

  # Give it a moment to start
  sleep 1

  if kill -0 "$pid" 2>/dev/null; then
    echo "  ✓ Server started (PID: $pid)"
    echo "  📡 ws://127.0.0.1:$PORT"
    echo "  📝 Log: $LOG_FILE"
  else
    echo "  ✗ Server failed to start. Check log:"
    tail -5 "$LOG_FILE" 2>/dev/null | sed 's/^/    /'
    rm -f "$PID_FILE"
    return 1
  fi
}

cmd_stop() {
  ensure_dir
  if [ -f "$PID_FILE" ]; then
    local pid
    pid=$(cat "$PID_FILE" 2>/dev/null)
    if [ -n "$pid" ]; then
      kill "$pid" 2>/dev/null || true
      # Force kill after 3 seconds
      sleep 1
      kill -0 "$pid" 2>/dev/null && kill -9 "$pid" 2>/dev/null || true
    fi
    rm -f "$PID_FILE"
  fi

  # Try to kill any remaining node process on our port
  if command -v fuser &>/dev/null; then
    fuser -k "${PORT}/tcp" 2>/dev/null || true
  fi

  # Release wake lock
  if command -v termux-wake-unlock &>/dev/null; then
    termux-wake-unlock 2>/dev/null || true
  fi

  echo "  ✓ Server stopped"
}

cmd_status() {
  ensure_dir
  if is_running; then
    local pid="unknown"
    [ -f "$PID_FILE" ] && pid=$(cat "$PID_FILE" 2>/dev/null)
    echo "  ✓ Shell server is RUNNING"
    echo "  ----------------------------------------"
    echo "    PID:      $pid"
    echo "    Port:     $PORT"
    echo "    WebSocket: ws://127.0.0.1:$PORT"
    echo "    HTTP:      http://127.0.0.1:$PORT/health"

    # Check health endpoint
    if command -v curl &>/dev/null; then
      local health
      health=$(curl -s --max-time 2 "http://127.0.0.1:$PORT/health" 2>/dev/null || true)
      if [ -n "$health" ]; then
        local version
        version=$(echo "$health" | grep -o '"version":"[^"]*"' | cut -d'"' -f4)
        echo "    Version:  ${version:-unknown}"
      fi
    fi

    # Show log size
    if [ -f "$LOG_FILE" ]; then
      local size
      size=$(du -h "$LOG_FILE" 2>/dev/null | cut -f1)
      echo "    Log size: $size"
    fi
  else
    echo "  ⚠ Shell server is NOT running"
    echo ""
    echo "  Start it: retrai start"
  fi
}

cmd_log() {
  ensure_dir
  if [ -f "$LOG_FILE" ]; then
    tail -f "$LOG_FILE"
  else
    echo "  No log file found. Start the server first: retrai start"
  fi
}

cmd_tunnel() {
  if ! is_running; then
    echo "  ⚠ Shell server is not running. Start it first: retrai start"
    return 1
  fi

  echo "  Choose a tunnel method:"
  echo "    1) bore (recommended — fast Rust-based tunnel)"
  echo "    2) localhost.run (SSH-based, no install)"
  echo ""
  echo -n "  Select [1/2]: "
  read -r choice

  case "$choice" in
    1)
      if ! command -v bore &>/dev/null; then
        echo "  Installing bore tunnel..."
        if command -v cargo &>/dev/null; then
          cargo install bore-cli 2>/dev/null || true
        else
          # Download binary
          curl -fsSL https://github.com/ekzhang/bore/releases/latest/download/bore-$(uname -m)-unknown-linux-musl.tar.gz | tar xz -C "$PREFIX/bin" 2>/dev/null || {
            echo "  ✗ Failed to install bore. Trying localhost.run instead..."
            choice=2
          }
        fi
      fi
      if command -v bore &>/dev/null; then
        echo "  🚇 Starting bore tunnel to ws://127.0.0.1:$PORT..."
        echo "  Press Ctrl+C to stop the tunnel (server keeps running)"
        echo ""
        bore local "$PORT" --to bore.pub
      fi
      ;;
    2|"")
      echo "  🚇 Starting SSH tunnel via localhost.run..."
      echo "  Press Ctrl+C to stop the tunnel (server keeps running)"
      echo ""
      ssh -R 80:localhost:"$PORT" nokey@localhost.run
      ;;
  esac
}

cmd_tools() {
  echo "  Installing/updating security tools..."
  pkg install -y nmap hydra sqlmap 2>/dev/null | sed 's/^/  /'
  echo ""
  echo "  ✓ Available tools:"
  echo "    nmap      — Network scanner"
  echo "    hydra     — Password brute-force"
  echo "    sqlmap    — SQL injection testing"
  echo "    python    — Python 3"
  echo "    git       — Version control"
  echo "    curl      — HTTP requests"
  echo "    wget      — File downloader"
  echo "    openssl   — Cryptography"
  echo ""
  echo "  Install more: pkg install <tool>"
  echo "  Python:       pip install <package>"
}

cmd_install() {
  echo "  Re-running setup..."
  if [ -f "$SHELL_SERVER_DIR/termux-setup.sh" ]; then
    bash "$SHELL_SERVER_DIR/termux-setup.sh"
  elif [ -f "$HOME/.retrai/shell-server/termux-setup.sh" ]; then
    bash "$HOME/.retrai/shell-server/termux-setup.sh"
  else
    echo "  ✗ Setup script not found. Re-download and run it."
  fi
}

# ─── Main ────────────────────────────────────────────────────────────────

case "${1:-status}" in
  start|run)
    cmd_start
    ;;
  stop)
    cmd_stop
    ;;
  restart)
    cmd_stop
    sleep 1
    cmd_start
    ;;
  status)
    cmd_status
    ;;
  log|logs)
    cmd_log
    ;;
  tunnel|bore|ssh)
    cmd_tunnel
    ;;
  tools)
    cmd_tools
    ;;
  install|update|setup)
    cmd_install
    ;;
  help|--help|-h)
    echo "Retrai Shell Server — Android Termux Controller"
    echo ""
    echo "Usage: retrai <command>"
    echo ""
    echo "Commands:"
    echo "  start       Start the shell server in background"
    echo "  stop        Stop the shell server"
    echo "  restart     Restart the shell server"
    echo "  status      Check if the server is running"
    echo "  log         Tail the server log"
    echo "  tunnel      Start a cloud tunnel (borng/SSH)"
    echo "  tools       Install/update security tools"
    echo "  install     Re-run the setup script"
    echo ""
    ;;
  *)
    echo "  ✗ Unknown command: $1"
    echo "  Usage: retrai {start|stop|restart|status|log|tunnel|tools|install|help}"
    exit 1
    ;;
esac
SHELLSCRIPT

  chmod +x "$BIN_DIR/retrai"
  ok "'retrai' command installed to $BIN_DIR/retrai"
  info "Type 'retrai help' for usage"
}

# ─── Step 7: Create Startup Hook ────────────────────────────────────────────

create_startup_hook() {
  header "Creating Startup Hook"

  local BASHRC="$HOME/.bashrc"
  local HOOK_MARKER="# >>> retrai auto-start >>>"

  # Check if already installed
  if grep -q "$HOOK_MARKER" "$BASHRC" 2>/dev/null; then
    ok "Startup hook already configured in .bashrc"
    return 0
  fi

  if confirm "Auto-start the shell server when Termux opens?"; then
    cat >> "$BASHRC" << 'BASHEOF'

# >>> retrai auto-start >>>
# Automatically start the Retrai shell server when Termux opens
# Disable with: sed -i '/retrai auto-start/,/retrai auto-end/d' ~/.bashrc
if [ -f "$PREFIX/bin/retrai" ] && [ -z "$RETRAI_SUPPRESS_AUTOSTART" ]; then
  # Start in background, suppress output
  retrai start > /dev/null 2>&1
  echo "  ⚡ Retrai shell server started (ws://127.0.0.1:9234)"
  echo "     Stop: retrai stop | Suppress: RETRAI_SUPPRESS_AUTOSTART=1"
fi
# <<< retrai auto-end <<<
BASHEOF

    ok "Startup hook added to $BASHRC"
    info "The shell server will start automatically when you open Termux"
  else
    info "Skipping auto-start. Start manually: retrai start"
  fi
}

# ─── Step 8: Start Server ───────────────────────────────────────────────────

start_server() {
  header "Starting Shell Server"

  if confirm "Start the shell server now?"; then
    echo ""
    retrai start 2>&1 | sed 's/^/  /'
    echo ""

    # Verify it's running
    if retrai status 2>&1 | grep -q "RUNNING"; then
      ok "Shell server is running and ready"
      echo ""
      echo -e "  ${DIM}Open Retrai in your browser and enable hacking mode.${NC}"
      echo -e "  ${DIM}The app will connect to ws://127.0.0.1:$PORT automatically.${NC}"
    else
      warn "Server may not have started. Check: retrai log"
    fi
  else
    info "Start manually: retrai start"
  fi
}

# ─── Summary ────────────────────────────────────────────────────────────────

print_summary() {
  header "Setup Complete"

  echo -e "  ${BOLD}Retrai Shell Server — Android (Termux)${NC}"
  echo -e "  ${DIM}──────────────────────────────────────────────${NC}"
  echo ""
  echo -e "  ${BOLD}Commands:${NC}"
  echo "    retrai start     Start the server"
  echo "    retrai stop      Stop the server"
  echo "    retrai status    Check status"
  echo "    retrai log       View logs"
  echo "    retrai tunnel    Share via cloud tunnel"
  echo "    retrai tools     Install security tools"
  echo ""
  echo -e "  ${BOLD}Server:${NC}"
  echo "    WebSocket: ws://127.0.0.1:$PORT"
  echo "    Health:    http://127.0.0.1:$PORT/health"
  echo "    Log:       $RETRAI_HOME/logs/server.log"
  echo ""
  echo -e "  ${BOLD}Directories:${NC}"
  echo "    Server:    $SHELL_SERVER_DIR"
  echo "    Config:    $RETRAI_HOME"
  echo ""
  echo -e "  ${BOLD}Tips:${NC}"
  echo "    • Keep Termux running in background for persistent access"
  echo "    • Use 'termux-wake-lock' (auto-acquired) to prevent sleep"
  echo "    • Use 'retrai tunnel' to expose the server over the internet"
  echo "    • The shell server only binds to 127.0.0.1 (local)"
  echo "    • Run 'tsu' if you have a rooted device for full access"
  echo ""
  echo -e "  ${BOLD}Open Retrai in Chrome → Enable hacking mode → Done!${NC}"
  echo ""
  ok "Setup complete! Your Android is now a Retrai hacking backend."
}

# ─── Main ───────────────────────────────────────────────────────────────────

main() {
  print_banner

  # Handle fast arguments
  case "${1:-}" in
    --help|-h)
      echo "Usage: bash termux-setup.sh [--quick]"
      echo "  --quick    Skip confirmations (auto-yes)"
      echo ""
      exit 0
      ;;
    --quick|--yes|-y)
      QUICK_MODE=1
      ;;
    *)
      QUICK_MODE=0
      ;;
  esac

  # Override confirm for quick mode
  if [ "$QUICK_MODE" = "1" ]; then
    confirm() { return 0; }
  fi

  # Run all setup steps
  check_termux
  update_packages
  install_dependencies
  install_security_tools
  setup_shell_server
  create_retrai_command
  create_startup_hook
  start_server
  print_summary
}

main "$@"
