@echo off
:: ============================================================================
:: setup.bat — Retrai One-Click Installer (Windows)
:: ============================================================================
:: Double-click this file or run it from the command prompt to:
::   1. Install/configure the Retrai shell server as a system service
::   2. Provision an Oracle Cloud Kali VM with VPN tunnel
::
:: This script checks for Node.js and then launches the appropriate setup script.
:: ============================================================================

setlocal enabledelayedexpansion
cd /d "%~dp0"

:: ─── Configure console ───

title Retrai Setup
color 0F

:: ─── ANSI escape sequences (Windows 10+ / Terminal) ───

for /F %%a in ('echo prompt $E ^| cmd') do set "ESC=%%a"
set "BOLD=%ESC%[1m"
set "DIM=%ESC%[2m"
set "GREEN=%ESC%[32m"
set "YELLOW=%ESC%[33m"
set "RED=%ESC%[31m"
set "CYAN=%ESC%[36m"
set "BLUE=%ESC%[34m"
set "RESET=%ESC%[0m"

:: ─── Header ───

cls
echo.
echo %BOLD%%BLUE%  ╔════════════════════════════════════════════╗%RESET%
echo %BOLD%%BLUE%  ║    Retrai Setup — One-Click Installer     ║%RESET%
echo %BOLD%%BLUE%  ║         Windows Edition                   ║%RESET%
echo %BOLD%%BLUE%  ╚════════════════════════════════════════════╝%RESET%
echo.

:: ─── Check Node.js ───

:check_node
echo %BOLD%◆ Checking Node.js...%RESET%
where node >nul 2>&1
if %ERRORLEVEL% neq 0 (
    echo %RED%✖ Node.js is not installed or not on PATH.%RESET%
    echo.
    echo   Install it from: https://nodejs.org/
    echo.
    echo   After installing, restart this script.
    echo.
    goto exit_pause
)

for /f "tokens=1 delims=v." %%a in ('node --version 2^>nul') do set NODE_MAJOR=%%a
if "%NODE_MAJOR%"=="" set NODE_MAJOR=0
if %NODE_MAJOR% LSS 18 (
    echo %YELLOW%⚠ Node.js detected but version is too old.%RESET%
    echo   Installed: %NODE_MAJOR%%
    echo   Required:  18+
    echo   Download:  https://nodejs.org/
    echo.
    goto exit_pause
)

echo %GREEN%✔ Node.js found%RESET%
echo.

:: ─── Menu ───

:menu
echo %BOLD%%CYAN%  ═══ Retrai Setup Menu ═══%RESET%
echo.
echo   %BOLD%1%RESET%  Setup Shell Server as Admin Service
echo       Installs the shell server as a startup service with
echo       elevated privileges (Windows Scheduled Task).
echo       %DIM%Requires: Administrator privileges%RESET%
echo.
echo   %BOLD%2%RESET%  Provision Kali VM on Oracle Cloud Free Tier
echo       Creates a free-tier VM, installs Kali security tools,
echo       and sets up a VPN tunnel to your local network.
echo       %DIM%Requires: OCI CLI configured%RESET%
echo.
echo   %BOLD%3%RESET%  Check Service Status
echo       Shows whether the shell server service is installed
echo       and currently running.
echo.
echo   %BOLD%4%RESET%  Install Shell Server Dependencies Only
echo       Just runs npm install in the shell-server directory.
echo.
echo   %BOLD%5%RESET%  Provision Kali VM (Tailscale VPN)
echo       Same as option 2 but uses Tailscale for easier setup.
echo       %DIM%Requires: OCI CLI + Tailscale account%RESET%
echo.
echo   %BOLD%6%RESET%  Configure Tailscale VPN on Windows
echo       Auto-installs Tailscale, signs in, and advertises your
echo       LAN subnet so the Kali VM can reach local devices.
echo       %DIM%Requires: Tailscale account (free)%RESET%
echo.
echo   %BOLD%0%RESET%  Exit
echo.

set /p CHOICE="  %CYAN%?%RESET% Select option (0-6): "
echo.

if "%CHOICE%"=="1" goto setup_shell_server
if "%CHOICE%"=="2" goto provision_vm
if "%CHOICE%"=="3" goto check_status
if "%CHOICE%"=="4" goto install_deps
if "%CHOICE%"=="5" goto provision_vm_tailscale
if "%CHOICE%"=="6" goto tailscale_windows
if "%CHOICE%"=="0" goto exit_clean
if "%CHOICE%"=="" goto menu

echo %YELLOW%⚠ Invalid option. Please enter 0-6.%RESET%
echo.
goto menu

:: ─── Option 1: Setup Shell Server as Admin Service ───

:setup_shell_server
echo %BOLD%%CYAN%◆ Shell Server Setup%RESET%
echo.
echo   This will install the Retrai shell server as a Windows
echo   Scheduled Task that runs with highest privileges.
echo.
echo   The server listens on: ws://127.0.0.1:9234
echo.
echo   %YELLOW%⚠ This requires Administrator privileges.%RESET%
echo.

if /i not "%ADMIN%"=="1" (
    net session >nul 2>&1
    if %ERRORLEVEL% neq 0 (
        echo %YELLOW%⚠ Not running as Administrator.%RESET%
        echo   Restart this script "Run as administrator" for best results.
        echo.
        set /p CONTINUE="  Continue anyway? (Y/n): "
        if /i "!CONTINUE!"=="n" goto menu
        if /i "!CONTINUE!"=="no" goto menu
    ) else (
        set ADMIN=1
    )
)

echo   Running setup-client.mjs...
echo.
cd /d "%~dp0shell-server"
if not exist "package.json" (
    echo %RED%✖ shell-server/package.json not found.%RESET%
    echo   Make sure this script is in the project root.
    pause
    cd /d "%~dp0"
    goto menu
)
node setup-client.mjs
if %ERRORLEVEL% neq 0 (
    echo.
    echo %RED%✖ Setup encountered an error.%RESET%
)
echo.
cd /d "%~dp0"
pause
goto menu

:: ─── Option 2: Provision Kali VM ───

:provision_vm
echo %BOLD%%CYAN%◆ Kali VM Provisioning%RESET%
echo.
echo   This will:
echo     1. Launch a VM.Standard.E2.1.Micro on Oracle Cloud
echo     2. Install Kali security tools (nmap, sqlmap, metasploit...)
echo     3. Set up a WireGuard VPN tunnel to your local network
echo.
echo   %YELLOW%⚠ Requires: OCI CLI installed and configured%RESET%
echo     https://docs.oracle.com/en-us/iaas/Content/API/SDKDocs/cliinstall.htm
echo.
set /p CONTINUE="  Continue? (Y/n): "
if /i "!CONTINUE!"=="n" goto menu
if /i "!CONTINUE!"=="no" goto menu

cd /d "%~dp0shell-server"
if not exist "provision-vm.mjs" (
    echo %RED%✖ shell-server/provision-vm.mjs not found.%RESET%
    pause
    cd /d "%~dp0"
    goto menu
)
node provision-vm.mjs
if %ERRORLEVEL% neq 0 (
    echo.
    echo %RED%✖ Provisioning encountered an error.%RESET%
)
echo.
cd /d "%~dp0"
pause
goto menu

:: ─── Option 3: Check Service Status ───

:check_status
echo %BOLD%%CYAN%◆ Service Status%RESET%
echo.

:: Check if the scheduled task exists
schtasks /Query /TN "RetraiShellServer" /V /FO CSV 2>nul | findstr "RetraiShellServer" >nul
if %ERRORLEVEL% equ 0 (
    echo %GREEN%✔ Scheduled task "RetraiShellServer" is installed.%RESET%
) else (
    echo %YELLOW%⚠ Scheduled task "RetraiShellServer" is NOT installed.%RESET%
    echo   Use option 1 to install it.
)
echo.

:: Check if the service is running on port 9234
netstat -an 2>nul | findstr ":9234" | findstr "LISTENING" >nul
if %ERRORLEVEL% equ 0 (
    echo %GREEN%✔ Shell server is RUNNING on port 9234.%RESET%
) else (
    echo %YELLOW%⚠ Shell server is NOT currently running.%RESET%
    echo   Start it: schtasks /Run /TN "RetraiShellServer"
    echo   Or manually: cd shell-server ^&^& node index.mjs
)
echo.

:: Check Node.js again
where node >nul 2>&1
if %ERRORLEVEL% equ 0 (
    for /f "tokens=1,2,3 delims=v." %%a in ('node --version') do echo %GREEN%✔ Node.js: v%%a.%%b.%%c%RESET%
)
echo.
pause
goto menu

:: ─── Option 4: Install Dependencies Only ───

:install_deps
echo %BOLD%%CYAN%◆ Installing Shell Server Dependencies%RESET%
echo.
cd /d "%~dp0shell-server"
if not exist "package.json" (
    echo %RED%✖ shell-server/package.json not found.%RESET%
    pause
    cd /d "%~dp0"
    goto menu
)
echo   Running: npm install --no-audit --no-fund
echo.
call npm install --no-audit --no-fund
if %ERRORLEVEL% equ 0 (
    echo.
    echo %GREEN%✔ Dependencies installed successfully.%RESET%
) else (
    echo.
    echo %RED%✖ npm install failed.%RESET%
)
echo.
cd /d "%~dp0"
pause
goto menu

:: ─── Option 5: Provision Kali VM (Tailscale VPN) ───

:provision_vm_tailscale
echo %BOLD%%CYAN%◆ Kali VM Provisioning (Tailscale VPN)%RESET%
echo.
echo   This will:
echo     1. Launch a VM.Standard.E2.1.Micro on Oracle Cloud
echo     2. Install Kali security tools
echo     3. Set up a Tailscale VPN tunnel (easier than WireGuard)
echo.
echo   %YELLOW%⚠ Requires: OCI CLI + Tailscale account%RESET%
echo.
set /p CONTINUE="  Continue? (Y/n): "
if /i "!CONTINUE!"=="n" goto menu
if /i "!CONTINUE!"=="no" goto menu

cd /d "%~dp0shell-server"
if not exist "provision-vm.mjs" (
    echo %RED%✖ shell-server/provision-vm.mjs not found.%RESET%
    pause
    cd /d "%~dp0"
    goto menu
)
node provision-vm.mjs --vpn tailscale
if %ERRORLEVEL% neq 0 (
    echo.
    echo %RED%✖ Provisioning encountered an error.%RESET%
)
echo.
cd /d "%~dp0"
pause
goto menu

:: ─── Option 6: Configure Tailscale VPN on Windows ───

:tailscale_windows
echo %BOLD%%CYAN%◆ Tailscale Windows VPN Setup%RESET%
echo.
echo   This will install and configure Tailscale on Windows so the
echo   Kali VM can reach devices on your local LAN.
echo.
echo   %YELLOW%⚠ Requires: Tailscale account (free)%RESET%
echo     https://tailscale.com
echo.
echo   Auto-detects your LAN subnet and opens the admin console
echo   for route approval after sign-in.
echo.
set /p CONTINUE="  Continue? (Y/n): "
if /i "!CONTINUE!"=="n" goto menu
if /i "!CONTINUE!"=="no" goto menu

if not exist "%~dp0scripts\tailscale-windows.ps1" (
    echo %RED%✖ scripts\tailscale-windows.ps1 not found.%RESET%
    echo   Make sure this script is in the project root.
    pause
    goto menu
)

echo.
echo   Launching Tailscale setup script as Administrator...
echo.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\tailscale-windows.ps1"

if %ERRORLEVEL% equ 0 (
    echo.
    echo %GREEN%✔ Tailscale setup completed.%RESET%
) else (
    echo.
    echo %RED%✖ Tailscale setup encountered an error.%RESET%
    echo   Try running scripts\tailscale-windows.ps1 manually as Administrator.
)
echo.
pause
goto menu

:: ─── Exit ───

:exit_clean
echo %GREEN%✔ Goodbye!%RESET%
timeout /t 2 /nobreak >nul
exit /b 0

:exit_pause
echo.
pause
exit /b 1
