<#
.SYNOPSIS
    Sets up Tailscale on Windows for the Retrai Kali VM VPN tunnel.
.DESCRIPTION
    This script automates the Windows-side Tailscale configuration so the
    Oracle Cloud Kali VM can reach devices on your local LAN through a
    Tailscale VPN tunnel.

    What it does:
      1. Checks if Tailscale is installed (installs via winget if missing)
      2. Signs into Tailscale (opens browser for authentication)
      3. Enables subnet route advertising
      4. Opens the Tailscale Admin Console for route approval
      5. Verifies the VM is reachable over the tunnel

    Run this on the Windows machine that's on the same LAN as the
    devices you want the Kali VM to access.

.PARAMETER SkipInstall
    Skip Tailscale installation check (use if already installed).
.PARAMETER LanSubnet
    Your LAN subnet in CIDR notation (e.g., "192.168.1.0/24").
    If not provided, auto-detected from network adapters.
.PARAMETER AdminConsole
    Only open the Tailscale Admin Console for route approval, skip setup.
.PARAMETER AuthKey
    Tailscale pre-auth key for non-interactive setup.
    Generate one at: https://login.tailscale.com/admin/settings/keys

.EXAMPLE
    # Interactive setup with auto-detected LAN subnet
    .\tailscale-windows.ps1

.EXAMPLE
    # Specify LAN subnet manually
    .\tailscale-windows.ps1 -LanSubnet "10.0.0.0/24"

.EXAMPLE
    # Non-interactive with auth key
    .\tailscale-windows.ps1 -AuthKey "tskey-auth-xxxxx" -LanSubnet "192.168.1.0/24"

.EXAMPLE
    # Already installed, just configure routes
    .\tailscale-windows.ps1 -SkipInstall
#>

param(
    [switch]$SkipInstall,
    [string]$LanSubnet,
    [switch]$AdminConsole,
    [string]$AuthKey
)

# ─── Requires Admin ───

$isAdmin = ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

if (-not $isAdmin) {
    Write-Host "`n  ⚠  This script requires Administrator privileges." -ForegroundColor Yellow
    Write-Host "  Restart as Administrator: Right-click → Run as Administrator`n" -ForegroundColor Yellow

    # Relaunch as admin
    $scriptPath = $MyInvocation.MyCommand.Path
    if ($scriptPath) {
        $argList = @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", $scriptPath)
        if ($SkipInstall) { $argList += '-SkipInstall' }
        if ($LanSubnet) { $argList += '-LanSubnet'; $argList += $LanSubnet }
        if ($AdminConsole) { $argList += '-AdminConsole' }
        if ($AuthKey) { $argList += '-AuthKey'; $argList += $AuthKey }

        $proc = Start-Process -FilePath "powershell.exe" -ArgumentList $argList -Verb RunAs -PassThru
        exit $proc.ExitCode
    }

    pause
    exit 1
}

# ─── Console Setup ───

$host.UI.RawUI.WindowTitle = "Retrai — Tailscale Windows Setup"

function Write-Step($msg) { Write-Host "`n ◆ $msg" -ForegroundColor Cyan }
function Write-OK($msg) { Write-Host "   ✔ $msg" -ForegroundColor Green }
function Write-Warn($msg) { Write-Host "   ⚠ $msg" -ForegroundColor Yellow }
function Write-Info($msg) { Write-Host "   ℹ $msg" -ForegroundColor Blue }
function Write-Header($msg) { Write-Host "`n ═══ $msg ═══`n" -ForegroundColor Cyan }

# ─── Banner ───

Clear-Host
Write-Host "╔══════════════════════════════════════════════════╗" -ForegroundColor Blue
Write-Host "║     Retrai — Tailscale Windows VPN Setup        ║" -ForegroundColor Blue
Write-Host "║     Auto-configure Kali VM LAN access           ║" -ForegroundColor Blue
Write-Host "╚══════════════════════════════════════════════════╝" -ForegroundColor Blue
Write-Host ""

# ─── Admin Console Only ───

if ($AdminConsole) {
    Write-Step "Opening Tailscale Admin Console..."
    Start-Process "https://login.tailscale.com/admin/machines"
    Write-OK "Admin Console opened in your browser."
    Write-Info "Find your Windows machine, click ⋮ → Edit route settings → Approve the subnet."
    pause
    exit 0
}

# ─── Step 1: Install Tailscale ───

if (-not $SkipInstall) {
    Write-Step "Step 1: Installing Tailscale"

    $tailscalePath = Get-Command "tailscale" -ErrorAction SilentlyContinue
    if ($tailscalePath) {
        $tsVersion = & tailscale version 2>$null
        Write-OK "Tailscale already installed ($tsVersion)"
        $tsPath = $tailscalePath.Source
    } else {
        Write-Info "Tailscale not found. Installing..."

        # Try winget first
        $wingetAvailable = Get-Command "winget" -ErrorAction SilentlyContinue
        if ($wingetAvailable) {
            Write-Info "Installing via winget..."
            $result = & winget install --id Tailscale.Tailscale --silent --accept-package-agreements 2>&1
            if ($LASTEXITCODE -eq 0) {
                Write-OK "Tailscale installed via winget."
            } else {
                Write-Warn "winget install failed. Trying direct download..."
                $wingetFailed = $true
            }
        } else {
            $wingetFailed = $true
        }

        # Fallback: direct MSI download
        if ($wingetFailed) {
            $msiUrl = "https://pkgs.tailscale.com/stable/latest.msi"
            $msiPath = "$env:TEMP\tailscale-latest.msi"

            try {
                Write-Info "Downloading Tailscale MSI..."
                $wc = New-Object System.Net.WebClient
                $wc.DownloadFile($msiUrl, $msiPath)
                Write-OK "Downloaded to $msiPath"

                Write-Info "Installing silently..."
                $proc = Start-Process -FilePath "msiexec.exe" -ArgumentList "/i `"$msiPath`" /qn /norestart TS_NOLAUNCH=`"true`"" -Wait -PassThru -NoNewWindow
                if ($proc.ExitCode -eq 0) {
                    Write-OK "Tailscale installed via MSI."
                } else {
                    Write-Warn "MSI install returned exit code $($proc.ExitCode)."
                }
            } catch {
                Write-Warn "Download failed: $($_.Exception.Message)"
                Write-Info "Download manually from: https://tailscale.com/download/windows"
                Write-Info "Then re-run with -SkipInstall"
                pause
                exit 1
            }
        }

        # Refresh PATH
        $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")
        $tailscalePath = Get-Command "tailscale" -ErrorAction SilentlyContinue
        if ($tailscalePath) {
            $tsPath = $tailscalePath.Source
        } else {
            $tsDirs = @(
                "${env:ProgramFiles}\Tailscale",
                "${env:ProgramFiles(x86)}\Tailscale",
                "$env:LOCALAPPDATA\Tailscale"
            )
            foreach ($dir in $tsDirs) {
                if (Test-Path "$dir\tailscale.exe") {
                    $env:Path += ";$dir"
                    $tsPath = "$dir\tailscale.exe"
                    break
                }
            }
        }
    }

    Write-Host ""
}

# Resolve tailscale path (needed when -SkipInstall skips the install block)
if (-not $tsPath) {
    $tsCmd = Get-Command "tailscale" -ErrorAction SilentlyContinue
    if ($tsCmd) {
        $tsPath = $tsCmd.Source
    }
    if (-not $tsPath) {
        $tsDirs = @(
            "${env:ProgramFiles}\Tailscale",
            "${env:ProgramFiles(x86)}\Tailscale",
            "$env:LOCALAPPDATA\Tailscale"
        )
        foreach ($dir in $tsDirs) {
            if (Test-Path "$dir\tailscale.exe") {
                $tsPath = "$dir\tailscale.exe"
                break
            }
        }
    }
    if (-not $tsPath) {
        Write-Warn "Tailscale not found. Run without -SkipInstall to install it."
        pause
        exit 1
    }
}

# ─── Step 2: Check Service Status ───

Write-Step "Step 2: Checking Tailscale service"

$service = Get-Service -Name "Tailscale" -ErrorAction SilentlyContinue
if (-not $service) {
    Write-Warn "Tailscale service not found. Waiting for install to register..."
    Start-Sleep -Seconds 3
    $service = Get-Service -Name "Tailscale" -ErrorAction SilentlyContinue
}

if ($service -and $service.Status -ne "Running") {
    Write-Info "Starting Tailscale service..."
    Start-Service -Name "Tailscale" -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
}

if ($service) {
    Write-OK "Tailscale service: $($service.Status)"
} else {
    Write-Warn "Could not find Tailscale service."
    Write-Info "You may need to restart your computer after installation."
    Write-Host ""
    $restart = Read-Host "  Restart now? (Y/n)"
    if ($restart -ne "n" -and $restart -ne "N") {
        Restart-Computer
    }
    pause
    exit 0
}

Write-Host ""

# ─── Step 3: Auto-Detect LAN Subnet ───

if (-not $LanSubnet) {
    Write-Step "Step 3: Detecting LAN subnet"

    $adapters = Get-NetIPConfiguration -Detailed 2>$null | Where-Object {
        $_.IPv4DefaultGateway -and
        $_.NetAdapter.Status -eq "Up" -and
        $_.NetAdapter.Name -notlike "*Tailscale*" -and
        $_.NetAdapter.Name -notlike "*vEthernet*" -and
        $_.NetAdapter.Name -notlike "*Virtual*" -and
        $_.NetAdapter.Name -notlike "*Bluetooth*" -and
        $_.NetAdapter.Name -notlike "*Loopback*"
    }

    if ($adapters) {
        $adapter = $adapters | Select-Object -First 1
        $ip = $adapter.IPv4Address.IPAddress
        $gateway = $adapter.IPv4DefaultGateway.NextHop
        $prefix = $adapter.IPv4Address.PrefixLength

        if ($ip -and $prefix) {
            # Convert prefix length to CIDR notation
            $ipBytes = [System.Net.IPAddress]::Parse($ip).GetAddressBytes()
            $maskBytes = [byte[]]::new(4)
            for ($i = 0; $i -lt $prefix; $i++) {
                $byteIdx = $i -shr 3  # same as [math]::Floor($i / 8)
                $maskBytes[$byteIdx] = $maskBytes[$byteIdx] -bor (0x80 -shr ($i -band 7))
            }
            $networkBytes = 0..3 | ForEach-Object { $ipBytes[$_] -band $maskBytes[$_] }
            $LanSubnet = "$($networkBytes[0]).$($networkBytes[1]).$($networkBytes[2]).$($networkBytes[3])/$prefix"
            Write-OK "Detected LAN: $LanSubnet (adapter: $($adapter.InterfaceAlias))"
            Write-Info "Gateway: $gateway"
        }
    }

    if (-not $LanSubnet) {
        Write-Warn "Could not auto-detect LAN subnet."
        $LanSubnet = Read-Host "  Enter your LAN subnet CIDR (e.g., 192.168.1.0/24)"
    }
}

Write-Host ""

# ─── Step 4: Authenticate Tailscale ───

Write-Step "Step 4: Authenticating Tailscale"

$currentIp = $null
try {
    $tsStatus = & $tsPath status --json 2>$null | ConvertFrom-Json -ErrorAction Stop 2>$null
    if ($tsStatus -and $tsStatus.Self) {
        $currentIp = $tsStatus.Self.TailscaleIPs[0]
    }
} catch {
    # Tailscale not connected yet — normal for first setup
}

if ($currentIp) {
    Write-OK "Already signed in (Tailscale IP: $currentIp)"
} else {
    if ($AuthKey) {
        Write-Info "Authenticating with auth key..."
        $authResult = & $tsPath up --auth-key="$AuthKey" --accept-routes 2>&1
        if ($LASTEXITCODE -eq 0) {
            Write-OK "Authenticated with auth key."
        } else {
            Write-Warn "Auth key failed: $authResult"
        }
    } else {
        Write-Info "Opening browser for Tailscale authentication..."
        Write-Info "Sign in with the same account as your Kali VM."
        Write-Host ""

        $upResult = & $tsPath up --accept-routes 2>&1
        if ($LASTEXITCODE -eq 0) {
            Write-OK "Authenticated successfully."
        } else {
            # tailscale up should have opened a browser — sometimes it doesn't on first run
            Write-Warn "tailscale up may need manual authentication."
            Write-Info "If a browser didn't open, visit: https://login.tailscale.com"
            Write-Host ""
            Read-Host "  Press Enter after signing in"
        }
    }
}

Write-Host ""

# ─── Step 5: Enable Subnet Route Advertising ───

Write-Step "Step 5: Enabling subnet route advertising"

Write-Info "Advertising routes: $LanSubnet"
$setResult = & $tsPath set --advertise-routes="$LanSubnet" 2>&1
if ($LASTEXITCODE -eq 0) {
    Write-OK "Subnet routes advertised: $LanSubnet"
} else {
    Write-Warn "Failed to set routes: $setResult"
    Write-Info "Try manually: tailscale set --advertise-routes=$LanSubnet"
}

Write-Host ""

# ─── Step 6: Open Admin Console for Route Approval ───

Write-Step "Step 6: Route approval required"

Write-Info "Subnet routes must be approved in the Tailscale Admin Console."
Write-Host ""
Write-Host "  Steps:"
Write-Host "    1. Click the link below to open the Admin Console"
Write-Host "    2. Find your Windows machine in the list"
Write-Host "    3. Click ⋮ → Edit route settings → Approve the subnet"
Write-Host ""

Read-Host "  Press Enter to open the Admin Console"
Start-Process "https://login.tailscale.com/admin/machines"

Write-Host ""
Write-Info "After approving the routes, the Kali VM will be able to reach"
Write-Info "devices on your LAN (router, NAS, printers, etc.) through Tailscale."
Write-Host ""

Read-Host "  Press Enter after approving the routes"

# ─── Step 7: Verify ───

Write-Step "Step 7: Verifying setup"

# Show current Tailscale status
$finalStatus = & $tsPath status 2>&1
Write-Host ""
Write-Info "Tailscale Status:"
$finalStatus -split "`n" | ForEach-Object { Write-Host "    $_" -ForegroundColor Gray }
Write-Host ""

$vmIp = $null
try {
    $statusJson = & $tsPath status --json 2>$null | ConvertFrom-Json -ErrorAction Stop 2>$null
    if ($statusJson -and $statusJson.Peer) {
        $kaliPeer = $statusJson.Peer.PSObject.Properties | Where-Object {
            $_.Value.HostName -like "*kali*" -or
            $_.Value.DNSName -like "*kali*" -or
            $_.Value.Tags -contains "tag:kali"
        } | Select-Object -First 1
        if ($kaliPeer) {
            $vmIp = $kaliPeer.Value.TailscaleIPs[0]
        }
    }
} catch {
    # JSON parsing failed — skip VM discovery
}

if ($vmIp) {
    Write-OK "Kali VM found at Tailscale IP: $vmIp"
    Write-Info "Testing ping..."
    $pingResult = Test-Connection -ComputerName $vmIp -Count 2 -Quiet
    if ($pingResult) {
        Write-OK "Kali VM is reachable via Tailscale!"
    } else {
        Write-Warn "Kali VM not responding to ping (may need firewall config on VM)"
    }
} else {
    Write-Info "Kali VM not discovered yet."
    Write-Info "Make sure the Kali VM has Tailscale installed and connected."
    Write-Info "Then check: tailscale status"
}

Write-Host ""

# ─── Summary ───

Write-Header "Setup Complete"

Write-Host "  LAN Subnet Advertised: $LanSubnet"
Write-Host "  Routes:                Pending approval in Admin Console"
Write-Host ""

# Get current IP
$myIp = & $tsPath ip -4 2>$null
if ($myIp) {
    Write-Host "  Your Tailscale IP:     $myIp"
}
Write-Host ""

Write-Host "  ─── Next Steps for Kali VM ───"
Write-Host ""
Write-Host "  Run this on the Kali VM to verify LAN access:"
Write-Host ""
Write-Host "    ping $($myIp ? "YOUR_TAILSCALE_IP" : "<YOUR_TAILSCALE_IP>")    # Test tunnel to Windows"
Write-Host "    ping 192.168.1.1         # Test LAN access (your router)"
Write-Host "    nmap -sn $LanSubnet     # Scan your local network"
Write-Host ""

Write-OK "Tailscale Windows setup complete!"
Write-Info "Routes must be approved in the Admin Console before they take effect."
Write-Info "If you closed it, reopen: tailscale.com/admin/machines"
Write-Host ""

pause
