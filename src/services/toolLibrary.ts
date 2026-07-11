/**
 * toolLibrary.ts — Security Tool Library (Phase 1)
 *
 * A comprehensive database of security/hacking tools with:
 *   - Install commands per platform (Windows, Linux, macOS)
 *   - Detection methods (how to check if a tool is installed)
 *   - Fallback alternatives when a tool isn't available
 *   - Categorization by security domain
 *
 * Used by the AI assistant during hacking mode to:
 *   1. Detect which tools are already installed
 *   2. Provide install instructions for missing tools
 *   3. Suggest fallback alternatives
 *   4. Query tools by category, name, or capability
 *
 * This is a pure data/query service — no shell execution happens here.
 * The AI or calling code should use shellExec() to run detect/install commands.
 */

// Shell execution stubs — shellExecutionService was removed
const shellExec = async (_cmd: string, _opts?: Record<string, unknown>): Promise<{ exitCode: number; stdout: string; stderr: string; durationMs: number }> =>
  ({ exitCode: 1, stdout: '', stderr: 'Shell server not available', durationMs: 0 });
const isShellServerConnected = (): boolean => false;

// ─── Types ───

export type Platform = 'windows' | 'linux' | 'macos' | 'wsl';

/** Detection method for a tool */
export interface ToolDetection {
  /** Shell command to run (returns exit code 0 if installed, non-zero if not) */
  command: string;
  /** Alternative: check stdout for a specific string/regex match */
  expectedOutput?: string;
  /** Human-readable description of how detection works */
  description: string;
}

/** Install instructions per platform */
export interface ToolInstall {
  /** The install command to run */
  command: string;
  /** Package manager used (apt, brew, choco, pip, npm, etc.) */
  packageManager: string;
  /** Package name in that manager */
  packageName: string;
  /** Whether this requires admin/root privileges */
  requiresSudo: boolean;
  /** Optional notes about the installation */
  notes?: string;
}

/** A single tool in the library */
export interface ToolEntry {
  /** Unique identifier (e.g., "nmap", "hashcat") */
  id: string;
  /** Display name */
  name: string;
  /** Security category */
  category: ToolCategory;
  /** Tags for search/filtering */
  tags: string[];
  /** Brief description */
  description: string;
  /** Longer description of what the tool does */
  details?: string;
  /** Detection methods (tried in order until one works) */
  detection: ToolDetection[];
  /** Install instructions per platform (windows key uses lowercase) */
  install: Partial<Record<Platform, ToolInstall[]>>;
  /** Fallback tools (alternative tools if this one isn't available) */
  fallbacks: string[];
  /** Official website or docs URL */
  url?: string;
}

/** Security tool categories */
export type ToolCategory =
  | 'network_scanner'
  | 'web_tester'
  | 'password_cracker'
  | 'wireless'
  | 'exploitation'
  | 'osint'
  | 'packet_analysis'
  | 'utility'
  | 'recon'
  | 'dns'
  | 'fuzzer'
  | 'vulnerability_scanner';

export const CATEGORY_LABELS: Record<ToolCategory, string> = {
  network_scanner: '📡 Network Scanner',
  web_tester: '🌐 Web Application Testing',
  password_cracker: '🔑 Password Cracking',
  wireless: '📶 Wireless Security',
  exploitation: '💥 Exploitation',
  osint: '🔍 OSINT & Reconnaissance',
  packet_analysis: '📦 Packet Analysis',
  utility: '🔧 Utility',
  recon: '🔎 Reconnaissance',
  dns: '🌍 DNS Tools',
  fuzzer: '🎯 Fuzzer',
  vulnerability_scanner: '⚠️ Vulnerability Scanner',
};

// ─── Tool Library Database ───

const TOOLS: ToolEntry[] = [
  // ──────────────────────────────────────
  // Network Scanning
  // ──────────────────────────────────────
  {
    id: 'nmap',
    name: 'Nmap',
    category: 'network_scanner',
    tags: ['scanning', 'ports', 'network', 'service-detection', 'nse'],
    description: 'Network discovery, port scanning, service/OS detection with NSE scripts',
    details:
      'Nmap ("Network Mapper") is the industry-standard tool for network discovery and security auditing. ' +
      'It uses raw IP packets to determine what hosts are available on the network, what services (ports) they offer, ' +
      'what operating systems they are running, what packet filters/firewalls are in use, and dozens of other characteristics. ' +
      'NSE (Nmap Scripting Engine) extends capabilities with hundreds of vulnerability detection, exploitation, and discovery scripts.',
    detection: [
      { command: 'nmap --version 2>/dev/null || echo "NOT_FOUND"', expectedOutput: 'Nmap version', description: 'Check nmap --version output' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y nmap', packageManager: 'apt', packageName: 'nmap', requiresSudo: true },
        { command: 'sudo pacman -S nmap', packageManager: 'pacman', packageName: 'nmap', requiresSudo: true },
        { command: 'sudo dnf install -y nmap', packageManager: 'dnf', packageName: 'nmap', requiresSudo: true },
      ],
      macos: [
        { command: 'brew install nmap', packageManager: 'brew', packageName: 'nmap', requiresSudo: false },
      ],
      windows: [
        { command: 'choco install nmap -y', packageManager: 'choco', packageName: 'nmap', requiresSudo: true, notes: 'Requires Chocolatey. Alternatively download from https://nmap.org/download.html' },
      ],
      wsl: [
        { command: 'sudo apt-get install -y nmap', packageManager: 'apt', packageName: 'nmap', requiresSudo: true },
      ],
    },
    fallbacks: ['masscan', 'netcat', 'fping'],
    url: 'https://nmap.org',
  },
  {
    id: 'masscan',
    name: 'Masscan',
    category: 'network_scanner',
    tags: ['scanning', 'ports', 'fast', 'mass'],
    description: 'Very fast port scanner that can scan the entire internet in minutes',
    details:
      'Masscan is the fastest Internet port scanner. It can scan the entire Internet in under 5 minutes, ' +
      'transmitting 10 million packets per second. It produces results similar to nmap (a list of IP:Port:Protocol entries). ' +
      'Best used for large-scale scans where nmap would be too slow.',
    detection: [
      { command: 'masscan --version 2>/dev/null || echo "NOT_FOUND"', expectedOutput: 'Masscan version', description: 'Check masscan --version output' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y masscan', packageManager: 'apt', packageName: 'masscan', requiresSudo: true },
        { command: 'git clone https://github.com/robertdavidgraham/masscan.git && cd masscan && make -j4 && sudo make install', packageManager: 'source', packageName: 'masscan', requiresSudo: true, notes: 'Compile from source' },
      ],
      macos: [
        { command: 'brew install masscan', packageManager: 'brew', packageName: 'masscan', requiresSudo: false },
      ],
      windows: [],
      wsl: [
        { command: 'sudo apt-get install -y masscan', packageManager: 'apt', packageName: 'masscan', requiresSudo: true },
      ],
    },
    fallbacks: ['nmap', 'netcat'],
    url: 'https://github.com/robertdavidgraham/masscan',
  },
  {
    id: 'netcat',
    name: 'Netcat',
    category: 'network_scanner',
    tags: ['ports', 'banner-grabbing', 'networking', 'listener'],
    description: 'TCP/IP swiss army knife for port scanning, banner grabbing, and network connections',
    details:
      'Netcat (nc) is a versatile networking utility that reads and writes data across network connections. ' +
      'Used for port scanning, banner grabbing, port listening/reverse shells, file transfers, and network debugging. ' +
      'Considered the "Swiss Army knife" of networking tools.',
    detection: [
      { command: 'nc -h 2>&1 | head -5 || echo "NOT_FOUND"', description: 'Check if nc is available' },
      { command: 'which nc 2>/dev/null || where nc 2>nul || echo "NOT_FOUND"', description: 'Check nc path' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y netcat-openbsd', packageManager: 'apt', packageName: 'netcat-openbsd', requiresSudo: true },
        { command: 'sudo apt-get install -y netcat-traditional', packageManager: 'apt', packageName: 'netcat-traditional', requiresSudo: true },
      ],
      macos: [
        { command: 'brew install netcat', packageManager: 'brew', packageName: 'netcat', requiresSudo: false },
      ],
      windows: [
        { command: 'choco install netcat -y', packageManager: 'choco', packageName: 'netcat', requiresSudo: true, notes: 'Alternatively, Windows has `netcat` in some package managers. Use `Test-NetConnection` in PowerShell as fallback.' },
      ],
      wsl: [
        { command: 'sudo apt-get install -y netcat-openbsd', packageManager: 'apt', packageName: 'netcat-openbsd', requiresSudo: true },
      ],
    },
    fallbacks: ['nmap', 'fping'],
    url: 'https://netcat.sourceforge.net/',
  },
  {
    id: 'fping',
    name: 'Fping',
    category: 'network_scanner',
    tags: ['ping', 'host-discovery', 'network', 'icmp'],
    description: 'Fast parallel ping sweep tool for host discovery across IP ranges',
    details:
      'Fping sends ICMP echo probes to network hosts in parallel, making it much faster than traditional ping for network scanning. ' +
      'It can ping entire subnets in seconds and works well with scripts for host discovery.',
    detection: [
      { command: 'fping --version 2>/dev/null || echo "NOT_FOUND"', expectedOutput: 'fping', description: 'Check fping --version output' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y fping', packageManager: 'apt', packageName: 'fping', requiresSudo: true },
      ],
      macos: [
        { command: 'brew install fping', packageManager: 'brew', packageName: 'fping', requiresSudo: false },
      ],
      windows: [],
      wsl: [
        { command: 'sudo apt-get install -y fping', packageManager: 'apt', packageName: 'fping', requiresSudo: true },
      ],
    },
    fallbacks: ['nmap', 'netcat', 'ping'],
    url: 'https://fping.org/',
  },
  {
    id: 'nmap-automate',
    name: 'Nmap Automator',
    category: 'network_scanner',
    tags: ['nmap', 'automation', 'scanning', 'wrapper', 'recon'],
    description: 'Automated Nmap wrapper script that runs comprehensive scan suites (quick, basic, full recon)',
    details:
      'Nmap Automator (nmapAutomator) is a script that automates Nmap scanning by running ' +
      'different scan profiles based on the target. It runs a quick scan, then ' +
      'a basic scan with service/OS detection, then a full port scan with NSE scripts. ' +
      'It can also run optional tools like gobuster, nikto, and whatweb for web recon. ' +
      'Ideal for initial enumeration phases during penetration tests and CTFs.',
    detection: [
      { command: 'which nmap-automate 2>/dev/null || ls /opt/nmapAutomator/nmapAutomator.sh 2>/dev/null || echo "NOT_FOUND"', description: 'Check nmap-automate path' },
      { command: 'nmap-automate --help 2>&1 | head -3 || echo "NOT_FOUND"', description: 'Check nmap-automate help output' },
    ],
    install: {
      linux: [
        { command: 'git clone https://github.com/21y4d/nmapAutomator.git /opt/nmapAutomator && ln -sf /opt/nmapAutomator/nmapAutomator.sh /usr/local/bin/nmap-automate', packageManager: 'git', packageName: 'nmapAutomator', requiresSudo: true, notes: 'Clones to /opt and creates symlink' },
      ],
      macos: [
        { command: 'git clone https://github.com/21y4d/nmapAutomator.git /opt/nmapAutomator && ln -sf /opt/nmapAutomator/nmapAutomator.sh /usr/local/bin/nmap-automate', packageManager: 'git', packageName: 'nmapAutomator', requiresSudo: true },
      ],
      windows: [],
      wsl: [
        { command: 'git clone https://github.com/21y4d/nmapAutomator.git /opt/nmapAutomator && ln -sf /opt/nmapAutomator/nmapAutomator.sh /usr/local/bin/nmap-automate', packageManager: 'git', packageName: 'nmapAutomator', requiresSudo: true },
      ],
    },
    fallbacks: ['nmap', 'masscan'],
    url: 'https://github.com/21y4d/nmapAutomator',
  },

  // ──────────────────────────────────────
  // Web Application Testing
  // ──────────────────────────────────────
  {
    id: 'curl',
    name: 'Curl',
    category: 'web_tester',
    tags: ['http', 'requests', 'api', 'headers'],
    description: 'Command-line HTTP client for making requests, inspecting headers, and testing web apps',
    details:
      'Curl is a ubiquitous command-line tool for transferring data with URL syntax. ' +
      'Essential for web application testing: inspecting HTTP headers, testing endpoints, ' +
      'sending custom payloads, checking TLS certificates, and automating web requests.',
    detection: [
      { command: 'curl --version 2>/dev/null | head -1 || echo "NOT_FOUND"', expectedOutput: 'curl', description: 'Check curl --version output' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y curl', packageManager: 'apt', packageName: 'curl', requiresSudo: true },
      ],
      macos: [
        { command: 'brew install curl', packageManager: 'brew', packageName: 'curl', requiresSudo: false },
      ],
      windows: [
        { command: 'choco install curl -y', packageManager: 'choco', packageName: 'curl', requiresSudo: true, notes: 'Curl is included in Windows 10+ by default' },
      ],
      wsl: [
        { command: 'sudo apt-get install -y curl', packageManager: 'apt', packageName: 'curl', requiresSudo: true },
      ],
    },
    fallbacks: ['wget', 'httpx'],
    url: 'https://curl.se/',
  },
  {
    id: 'wget',
    name: 'Wget',
    category: 'web_tester',
    tags: ['http', 'download', 'recursive'],
    description: 'Command-line download tool with recursive fetching and mirroring capabilities',
    details:
      'GNU Wget is a free utility for non-interactive download of files from the web. ' +
      'Supports recursive downloads, HTML/PDF rendering, and can work in the background. ' +
      'Useful for mirroring websites and bulk downloading during web testing.',
    detection: [
      { command: 'wget --version 2>/dev/null | head -1 || echo "NOT_FOUND"', expectedOutput: 'GNU Wget', description: 'Check wget --version output' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y wget', packageManager: 'apt', packageName: 'wget', requiresSudo: true },
      ],
      macos: [
        { command: 'brew install wget', packageManager: 'brew', packageName: 'wget', requiresSudo: false },
      ],
      windows: [
        { command: 'choco install wget -y', packageManager: 'choco', packageName: 'wget', requiresSudo: true },
      ],
      wsl: [
        { command: 'sudo apt-get install -y wget', packageManager: 'apt', packageName: 'wget', requiresSudo: true },
      ],
    },
    fallbacks: ['curl'],
    url: 'https://www.gnu.org/software/wget/',
  },
  {
    id: 'gobuster',
    name: 'GoBuster',
    category: 'web_tester',
    tags: ['directory-enumeration', 'dns', 'subdomain', 'web'],
    description: 'Directory/file & DNS subdomain brute-forcer written in Go',
    details:
      'GoBuster is a tool used to brute-force URIs (directories and files) in web sites, ' +
      'DNS subdomains, and virtual host names. It is known for its speed due to being written in Go ' +
      'and supports multiple modes: dir (directory busting), dns (subdomain discovery), ' +
      'vhost (virtual host discovery), and fuzz (parameter fuzzing).',
    detection: [
      { command: 'gobuster --help 2>&1 | head -5 || echo "NOT_FOUND"', description: 'Check gobuster help output' },
      { command: 'which gobuster 2>/dev/null || where gobuster 2>nul || echo "NOT_FOUND"', description: 'Check gobuster path' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y gobuster', packageManager: 'apt', packageName: 'gobuster', requiresSudo: true },
        { command: 'go install github.com/OJ/gobuster/v3@latest', packageManager: 'go', packageName: 'gobuster', requiresSudo: false, notes: 'Requires Go installed' },
      ],
      macos: [
        { command: 'brew install gobuster', packageManager: 'brew', packageName: 'gobuster', requiresSudo: false },
      ],
      windows: [
        { command: 'choco install gobuster -y', packageManager: 'choco', packageName: 'gobuster', requiresSudo: true },
      ],
      wsl: [
        { command: 'sudo apt-get install -y gobuster', packageManager: 'apt', packageName: 'gobuster', requiresSudo: true },
      ],
    },
    fallbacks: ['ffuf', 'dirb'],
    url: 'https://github.com/OJ/gobuster',
  },
  {
    id: 'ffuf',
    name: 'Ffuf',
    category: 'fuzzer',
    tags: ['fuzzing', 'directory-enumeration', 'parameter', 'web', 'fast'],
    description: 'Fast web fuzzer for directory busting, parameter discovery, and content discovery',
    details:
      'Ffuf (Fuzz Faster U Fool) is a very fast web fuzzer written in Go. ' +
      'It is used for directory/file discovery, parameter fuzzing, POST data fuzzing, ' +
      'and content discovery. It supports multiple wordlists, filters (by HTTP status, size, words, lines), ' +
      'and recursion for deep directory traversal.',
    detection: [
      { command: 'ffuf --help 2>&1 | head -5 || echo "NOT_FOUND"', description: 'Check ffuf help output' },
      { command: 'which ffuf 2>/dev/null || where ffuf 2>nul || echo "NOT_FOUND"', description: 'Check ffuf path' },
    ],
    install: {
      linux: [
        { command: 'go install github.com/ffuf/ffuf/v2@latest', packageManager: 'go', packageName: 'ffuf', requiresSudo: false, notes: 'Requires Go installed' },
        { command: 'sudo snap install ffuf', packageManager: 'snap', packageName: 'ffuf', requiresSudo: true },
      ],
      macos: [
        { command: 'brew install ffuf', packageManager: 'brew', packageName: 'ffuf', requiresSudo: false },
      ],
      windows: [
        { command: 'choco install ffuf -y', packageManager: 'choco', packageName: 'ffuf', requiresSudo: true },
      ],
      wsl: [
        { command: 'go install github.com/ffuf/ffuf/v2@latest', packageManager: 'go', packageName: 'ffuf', requiresSudo: false },
      ],
    },
    fallbacks: ['gobuster', 'dirb'],
    url: 'https://github.com/ffuf/ffuf',
  },
  {
    id: 'dirb',
    name: 'Dirb',
    category: 'web_tester',
    tags: ['directory-enumeration', 'web-scanner', 'content-discovery'],
    description: 'Web content scanner that discovers hidden directories and files',
    details:
      'DIRB is a Web Content Scanner that looks for existing (and sometimes hidden) Web Objects. ' +
      'It works by launching a dictionary-based attack against a web server and analyzing the responses.',
    detection: [
      { command: 'dirb --help 2>&1 | head -5 || echo "NOT_FOUND"', description: 'Check dirb help output' },
      { command: 'which dirb 2>/dev/null || echo "NOT_FOUND"', description: 'Check dirb path' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y dirb', packageManager: 'apt', packageName: 'dirb', requiresSudo: true },
      ],
      macos: [],
      windows: [],
      wsl: [
        { command: 'sudo apt-get install -y dirb', packageManager: 'apt', packageName: 'dirb', requiresSudo: true },
      ],
    },
    fallbacks: ['gobuster', 'ffuf'],
    url: 'https://dirb.sourceforge.net/',
  },
  {
    id: 'nikto',
    name: 'Nikto',
    category: 'vulnerability_scanner',
    tags: ['web-scanner', 'vulnerability', 'cgi', 'server'],
    description: 'Web server scanner that tests for dangerous files, outdated software, and misconfigurations',
    details:
      'Nikto is an Open Source web server scanner which performs comprehensive tests against web servers for multiple items, ' +
      'including over 6700 potentially dangerous files/programs, checks for outdated versions of over 1250 servers, ' +
      'and version-specific problems on over 270 servers. It also checks for server configuration issues.',
    detection: [
      { command: 'nikto -Version 2>&1 | head -3 || echo "NOT_FOUND"', expectedOutput: 'Nikto', description: 'Check nikto version output' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y nikto', packageManager: 'apt', packageName: 'nikto', requiresSudo: true },
        { command: 'git clone https://github.com/sullo/nikto.git /opt/nikto && cd /opt/nikto && perl nikto.pl', packageManager: 'git', packageName: 'nikto', requiresSudo: true, notes: 'Clone from GitHub for latest version' },
      ],
      macos: [
        { command: 'brew install nikto', packageManager: 'brew', packageName: 'nikto', requiresSudo: false },
      ],
      windows: [],
      wsl: [
        { command: 'sudo apt-get install -y nikto', packageManager: 'apt', packageName: 'nikto', requiresSudo: true },
      ],
    },
    fallbacks: ['nmap', 'whatweb'],
    url: 'https://github.com/sullo/nikto',
  },
  {
    id: 'sqlmap',
    name: 'Sqlmap',
    category: 'vulnerability_scanner',
    tags: ['sql-injection', 'database', 'exploit', 'automation'],
    description: 'Automated SQL injection detection and exploitation tool',
    details:
      'Sqlmap is an open source penetration testing tool that automates the process of detecting and exploiting ' +
      'SQL injection flaws and taking over database servers. It comes with a powerful detection engine, ' +
      'many niche features for the ultimate penetration tester, and a broad range of switches lasting ' +
      'from database fingerprinting, over data fetching from the database, to accessing the underlying file system ' +
      'and executing commands on the operating system via out-of-band connections.',
    detection: [
      { command: 'sqlmap --version 2>/dev/null || echo "NOT_FOUND"', expectedOutput: 'sqlmap', description: 'Check sqlmap --version output' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y sqlmap', packageManager: 'apt', packageName: 'sqlmap', requiresSudo: true },
        { command: 'git clone --depth 1 https://github.com/sqlmapproject/sqlmap.git /opt/sqlmap', packageManager: 'git', packageName: 'sqlmap', requiresSudo: true, notes: 'Clone from GitHub for latest version' },
      ],
      macos: [
        { command: 'brew install sqlmap', packageManager: 'brew', packageName: 'sqlmap', requiresSudo: false },
      ],
      windows: [],
      wsl: [
        { command: 'sudo apt-get install -y sqlmap', packageManager: 'apt', packageName: 'sqlmap', requiresSudo: true },
      ],
    },
    fallbacks: [],
    url: 'https://sqlmap.org/',
  },
  {
    id: 'whatweb',
    name: 'WhatWeb',
    category: 'web_tester',
    tags: ['fingerprinting', 'technology-detection', 'web', 'passive-recon'],
    description: 'Web technology fingerprinting — identifies CMS, frameworks, and server software',
    details:
      'WhatWeb identifies websites by recognizing various web technologies. ' +
      'It recognizes web technologies including content management systems (CMS), ' +
      'blogging platforms, statistic/analytics packages, JavaScript libraries, web servers, and embedded devices. ' +
      'WhatWeb has over 1800 plugins covering thousands of web technologies.',
    detection: [
      { command: 'whatweb --version 2>/dev/null || echo "NOT_FOUND"', expectedOutput: 'WhatWeb', description: 'Check whatweb version output' },
      { command: 'which whatweb 2>/dev/null || echo "NOT_FOUND"', description: 'Check whatweb path' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y whatweb', packageManager: 'apt', packageName: 'whatweb', requiresSudo: true },
        { command: 'git clone https://github.com/urbanadventurer/WhatWeb.git /opt/whatweb', packageManager: 'git', packageName: 'whatweb', requiresSudo: true, notes: 'Clone from GitHub for latest version' },
      ],
      macos: [
        { command: 'brew install whatweb', packageManager: 'brew', packageName: 'whatweb', requiresSudo: false },
      ],
      windows: [],
      wsl: [
        { command: 'sudo apt-get install -y whatweb', packageManager: 'apt', packageName: 'whatweb', requiresSudo: true },
      ],
    },
    fallbacks: ['curl', 'nmap'],
    url: 'https://github.com/urbanadventurer/WhatWeb',
  },
  {
    id: 'httpx',
    name: 'Httpx',
    category: 'web_tester',
    tags: ['http-probing', 'discovery', 'screenshot', 'web'],
    description: 'Fast HTTP probe for discovering working HTTP servers, endpoints, and technologies',
    details:
      'Httpx is a fast and multi-purpose HTTP toolkit that allows running multiple probes using the retryablehttp library. ' +
      'It is designed to maintain results reliability with increased threads and to work with multiple target sources. ' +
      'Features include HTTP status checking, title extraction, content-type detection, and technology identification.',
    detection: [
      { command: 'httpx --version 2>/dev/null || echo "NOT_FOUND"', description: 'Check httpx version output' },
    ],
    install: {
      linux: [
        { command: 'go install -v github.com/projectdiscovery/httpx/cmd/httpx@latest', packageManager: 'go', packageName: 'httpx', requiresSudo: false, notes: 'Requires Go' },
      ],
      macos: [
        { command: 'brew install httpx', packageManager: 'brew', packageName: 'httpx', requiresSudo: false },
      ],
      windows: [],
      wsl: [
        { command: 'go install -v github.com/projectdiscovery/httpx/cmd/httpx@latest', packageManager: 'go', packageName: 'httpx', requiresSudo: false },
      ],
    },
    fallbacks: ['curl', 'whatweb'],
    url: 'https://github.com/projectdiscovery/httpx',
  },

  // ──────────────────────────────────────
  // Password Cracking
  // ──────────────────────────────────────
  {
    id: 'hashcat',
    name: 'Hashcat',
    category: 'password_cracker',
    tags: ['hash', 'cracking', 'gpu', 'password', 'recovery'],
    description: 'Advanced password recovery tool using GPU acceleration for fast hash cracking',
    details:
      'Hashcat is the world\'s fastest password recovery tool, supporting GPU acceleration (CUDA/OpenCL). ' +
      'It supports over 300 hash types including MD5, SHA family, bcrypt, NTLM, and many others. ' +
      'Attack modes include dictionary, combinator, mask (brute-force), rule-based, PRINCE, and table-lookup. ' +
      'Essential for password auditing and hash cracking in security assessments.',
    detection: [
      { command: 'hashcat --version 2>/dev/null || echo "NOT_FOUND"', description: 'Check hashcat version output' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y hashcat', packageManager: 'apt', packageName: 'hashcat', requiresSudo: true },
        { command: 'sudo apt-get install -y hashcat-nvidia', packageManager: 'apt', packageName: 'hashcat-nvidia', requiresSudo: true, notes: 'NVIDIA GPU-accelerated version' },
      ],
      macos: [
        { command: 'brew install hashcat', packageManager: 'brew', packageName: 'hashcat', requiresSudo: false },
      ],
      windows: [
        { command: 'choco install hashcat -y', packageManager: 'choco', packageName: 'hashcat', requiresSudo: true, notes: 'Download binaries from https://hashcat.net/hashcat/' },
      ],
      wsl: [
        { command: 'sudo apt-get install -y hashcat', packageManager: 'apt', packageName: 'hashcat', requiresSudo: true },
      ],
    },
    fallbacks: ['john'],
    url: 'https://hashcat.net/hashcat/',
  },
  {
    id: 'john',
    name: 'John the Ripper',
    category: 'password_cracker',
    tags: ['hash', 'cracking', 'password', 'cpu', 'incremental'],
    description: 'Popular password cracking tool supporting many hash types with CPU-optimized modes',
    details:
      'John the Ripper is a fast password cracker, currently available for many flavors of Unix, Windows, and macOS. ' +
      'Its primary purpose is to detect weak Unix passwords by performing dictionary attacks. ' +
      'It supports many hash types (over 200+) and modes: wordlist, single crack, incremental (brute-force), ' +
      'external (custom filter), and Markov mode. It is CPU-optimized (unlike hashcat which is GPU-focused).',
    detection: [
      { command: 'john --version 2>/dev/null || echo "NOT_FOUND"', description: 'Check john version output' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y john', packageManager: 'apt', packageName: 'john', requiresSudo: true },
      ],
      macos: [
        { command: 'brew install john', packageManager: 'brew', packageName: 'john', requiresSudo: false },
        { command: 'brew install john-jumbo', packageManager: 'brew', packageName: 'john-jumbo', requiresSudo: false, notes: 'Community-enhanced version with more hash types' },
      ],
      windows: [
        { command: 'choco install john -y', packageManager: 'choco', packageName: 'john', requiresSudo: true, notes: 'Download from https://www.openwall.com/john/' },
      ],
      wsl: [
        { command: 'sudo apt-get install -y john', packageManager: 'apt', packageName: 'john', requiresSudo: true },
      ],
    },
    fallbacks: ['hashcat'],
    url: 'https://www.openwall.com/john/',
  },
  {
    id: 'hydra',
    name: 'Hydra',
    category: 'password_cracker',
    tags: ['brute-force', 'authentication', 'online', 'login'],
    description: 'Online password brute-forcing tool supporting many protocols (SSH, HTTP, FTP, etc.)',
    details:
      'Hydra is a parallelized login cracker which supports numerous protocols to attack. ' +
      'It is very fast and flexible, supporting new protocols easily. ' +
      'Supported protocols include: HTTP(S), FTP, SSH, Telnet, SMTP, POP3, IMAP, RDP, SMB, MySQL, PostgreSQL, ' +
      'LDAP, SNMP, VNC, IRC, and many more. Essential for online password guessing attacks.',
    detection: [
      { command: 'hydra --version 2>/dev/null || echo "NOT_FOUND"', description: 'Check hydra version output' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y hydra', packageManager: 'apt', packageName: 'hydra', requiresSudo: true },
      ],
      macos: [
        { command: 'brew install hydra', packageManager: 'brew', packageName: 'hydra', requiresSudo: false },
      ],
      windows: [
        { command: 'choco install hydra -y', packageManager: 'choco', packageName: 'hydra', requiresSudo: true, notes: 'Download from https://github.com/vanhauser-thc/thc-hydra' },
      ],
      wsl: [
        { command: 'sudo apt-get install -y hydra', packageManager: 'apt', packageName: 'hydra', requiresSudo: true },
      ],
    },
    fallbacks: ['medusa', 'hashcat'],
    url: 'https://github.com/vanhauser-thc/thc-hydra',
  },
  {
    id: 'medusa',
    name: 'Medusa',
    category: 'password_cracker',
    tags: ['brute-force', 'authentication', 'parallel'],
    description: 'Parallel network login auditor supporting multiple protocols',
    details:
      'Medusa is a speedy, massively parallel, modular, login brute-forcer. ' +
      'It aims at supporting as many protocols as possible to allow for thorough security testing of remote authentication services.',
    detection: [
      { command: 'medusa --version 2>/dev/null || echo "NOT_FOUND"', description: 'Check medusa version output' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y medusa', packageManager: 'apt', packageName: 'medusa', requiresSudo: true },
      ],
      macos: [
        { command: 'brew install medusa', packageManager: 'brew', packageName: 'medusa', requiresSudo: false },
      ],
      windows: [],
      wsl: [
        { command: 'sudo apt-get install -y medusa', packageManager: 'apt', packageName: 'medusa', requiresSudo: true },
      ],
    },
    fallbacks: ['hydra', 'hashcat'],
    url: 'https://github.com/jmk-foofus/medusa',
  },

  // ──────────────────────────────────────
  // Wireless Security
  // ──────────────────────────────────────
  {
    id: 'aircrack-ng',
    name: 'Aircrack-ng',
    category: 'wireless',
    tags: ['wifi', 'wpa', 'wep', 'capture', 'cracking'],
    description: 'Complete WiFi security auditing suite (monitor mode, capture, cracking)',
    details:
      'Aircrack-ng is a complete suite of tools to assess WiFi network security. ' +
      'It focuses on different areas of WiFi security: monitoring (airmon-ng), packet capture (airodump-ng), ' +
      'packet injection (aireplay-ng), and cracking (aircrack-ng). ' +
      'It works with any wireless network interface controller whose driver supports raw monitoring mode.',
    detection: [
      { command: 'aircrack-ng --help 2>&1 | head -5 || echo "NOT_FOUND"', description: 'Check aircrack-ng help output' },
      { command: 'which aircrack-ng 2>/dev/null || echo "NOT_FOUND"', description: 'Check aircrack-ng path' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y aircrack-ng', packageManager: 'apt', packageName: 'aircrack-ng', requiresSudo: true },
      ],
      macos: [
        { command: 'brew install aircrack-ng', packageManager: 'brew', packageName: 'aircrack-ng', requiresSudo: false },
      ],
      windows: [],
      wsl: [
        { command: 'sudo apt-get install -y aircrack-ng', packageManager: 'apt', packageName: 'aircrack-ng', requiresSudo: true, notes: 'Note: WSL does not support raw WiFi adapters directly' },
      ],
    },
    fallbacks: [],
    url: 'https://www.aircrack-ng.org/',
  },
  {
    id: 'reaver',
    name: 'Reaver',
    category: 'wireless',
    tags: ['wps', 'wifi', 'pin', 'brute-force'],
    description: 'WPS PIN brute-force attack tool for WiFi networks',
    details:
      'Reaver implements a brute-force attack against WiFi Protected Setup (WPS) registrar PINs. ' +
      'WPS is a feature that makes it easy to connect devices to WiFi with a PIN instead of a password. ' +
      'Reaver exploits the fact that WPS PINs can be cracked in a few hours by brute-forcing the 8-digit PIN.',
    detection: [
      { command: 'reaver --help 2>&1 | head -5 || echo "NOT_FOUND"', description: 'Check reaver help output' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y reaver', packageManager: 'apt', packageName: 'reaver', requiresSudo: true },
      ],
      macos: [
        { command: 'brew install reaver', packageManager: 'brew', packageName: 'reaver', requiresSudo: false },
      ],
      windows: [],
      wsl: [],
    },
    fallbacks: ['aircrack-ng'],
    url: 'https://github.com/t6x/reaver-wps-fork-t6x',
  },
  {
    id: 'wash',
    name: 'Wash',
    category: 'wireless',
    tags: ['wps', 'wifi', 'scan', 'detection'],
    description: 'WPS scanner that detects WPS-enabled access points and their lock state',
    details:
      'Wash is a utility from the Reaver suite that scans for WiFi access points with WPS enabled. ' +
      'It shows the WPS version, lock state, manufacturer, and whether the AP is vulnerable to PIN attacks. ' +
      'Essential reconnaissance step before running Reaver.',
    detection: [
      { command: 'wash --help 2>&1 | head -5 || echo "NOT_FOUND"', description: 'Check wash help output' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y reaver', packageManager: 'apt', packageName: 'reaver', requiresSudo: true, notes: 'Wash is included in the reaver package' },
      ],
      macos: [
        { command: 'brew install reaver', packageManager: 'brew', packageName: 'reaver', requiresSudo: false },
      ],
      windows: [],
      wsl: [],
    },
    fallbacks: ['aircrack-ng', 'nmap'],
    url: 'https://github.com/t6x/reaver-wps-fork-t6x',
  },

  // ──────────────────────────────────────
  // Exploitation Frameworks
  // ──────────────────────────────────────
  {
    id: 'metasploit',
    name: 'Metasploit Framework',
    category: 'exploitation',
    tags: ['exploit', 'payload', 'post-exploitation', 'msfconsole'],
    description: 'Advanced open-source exploitation framework with thousands of modules',
    details:
      'The Metasploit Framework is a powerful penetration testing platform that enables you to find, ' +
      'exploit, and validate vulnerabilities. It includes the industry-standard msfconsole interface, ' +
      'thousands of exploit modules, payloads, post-exploitation modules, encoders, and auxiliary tools. ' +
      'Essential for developing and executing exploit code against a remote target machine.',
    detection: [
      { command: 'msfconsole --version 2>&1 | head -3 || echo "NOT_FOUND"', description: 'Check msfconsole version output' },
      { command: 'which msfconsole 2>/dev/null || echo "NOT_FOUND"', description: 'Check msfconsole path' },
    ],
    install: {
      linux: [
        { command: 'curl https://raw.githubusercontent.com/rapid7/metasploit-omnibus/master/config/templates/metasploit-framework-wrappers/msfupdate.erb > /tmp/msfinstall && chmod +x /tmp/msfinstall && sudo /tmp/msfinstall', packageManager: 'script', packageName: 'metasploit-framework', requiresSudo: true, notes: 'Official install script. Very large (~500MB) installation.' },
        { command: 'sudo apt-get install -y metasploit-framework', packageManager: 'apt', packageName: 'metasploit-framework', requiresSudo: true },
      ],
      macos: [
        { command: 'brew install metasploit', packageManager: 'brew', packageName: 'metasploit', requiresSudo: false },
      ],
      windows: [
        { command: 'choco install metasploit -y', packageManager: 'choco', packageName: 'metasploit', requiresSudo: true, notes: 'Very large download. Alternatively, download the installer from https://www.metasploit.com/' },
      ],
      wsl: [
        { command: 'sudo apt-get install -y metasploit-framework', packageManager: 'apt', packageName: 'metasploit-framework', requiresSudo: true },
      ],
    },
    fallbacks: ['searchsploit'],
    url: 'https://www.metasploit.com/',
  },
  {
    id: 'searchsploit',
    name: 'SearchSploit',
    category: 'exploitation',
    tags: ['exploit-db', 'search', 'cve', 'vulnerability'],
    description: 'Offline copy of Exploit-DB for searching exploits and vulnerabilities',
    details:
      'SearchSploit is a command-line search tool for Exploit-DB that allows you to take a copy of the ' +
      'Exploit Database with you everywhere you go. It contains thousands of exploit codes, ' +
      'shellcodes, and papers from the Exploit-DB archive. Useful when you don\'t have internet access.',
    detection: [
      { command: 'searchsploit --version 2>/dev/null || echo "NOT_FOUND"', description: 'Check searchsploit version output' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y exploitdb', packageManager: 'apt', packageName: 'exploitdb', requiresSudo: true },
        { command: 'git clone https://gitlab.com/exploit-database/exploitdb.git /opt/exploitdb && ln -sf /opt/exploitdb/searchsploit /usr/local/bin/searchsploit', packageManager: 'git', packageName: 'exploitdb', requiresSudo: true, notes: 'Clone from GitLab for latest database' },
      ],
      macos: [
        { command: 'brew install exploitdb', packageManager: 'brew', packageName: 'exploitdb', requiresSudo: false },
      ],
      windows: [],
      wsl: [
        { command: 'sudo apt-get install -y exploitdb', packageManager: 'apt', packageName: 'exploitdb', requiresSudo: true },
      ],
    },
    fallbacks: ['metasploit'],
    url: 'https://gitlab.com/exploit-database/exploitdb',
  },

  // ── AD & Windows Exploitation ──
  {
    id: 'impacket',
    name: 'Impacket',
    category: 'exploitation',
    tags: ['smb', 'kerberos', 'windows', 'pass-the-hash', 'pth', 'protocol', 'ad'],
    description: 'Python toolkit for SMB/MSRPC/Kerberos protocol interaction and Windows network exploitation',
    details:
      'Impacket is a collection of Python classes for working with network protocols. ' +
      'It provides low-level programmatic access to SMB1-3, MSRPC, LDAP, Kerberos, NTLM, ' +
      'and WMI protocols. Key tools include impacket-smbclient, impacket-secretsdump, ' +
      'impacket-psExec, impacket-wmiexec, and impacket-GetNPUsers. ' +
      'Essential for Active Directory penetration testing, pass-the-hash attacks, and lateral movement.',
    detection: [
      { command: 'impacket-smbclient --help 2>&1 | head -3 || python3 -c "import impacket; print(impacket.__version__)" 2>/dev/null || echo "NOT_FOUND"', description: 'Check impacket-smbclient or Python import' },
    ],
    install: {
      linux: [
        { command: 'python3 -m pip install impacket', packageManager: 'pip', packageName: 'impacket', requiresSudo: false, notes: 'Install via pip for latest version' },
        { command: 'sudo apt-get install -y impacket-scripts', packageManager: 'apt', packageName: 'impacket-scripts', requiresSudo: true, notes: 'Older version, fewer tools' },
      ],
      macos: [
        { command: 'pip3 install impacket', packageManager: 'pip', packageName: 'impacket', requiresSudo: false },
      ],
      windows: [
        { command: 'pip install impacket', packageManager: 'pip', packageName: 'impacket', requiresSudo: true, notes: 'Install via pip. May need admin prompt.' },
      ],
      wsl: [
        { command: 'python3 -m pip install impacket', packageManager: 'pip', packageName: 'impacket', requiresSudo: false },
      ],
    },
    fallbacks: ['metasploit', 'responder'],
    url: 'https://github.com/fortra/impacket',
  },
  {
    id: 'responder',
    name: 'Responder',
    category: 'exploitation',
    tags: ['llmnr', 'nbns', 'mdns', 'poisoning', 'network', 'relay', 'smb'],
    description: 'LLMNR/NBT-NS/mDNS poisoner for capturing credentials in Windows networks',
    details:
      'Responder is a powerful network poisoning tool that responds to LLMNR, NBT-NS, and mDNS ' +
      'queries, capturing NetNTLMv1/v2 hashes from Windows machines. ' +
      'It can also perform WPAD rogue proxy attacks, SMB relay preparation, and Multi-relay attacks. ' +
      'Essential for internal network penetration testing to capture challenge-response hashes.',
    detection: [
      { command: 'responder --version 2>/dev/null || responder -h 2>&1 | head -3 || echo "NOT_FOUND"', description: 'Check responder version or help output' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y responder', packageManager: 'apt', packageName: 'responder', requiresSudo: true },
        { command: 'git clone https://github.com/lgandx/Responder.git /opt/Responder', packageManager: 'git', packageName: 'Responder', requiresSudo: true, notes: 'Clone from GitHub for latest version' },
      ],
      macos: [
        { command: 'brew install responder', packageManager: 'brew', packageName: 'responder', requiresSudo: false },
      ],
      windows: [],
      wsl: [
        { command: 'sudo apt-get install -y responder', packageManager: 'apt', packageName: 'responder', requiresSudo: true },
      ],
    },
    fallbacks: ['impacket', 'metasploit'],
    url: 'https://github.com/lgandx/Responder',
  },
  {
    id: 'bettercap',
    name: 'Bettercap',
    category: 'exploitation',
    tags: ['mitm', 'sniffing', 'arp', 'dns-spoof', 'network', 'modular'],
    description: 'Powerful, modular MITM framework with ARP spoofing, DNS spoofing, and HTTP/HTTPS interception',
    details:
      'Bettercap is a powerful, modular and portable MITM framework. ' +
      'It can perform ARP spoofing, DNS spoofing, HTTP/HTTPS redirect, session hijacking, ' +
      'credential harvesting, port scanning, network proxying via SOCKS, and much more. ' +
      'It features a built-in web UI and a powerful scripting engine for automation.',
    detection: [
      { command: 'bettercap --version 2>/dev/null || echo "NOT_FOUND"', description: 'Check bettercap version output' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y bettercap', packageManager: 'apt', packageName: 'bettercap', requiresSudo: true },
        { command: 'sudo snap install bettercap', packageManager: 'snap', packageName: 'bettercap', requiresSudo: true },
      ],
      macos: [
        { command: 'brew install bettercap', packageManager: 'brew', packageName: 'bettercap', requiresSudo: false },
      ],
      windows: [],
      wsl: [
        { command: 'sudo apt-get install -y bettercap', packageManager: 'apt', packageName: 'bettercap', requiresSudo: true },
      ],
    },
    fallbacks: ['responder', 'nmap'],
    url: 'https://github.com/bettercap/bettercap',
  },
  {
    id: 'bloodhound',
    name: 'BloodHound',
    category: 'exploitation',
    tags: ['active-directory', 'graph', 'privilege-escalation', 'ad', 'windows-domain', 'attack-paths'],
    description: 'Active Directory graph-based attack path analysis tool using the Cypher query language',
    details:
      'BloodHound uses graph theory to reveal the hidden and often unintended relationships ' +
      'within an Active Directory environment, mapping attack paths from low-privileged users ' +
      'to Domain Admin. It uses SharpHound (collector) on the target domain and BloodHound ' +
      '(analyzer) with Neo4j database backend for visualization. ' +
      'Essential for AD security assessments and privilege escalation path discovery.',
    detection: [
      { command: 'bloodhound --version 2>/dev/null || bloodhound-python --version 2>/dev/null || echo "NOT_FOUND"', description: 'Check bloodhound version output' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y bloodhound', packageManager: 'apt', packageName: 'bloodhound', requiresSudo: true },
        { command: 'pip install bloodhound && pip install bloodhound-py', packageManager: 'pip', packageName: 'bloodhound', requiresSudo: false, notes: 'Python collector - bloodhound-python' },
      ],
      macos: [
        { command: 'brew install --cask bloodhound', packageManager: 'brew', packageName: 'bloodhound', requiresSudo: false, notes: 'Requires Neo4j: brew install neo4j' },
      ],
      windows: [
        { command: 'choco install bloodhound -y', packageManager: 'choco', packageName: 'bloodhound', requiresSudo: true, notes: 'Download SharpHound collector from GitHub' },
      ],
      wsl: [
        { command: 'sudo apt-get install -y bloodhound', packageManager: 'apt', packageName: 'bloodhound', requiresSudo: true },
      ],
    },
    fallbacks: ['certipy', 'impacket'],
    url: 'https://github.com/BloodHoundAD/BloodHound',
  },
  {
    id: 'certipy',
    name: 'Certipy',
    category: 'exploitation',
    tags: ['adcs', 'certificates', 'ad', 'pki', 'abuse', 'active-directory'],
    description: 'Active Directory Certificate Services (ADCS) abuse tool for privilege escalation and persistence',
    details:
      'Certipy is a Python tool for ADCS (Active Directory Certificate Services) abuse. ' +
      'It can enumerate certificate templates, find vulnerable ESC1-ESC8 attack vectors, ' +
      'request certificates with SAN (Subject Alternative Name) spoofing, and authenticate ' +
      'using certificates to gain Domain Admin privileges. ' +
      'Essential for ADCS security assessments and certificate-based privilege escalation.',
    detection: [
      { command: 'certipy --version 2>/dev/null || certipy --help 2>&1 | head -3 || echo "NOT_FOUND"', description: 'Check certipy version or help output' },
    ],
    install: {
      linux: [
        { command: 'pip install certipy-ad', packageManager: 'pip', packageName: 'certipy-ad', requiresSudo: false, notes: 'PyPI package is certipy-ad' },
      ],
      macos: [
        { command: 'pip3 install certipy-ad', packageManager: 'pip', packageName: 'certipy-ad', requiresSudo: false },
      ],
      windows: [
        { command: 'pip install certipy-ad', packageManager: 'pip', packageName: 'certipy-ad', requiresSudo: true },
      ],
      wsl: [
        { command: 'pip install certipy-ad', packageManager: 'pip', packageName: 'certipy-ad', requiresSudo: false },
      ],
    },
    fallbacks: ['bloodhound', 'impacket'],
    url: 'https://github.com/ly4k/Certipy',
  },
  {
    id: 'linpeas',
    name: 'LinPEAS',
    category: 'exploitation',
    tags: ['privilege-escalation', 'linux', 'enumeration', 'post-exploitation', 'script'],
    description: 'Linux Privilege Escalation Awesome Script — automated enumeration of PE vectors',
    details:
      'LinPEAS is a script that searches for possible paths to escalate privileges on Linux/Unix systems. ' +
      'It checks for common misconfigurations, SUID binaries, capabilities, cron jobs, ' +
      'kernel exploits, network information, and more. It colors the output by severity ' +
      '(red = high priority, yellow = medium, green = information). ' +
      'Quickest way to identify privilege escalation vectors on a compromised Linux host.',
    detection: [
      { command: 'find /tmp /opt /root 2>/dev/null -name "linpeas*" -type f | head -1 || ls /usr/share/peass/linpeas.sh 2>/dev/null || echo "NOT_FOUND"', description: 'Check for linpeas script on common paths' },
    ],
    install: {
      linux: [
        { command: 'wget https://github.com/peass-ng/PEASS-ng/releases/latest/download/linpeas.sh -O /tmp/linpeas.sh && chmod +x /tmp/linpeas.sh', packageManager: 'wget', packageName: 'linpeas', requiresSudo: false, notes: 'Downloads to /tmp. Run with: /tmp/linpeas.sh' },
        { command: 'curl -L https://github.com/peass-ng/PEASS-ng/releases/latest/download/linpeas.sh -o /tmp/linpeas.sh && chmod +x /tmp/linpeas.sh', packageManager: 'curl', packageName: 'linpeas', requiresSudo: false },
      ],
      macos: [
        { command: 'curl -L https://github.com/peass-ng/PEASS-ng/releases/latest/download/linpeas.sh -o /tmp/linpeas.sh && chmod +x /tmp/linpeas.sh', packageManager: 'curl', packageName: 'linpeas', requiresSudo: false },
      ],
      windows: [],
      wsl: [
        { command: 'wget https://github.com/peass-ng/PEASS-ng/releases/latest/download/linpeas.sh -O /tmp/linpeas.sh && chmod +x /tmp/linpeas.sh', packageManager: 'wget', packageName: 'linpeas', requiresSudo: false },
      ],
    },
    fallbacks: ['winpeas'],
    url: 'https://github.com/peass-ng/PEASS-ng',
  },
  {
    id: 'winpeas',
    name: 'WinPEAS',
    category: 'exploitation',
    tags: ['privilege-escalation', 'windows', 'enumeration', 'post-exploitation', 'script'],
    description: 'Windows Privilege Escalation Awesome Script — automated enumeration of PE vectors',
    details:
      'WinPEAS is a script that searches for possible paths to escalate privileges on Windows systems. ' +
      'It checks for Windows-specific misconfigurations including service permissions, ' +
      'unquoted service paths, AlwaysInstallElevated, credential management, ' +
      'token privileges, registry permissions, and more. ' +
      'Essential post-exploitation tool for Windows privilege escalation.',
    detection: [
      { command: 'find /tmp /opt 2>/dev/null -name "winpeas*" -type f | head -1 || ls winpeas.exe 2>/dev/null || echo "NOT_FOUND"', description: 'Check for winpeas script on common paths' },
    ],
    install: {
      linux: [
        { command: 'wget https://github.com/peass-ng/PEASS-ng/releases/latest/download/winPEAS.sh -O /tmp/winpeas.sh && chmod +x /tmp/winpeas.sh', packageManager: 'wget', packageName: 'winpeas', requiresSudo: false, notes: 'Linux version of winPEAS script' },
      ],
      macos: [],
      windows: [
        { command: 'curl -L https://github.com/peass-ng/PEASS-ng/releases/latest/download/winPEAS.bat -o C:\\Windows\\Temp\\winpeas.bat', packageManager: 'curl', packageName: 'winpeas', requiresSudo: true, notes: 'Download winPEAS.bat for Windows. Also available as .exe from releases.' },
      ],
      wsl: [
        { command: 'wget https://github.com/peass-ng/PEASS-ng/releases/latest/download/winPEAS.sh -O /tmp/winpeas.sh && chmod +x /tmp/winpeas.sh', packageManager: 'wget', packageName: 'winpeas', requiresSudo: false },
      ],
    },
    fallbacks: ['linpeas'],
    url: 'https://github.com/peass-ng/PEASS-ng',
  },
  {
    id: 'evil-winrm',
    name: 'Evil-WinRM',
    category: 'exploitation',
    tags: ['winrm', 'windows', 'shell', 'remote', 'ruby', 'lateral-movement'],
    description: 'WinRM shell tool providing interactive PowerShell sessions on Windows targets',
    details:
      'Evil-WinRM is the ultimate WinRM shell for hacking. It provides an interactive ' +
      'PowerShell session on Windows targets using the WinRM protocol (port 5985/5986). ' +
      'Features include file upload/download, pass-the-hash authentication, ' +
      'DLL/EXE loading into memory, and AMSI bypass. ' +
      'Essential for lateral movement in Windows/AD environments after obtaining credentials.',
    detection: [
      { command: 'evil-winrm --version 2>/dev/null || evil-winrm -h 2>&1 | head -3 || echo "NOT_FOUND"', description: 'Check evil-winrm version or help output' },
    ],
    install: {
      linux: [
        { command: 'sudo gem install evil-winrm', packageManager: 'gem', packageName: 'evil-winrm', requiresSudo: true, notes: 'Requires Ruby and gem installed' },
        { command: 'sudo apt-get install -y evil-winrm', packageManager: 'apt', packageName: 'evil-winrm', requiresSudo: true },
      ],
      macos: [
        { command: 'brew install evil-winrm', packageManager: 'brew', packageName: 'evil-winrm', requiresSudo: false },
      ],
      windows: [],
      wsl: [
        { command: 'sudo gem install evil-winrm', packageManager: 'gem', packageName: 'evil-winrm', requiresSudo: true },
      ],
    },
    fallbacks: ['impacket', 'metasploit'],
    url: 'https://github.com/Hackplayers/evil-winrm',
  },

  // ──────────────────────────────────────
  // OSINT
  // ──────────────────────────────────────
  {
    id: 'theharvester',
    name: 'theHarvester',
    category: 'osint',
    tags: ['email', 'subdomain', 'osint', 'recon', 'passive'],
    description: 'OSINT tool for gathering emails, subdomains, IPs, and URLs from public sources',
    details:
      'theHarvester is a very simple, yet effective tool designed to be used in the early stages of a penetration test. ' +
      'It is used for gathering information from public sources like search engines (Google, Bing), ' +
      'social networks (LinkedIn), and APIs (Shodan, VirusTotal, CRTSH, etc.) ' +
      'to determine a company\'s external threat landscape.',
    detection: [
      { command: 'theHarvester --help 2>&1 | head -5 || echo "NOT_FOUND"', description: 'Check theHarvester help output' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y theharvester', packageManager: 'apt', packageName: 'theharvester', requiresSudo: true },
        { command: 'git clone https://github.com/laramies/theHarvester.git /opt/theHarvester && cd /opt/theHarvester && pip install -r requirements.txt', packageManager: 'git', packageName: 'theHarvester', requiresSudo: true, notes: 'Clone from GitHub for latest version' },
      ],
      macos: [
        { command: 'brew install theharvester', packageManager: 'brew', packageName: 'theharvester', requiresSudo: false },
      ],
      windows: [],
      wsl: [
        { command: 'sudo apt-get install -y theharvester', packageManager: 'apt', packageName: 'theharvester', requiresSudo: true },
      ],
    },
    fallbacks: ['recon-ng', 'curl'],
    url: 'https://github.com/laramies/theHarvester',
  },
  {
    id: 'recon-ng',
    name: 'Recon-ng',
    category: 'osint',
    tags: ['framework', 'recon', 'osint', 'modules'],
    description: 'Full-featured reconnaissance framework with modular OSINT capabilities',
    details:
      'Recon-ng is a full-featured Web Reconnaissance framework written in Python. ' +
      'It has a look and feel similar to Metasploit, offering modules for reconnaissance, ' +
      'reporting, import/export, and discovery. Modules include WHOIS lookups, DNS enumeration, ' +
      'subdomain discovery, social media scraping, and much more.',
    detection: [
      { command: 'recon-ng --version 2>/dev/null || echo "NOT_FOUND"', description: 'Check recon-ng version output' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y recon-ng', packageManager: 'apt', packageName: 'recon-ng', requiresSudo: true },
        { command: 'git clone https://github.com/lanmaster53/recon-ng.git /opt/recon-ng && cd /opt/recon-ng && pip install -r REQUIREMENTS', packageManager: 'git', packageName: 'recon-ng', requiresSudo: true },
      ],
      macos: [
        { command: 'brew install recon-ng', packageManager: 'brew', packageName: 'recon-ng', requiresSudo: false },
      ],
      windows: [],
      wsl: [
        { command: 'sudo apt-get install -y recon-ng', packageManager: 'apt', packageName: 'recon-ng', requiresSudo: true },
      ],
    },
    fallbacks: ['theharvester', 'curl'],
    url: 'https://github.com/lanmaster53/recon-ng',
  },
  {
    id: 'subfinder',
    name: 'Subfinder',
    category: 'osint',
    tags: ['subdomain', 'discovery', 'passive', 'dns'],
    description: 'Fast passive subdomain discovery tool using multiple public sources',
    details:
      'Subfinder is a subdomain discovery tool that discovers valid subdomains for websites by using passive online sources. ' +
      'It uses a modular architecture with a powerful engine to find subdomains from many public sources like search engines, ' +
      'certificate transparency logs, DNS databases, and more. It is designed for speed and reliability.',
    detection: [
      { command: 'subfinder --version 2>/dev/null || echo "NOT_FOUND"', description: 'Check subfinder version output' },
    ],
    install: {
      linux: [
        { command: 'go install -v github.com/projectdiscovery/subfinder/v2/cmd/subfinder@latest', packageManager: 'go', packageName: 'subfinder', requiresSudo: false, notes: 'Requires Go' },
      ],
      macos: [
        { command: 'brew install subfinder', packageManager: 'brew', packageName: 'subfinder', requiresSudo: false },
      ],
      windows: [],
      wsl: [
        { command: 'go install -v github.com/projectdiscovery/subfinder/v2/cmd/subfinder@latest', packageManager: 'go', packageName: 'subfinder', requiresSudo: false },
      ],
    },
    fallbacks: ['amass', 'dnsrecon'],
    url: 'https://github.com/projectdiscovery/subfinder',
  },
  {
    id: 'amass',
    name: 'Amass',
    category: 'osint',
    tags: ['subdomain', 'dns', 'recon', 'mapping'],
    description: 'In-depth DNS enumeration and network mapping tool by OWASP',
    details:
      'The OWASP Amass Project performs network mapping of attack surfaces and external asset discovery using open source intelligence gathering and active reconnaissance techniques. ' +
      'It provides subdomain enumeration, DNS zone transfers, certificate transparency log scraping, and API integrations with many data sources.',
    detection: [
      { command: 'amass --version 2>/dev/null || echo "NOT_FOUND"', description: 'Check amass version output' },
    ],
    install: {
      linux: [
        { command: 'sudo snap install amass', packageManager: 'snap', packageName: 'amass', requiresSudo: true },
        { command: 'go install -v github.com/owasp-amass/amass/v4/...@master', packageManager: 'go', packageName: 'amass', requiresSudo: false, notes: 'Requires Go' },
      ],
      macos: [
        { command: 'brew install amass', packageManager: 'brew', packageName: 'amass', requiresSudo: false },
      ],
      windows: [
        { command: 'choco install amass -y', packageManager: 'choco', packageName: 'amass', requiresSudo: true },
      ],
      wsl: [
        { command: 'sudo snap install amass', packageManager: 'snap', packageName: 'amass', requiresSudo: true },
      ],
    },
    fallbacks: ['subfinder', 'dnsrecon'],
    url: 'https://github.com/owasp-amass/amass',
  },
  {
    id: 'dnsrecon',
    name: 'DNSRecon',
    category: 'dns',
    tags: ['dns', 'enumeration', 'zone-transfer', 'subdomain'],
    description: 'DNS enumeration tool supporting zone transfers, brute force, and SRV records',
    details:
      'DNSRecon is a powerful DNS enumeration script that provides the ability to check for NS records, ' +
      'perform zone transfers, enumerate general DNS records (A, AAAA, CNAME, MX, NS, TXT, SOA, SRV), ' +
      'perform subdomain brute-forcing, and SRV record enumeration.',
    detection: [
      { command: 'dnsrecon --help 2>&1 | head -5 || echo "NOT_FOUND"', description: 'Check dnsrecon help output' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y dnsrecon', packageManager: 'apt', packageName: 'dnsrecon', requiresSudo: true },
        { command: 'git clone https://github.com/darkoperator/dnsrecon.git /opt/dnsrecon && cd /opt/dnsrecon && pip install -r requirements.txt', packageManager: 'git', packageName: 'dnsrecon', requiresSudo: true },
      ],
      macos: [
        { command: 'brew install dnsrecon', packageManager: 'brew', packageName: 'dnsrecon', requiresSudo: false },
      ],
      windows: [],
      wsl: [
        { command: 'sudo apt-get install -y dnsrecon', packageManager: 'apt', packageName: 'dnsrecon', requiresSudo: true },
      ],
    },
    fallbacks: ['subfinder', 'amass', 'dnsenum'],
    url: 'https://github.com/darkoperator/dnsrecon',
  },
  {
    id: 'dnsenum',
    name: 'DNSEnum',
    category: 'dns',
    tags: ['dns', 'enumeration', 'zone-transfer', 'subdomain', 'perl'],
    description: 'Perl-based DNS enumeration tool for thorough DNS information gathering',
    details:
      'DNSEnum is a Perl script that performs DNS enumeration of a domain. ' +
      'It checks for NS, MX, and A records, performs zone transfers automatically, ' +
      'extracts subdomains using a wordlist, performs reverse lookups, and can perform ' +
      'WHOIS queries. Very useful for thorough DNS reconnaissance.',
    detection: [
      { command: 'dnsenum --help 2>&1 | head -5 || echo "NOT_FOUND"', description: 'Check dnsenum help output' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y dnsenum', packageManager: 'apt', packageName: 'dnsenum', requiresSudo: true },
      ],
      macos: [],
      windows: [],
      wsl: [
        { command: 'sudo apt-get install -y dnsenum', packageManager: 'apt', packageName: 'dnsenum', requiresSudo: true },
      ],
    },
    fallbacks: ['dnsrecon', 'subfinder'],
    url: 'https://github.com/fwaeytens/dnsenum',
  },

  // ──────────────────────────────────────
  // Packet Analysis
  // ──────────────────────────────────────
  {
    id: 'tcpdump',
    name: 'Tcpdump',
    category: 'packet_analysis',
    tags: ['packet-capture', 'network', 'sniffing', 'pcap'],
    description: 'Command-line packet capture and analysis tool',
    details:
      'Tcpdump is a powerful command-line packet analyzer. It allows the user to intercept and display ' +
      'TCP/IP and other packets being transmitted or received over a network to which the computer is attached. ' +
      'It uses libpcap for packet capture and can read/write pcap files for offline analysis.',
    detection: [
      { command: 'tcpdump --version 2>&1 | head -3 || echo "NOT_FOUND"', description: 'Check tcpdump version output' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y tcpdump', packageManager: 'apt', packageName: 'tcpdump', requiresSudo: true },
      ],
      macos: [
        { command: 'brew install tcpdump', packageManager: 'brew', packageName: 'tcpdump', requiresSudo: false },
      ],
      windows: [],
      wsl: [
        { command: 'sudo apt-get install -y tcpdump', packageManager: 'apt', packageName: 'tcpdump', requiresSudo: true },
      ],
    },
    fallbacks: ['tshark'],
    url: 'https://www.tcpdump.org/',
  },
  {
    id: 'tshark',
    name: 'Tshark',
    category: 'packet_analysis',
    tags: ['packet-capture', 'analysis', 'protocol', 'wireshark-cli'],
    description: 'Command-line version of Wireshark for deep packet inspection and protocol analysis',
    details:
      'Tshark is a network protocol analyzer that lets you capture packet data from a live network, ' +
      'or read packets from a previously saved capture file. It is the command-line version of Wireshark, ' +
      'supporting hundreds of protocol dissectors, display filters, and output formats. ' +
      'More powerful than tcpdump for protocol-level analysis.',
    detection: [
      { command: 'tshark --version 2>&1 | head -3 || echo "NOT_FOUND"', description: 'Check tshark version output' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y tshark', packageManager: 'apt', packageName: 'tshark', requiresSudo: true },
      ],
      macos: [
        { command: 'brew install wireshark', packageManager: 'brew', packageName: 'wireshark', requiresSudo: false, notes: 'Tshark is included with Wireshark' },
      ],
      windows: [
        { command: 'choco install wireshark -y', packageManager: 'choco', packageName: 'wireshark', requiresSudo: true, notes: 'Tshark is included with Wireshark installation' },
      ],
      wsl: [
        { command: 'sudo apt-get install -y tshark', packageManager: 'apt', packageName: 'tshark', requiresSudo: true },
      ],
    },
    fallbacks: ['tcpdump'],
    url: 'https://www.wireshark.org/docs/man-pages/tshark.html',
  },

  // ──────────────────────────────────────
  // Utilities
  // ──────────────────────────────────────
  {
    id: 'openssl',
    name: 'OpenSSL',
    category: 'utility',
    tags: ['tls', 'ssl', 'certificates', 'crypto', 'encryption'],
    description: 'Cryptography toolkit for TLS/SSL operation, certificate inspection, and encryption',
    details:
      'OpenSSL is a robust, commercial-grade, full-featured toolkit for the Transport Layer Security (TLS) ' +
      'and Secure Sockets Layer (SSL) protocols. It is also a general-purpose cryptography library, ' +
      'useful for checking TLS certificates, generating keys, encrypting/decrypting data, and inspecting certificate details.',
    detection: [
      { command: 'openssl version 2>/dev/null || echo "NOT_FOUND"', expectedOutput: 'OpenSSL', description: 'Check openssl version output' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y openssl', packageManager: 'apt', packageName: 'openssl', requiresSudo: true },
      ],
      macos: [
        { command: 'brew install openssl', packageManager: 'brew', packageName: 'openssl', requiresSudo: false },
      ],
      windows: [
        { command: 'choco install openssl -y', packageManager: 'choco', packageName: 'openssl', requiresSudo: true, notes: 'Windows 10+ includes it via PowerShell. Alternative: Download from https://slproweb.com/products/Win32OpenSSL.html' },
      ],
      wsl: [
        { command: 'sudo apt-get install -y openssl', packageManager: 'apt', packageName: 'openssl', requiresSudo: true },
      ],
    },
    fallbacks: ['curl'],
    url: 'https://www.openssl.org/',
  },
  {
    id: 'git',
    name: 'Git',
    category: 'utility',
    tags: ['vcs', 'version-control', 'clone', 'download'],
    description: 'Version control system used for cloning tool repositories and managing source code',
    details:
      'Git is a distributed version control system. In the context of security testing, ' +
      'it is essential for cloning tool repositories from GitHub, managing exploit code, ' +
      'and keeping local tool installations up-to-date.',
    detection: [
      { command: 'git --version 2>/dev/null || echo "NOT_FOUND"', expectedOutput: 'git version', description: 'Check git --version output' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y git', packageManager: 'apt', packageName: 'git', requiresSudo: true },
      ],
      macos: [
        { command: 'brew install git', packageManager: 'brew', packageName: 'git', requiresSudo: false },
      ],
      windows: [
        { command: 'choco install git -y', packageManager: 'choco', packageName: 'git', requiresSudo: true },
      ],
      wsl: [
        { command: 'sudo apt-get install -y git', packageManager: 'apt', packageName: 'git', requiresSudo: true },
      ],
    },
    fallbacks: ['curl', 'wget'],
    url: 'https://git-scm.com/',
  },
  {
    id: 'python3',
    name: 'Python 3',
    category: 'utility',
    tags: ['scripting', 'automation', 'exploit', 'pip'],
    description: 'Programming language used by most security tools for scripting and automation',
    details:
      'Python 3 is the primary scripting language used in the security community. ' +
      'Most security tools (sqlmap, theHarvester, recon-ng, impacket, etc.) are written in Python ' +
      'and require Python 3 along with pip for installing dependencies.',
    detection: [
      { command: 'python3 --version 2>/dev/null || python --version 2>/dev/null || echo "NOT_FOUND"', expectedOutput: 'Python 3', description: 'Check Python version output' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y python3 python3-pip', packageManager: 'apt', packageName: 'python3', requiresSudo: true },
      ],
      macos: [
        { command: 'brew install python', packageManager: 'brew', packageName: 'python', requiresSudo: false },
      ],
      windows: [
        { command: 'choco install python -y', packageManager: 'choco', packageName: 'python', requiresSudo: true },
      ],
      wsl: [
        { command: 'sudo apt-get install -y python3 python3-pip', packageManager: 'apt', packageName: 'python3', requiresSudo: true },
      ],
    },
    fallbacks: [],
    url: 'https://www.python.org/',
  },
  {
    id: 'go',
    name: 'Go (Golang)',
    category: 'utility',
    tags: ['programming', 'compiler', 'install-tools'],
    description: 'Programming language used by many modern security tools (gobuster, ffuf, httpx, etc.)',
    details:
      'Go is a statically typed, compiled programming language. Many modern security tools are written in Go ' +
      '(gobuster, ffuf, httpx, subfinder, amass, etc.) and can be installed via `go install`. ' +
      'Required as a prerequisite for installing Go-based tools.',
    detection: [
      { command: 'go version 2>/dev/null || echo "NOT_FOUND"', expectedOutput: 'go version', description: 'Check go version output' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y golang-go', packageManager: 'apt', packageName: 'golang-go', requiresSudo: true },
        { command: 'wget https://go.dev/dl/go1.22.0.linux-amd64.tar.gz && sudo tar -C /usr/local -xzf go1.22.0.linux-amd64.tar.gz && echo \'export PATH=$PATH:/usr/local/go/bin\' >> ~/.profile', packageManager: 'source', packageName: 'go', requiresSudo: true, notes: 'Manual install for latest version' },
      ],
      macos: [
        { command: 'brew install go', packageManager: 'brew', packageName: 'go', requiresSudo: false },
      ],
      windows: [
        { command: 'choco install golang -y', packageManager: 'choco', packageName: 'golang', requiresSudo: true },
      ],
      wsl: [
        { command: 'sudo apt-get install -y golang-go', packageManager: 'apt', packageName: 'golang-go', requiresSudo: true },
      ],
    },
    fallbacks: [],
    url: 'https://go.dev/',
  },
  {
    id: 'pip',
    name: 'Pip (Python package installer)',
    category: 'utility',
    tags: ['python', 'packages', 'install', 'dependencies'],
    description: 'Python package installer used to install Python-based security tools and dependencies',
    details:
      'pip is the standard package installer for Python. It is used to install Python-based security tools ' +
      'and their dependencies from PyPI. Most Python security tools require pip to install dependencies.',
    detection: [
      { command: 'pip3 --version 2>/dev/null || pip --version 2>/dev/null || echo "NOT_FOUND"', expectedOutput: 'pip', description: 'Check pip version output' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y python3-pip', packageManager: 'apt', packageName: 'python3-pip', requiresSudo: true },
      ],
      macos: [
        { command: 'brew install python', packageManager: 'brew', packageName: 'python', requiresSudo: false, notes: 'pip is included with Python 3' },
      ],
      windows: [
        { command: 'python -m ensurepip --upgrade', packageManager: 'python', packageName: 'pip', requiresSudo: false },
      ],
      wsl: [
        { command: 'sudo apt-get install -y python3-pip', packageManager: 'apt', packageName: 'python3-pip', requiresSudo: true },
      ],
    },
    fallbacks: [],
    url: 'https://pip.pypa.io/',
  },
  {
    id: 'node',
    name: 'Node.js',
    category: 'utility',
    tags: ['javascript', 'runtime', 'npm', 'tools'],
    description: 'JavaScript runtime for running Node.js-based security tools and scripts',
    details:
      'Node.js is a JavaScript runtime built on Chrome\'s V8 JavaScript engine. ' +
      'Some security tools are built on Node.js and require it to run. ' +
      'npm (Node Package Manager) comes with Node.js for installing packages.',
    detection: [
      { command: 'node --version 2>/dev/null || echo "NOT_FOUND"', expectedOutput: 'v', description: 'Check node version output' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y nodejs npm', packageManager: 'apt', packageName: 'nodejs', requiresSudo: true },
      ],
      macos: [
        { command: 'brew install node', packageManager: 'brew', packageName: 'node', requiresSudo: false },
      ],
      windows: [
        { command: 'choco install nodejs -y', packageManager: 'choco', packageName: 'nodejs', requiresSudo: true },
      ],
      wsl: [
        { command: 'sudo apt-get install -y nodejs npm', packageManager: 'apt', packageName: 'nodejs', requiresSudo: true },
      ],
    },
    fallbacks: [],
    url: 'https://nodejs.org/',
  },
  {
    id: 'ping',
    name: 'Ping',
    category: 'utility',
    tags: ['icmp', 'connectivity', 'host-discovery'],
    description: 'Basic ICMP echo tool for testing connectivity to hosts',
    details:
      'Ping is a basic network utility used to test the reachability of a host on an Internet Protocol (IP) network. ' +
      'It measures the round-trip time and packet loss. Available on virtually every operating system.',
    detection: [
      { command: 'ping -c 1 127.0.0.1 2>&1 | head -3 || ping -n 1 127.0.0.1 2>nul || echo "NOT_FOUND"', description: 'Check if ping works with localhost' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y iputils-ping', packageManager: 'apt', packageName: 'iputils-ping', requiresSudo: true },
      ],
      macos: [],
      windows: [],
      wsl: [
        { command: 'sudo apt-get install -y iputils-ping', packageManager: 'apt', packageName: 'iputils-ping', requiresSudo: true },
      ],
    },
    fallbacks: ['fping', 'netcat'],
    url: '',
  },
  {
    id: 'chisel',
    name: 'Chisel',
    category: 'utility',
    tags: ['tunneling', 'proxy', 'pivoting', 'http', 'socks'],
    description: 'Fast TCP/UDP tunnel over HTTP for network pivoting and reverse connections',
    details:
      'Chisel is a fast TCP/UDP tunnel, transported over HTTP, secured via SSH. ' +
      'It is a single binary that can be used on both client and server sides. ' +
      'Excellent for network pivoting during pentests — it can create reverse tunnels, ' +
      'SOCKS proxies, and port forwards without needing SSH. ' +
      'It uses the Go net/http library for transport and provides encrypted connections.',
    detection: [
      { command: 'chisel --version 2>/dev/null || echo "NOT_FOUND"', description: 'Check chisel version output' },
    ],
    install: {
      linux: [
        { command: 'go install github.com/jpillora/chisel@latest', packageManager: 'go', packageName: 'chisel', requiresSudo: false, notes: 'Requires Go installed' },
        { command: 'wget -O /tmp/chisel.gz https://github.com/jpillora/chisel/releases/latest/download/chisel_linux_amd64.gz && gunzip /tmp/chisel.gz && chmod +x /tmp/chisel && sudo mv /tmp/chisel /usr/local/bin/chisel', packageManager: 'wget', packageName: 'chisel', requiresSudo: true, notes: 'Static binary download' },
      ],
      macos: [
        { command: 'brew install chisel', packageManager: 'brew', packageName: 'chisel', requiresSudo: false },
      ],
      windows: [
        { command: 'wget -O chisel.exe https://github.com/jpillora/chisel/releases/latest/download/chisel_windows_amd64.exe', packageManager: 'wget', packageName: 'chisel', requiresSudo: false, notes: 'Static binary download' },
      ],
      wsl: [
        { command: 'go install github.com/jpillora/chisel@latest', packageManager: 'go', packageName: 'chisel', requiresSudo: false },
      ],
    },
    fallbacks: ['ligolo-ng', 'ping'],
    url: 'https://github.com/jpillora/chisel',
  },
  {
    id: 'ligolo-ng',
    name: 'Ligolo-ng',
    category: 'utility',
    tags: ['tunneling', 'pivoting', 'proxy', 'ng', 'reverse'],
    description: 'Simple, lightweight tunneling/pivoting tool for establishing encrypted reverse tunnels',
    details:
      'Ligolo-ng is a simple, lightweight and fast tool for establishing encrypted tunnels ' +
      '(reverse/bind) from multiple network interfaces. It uses TUN interfaces on both ends ' +
      'to create a full network bridge, making it more capable than traditional TCP forwarders. ' +
      'It supports multi-platform usage and is ideal for network pivoting during penetration tests.',
    detection: [
      { command: 'ligolo-ng --version 2>/dev/null || ligolo-ng -help 2>&1 | head -3 || echo "NOT_FOUND"', description: 'Check ligolo-ng version or help output' },
    ],
    install: {
      linux: [
        { command: 'go install github.com/nicocha30/ligolo-ng/cmd/ligolo-ng@latest', packageManager: 'go', packageName: 'ligolo-ng', requiresSudo: false, notes: 'Requires Go installed. Also need proxy binary: go install github.com/nicocha30/ligolo-ng/cmd/proxy@latest' },
        { command: 'wget https://github.com/nicocha30/ligolo-ng/releases/latest/download/ligolo-ng_linux_amd64.tar.gz -O /tmp/ligolo-ng.tar.gz && tar -xzf /tmp/ligolo-ng.tar.gz -C /tmp && sudo mv /tmp/ligolo-ng /usr/local/bin/ && sudo mv /tmp/proxy /usr/local/bin/', packageManager: 'wget', packageName: 'ligolo-ng', requiresSudo: true, notes: 'Static binary download' },
      ],
      macos: [
        { command: 'brew install ligolo-ng', packageManager: 'brew', packageName: 'ligolo-ng', requiresSudo: false },
      ],
      windows: [],
      wsl: [
        { command: 'go install github.com/nicocha30/ligolo-ng/cmd/ligolo-ng@latest', packageManager: 'go', packageName: 'ligolo-ng', requiresSudo: false },
      ],
    },
    fallbacks: ['chisel', 'ping'],
    url: 'https://github.com/nicocha30/ligolo-ng',
  },
  {
    id: 'powershell',
    name: 'PowerShell',
    category: 'utility',
    tags: ['windows', 'scripting', 'automation', 'cmdlets'],
    description: 'Windows task automation and configuration management framework',
    details:
      'PowerShell is a task automation and configuration management program from Microsoft, ' +
      'consisting of a command-line shell and the associated scripting language. ' +
      'On Windows, many system administration tasks and network operations can be done via PowerShell cmdlets. ' +
      'Cmdlets include Test-NetConnection, Invoke-WebRequest, Get-Process, and many more.',
    detection: [
      { command: 'pwsh --version 2>/dev/null || powershell --version 2>/dev/null || powershell.exe -Command "$PSVersionTable.PSVersion" 2>nul || echo "NOT_FOUND"', description: 'Check PowerShell version' },
    ],
    install: {
      linux: [
        { command: 'sudo apt-get install -y powershell', packageManager: 'apt', packageName: 'powershell', requiresSudo: true },
      ],
      macos: [
        { command: 'brew install powershell', packageManager: 'brew', packageName: 'powershell', requiresSudo: false },
      ],
      windows: [],
      wsl: [
        { command: 'sudo apt-get install -y powershell', packageManager: 'apt', packageName: 'powershell', requiresSudo: true },
      ],
    },
    fallbacks: ['curl'],
    url: 'https://learn.microsoft.com/en-us/powershell/',
  },

  // ──────────────────────────────────────
  // Windows-Specific Tools
  // ──────────────────────────────────────
  {
    id: 'netsh',
    name: 'Netsh',
    category: 'utility',
    tags: ['windows', 'network', 'wlan', 'firewall'],
    description: 'Windows network configuration utility for WLAN, firewall, and interface management',
    details:
      'Netsh is a command-line scripting utility that allows you to display or modify the network configuration ' +
      'of a computer that is currently running. Essential for WiFi scanning (' +
      '`netsh wlan show networks mode=bssid`) and firewall configuration on Windows.',
    detection: [
      { command: 'netsh version 2>&1 | head -3 || netsh 2>&1 | head -3 || echo "NOT_FOUND"', description: 'Check netsh availability' },
    ],
    install: {
      linux: [],
      macos: [],
      windows: [],
      wsl: [],
    },
    fallbacks: ['powershell', 'ping'],
    url: 'https://learn.microsoft.com/en-us/windows-server/networking/technologies/netsh/netsh-contexts',
  },
];

// ─── Lookup Structures ───

/** Map for O(1) tool lookup by ID */
const toolMap = new Map<string, ToolEntry>();
/** Map for looking up tools by category */
const categoryMap = new Map<ToolCategory, ToolEntry[]>();

// Build lookup maps
for (const tool of TOOLS) {
  toolMap.set(tool.id, tool);
  const cat = tool.category;
  if (!categoryMap.has(cat)) categoryMap.set(cat, []);
  categoryMap.get(cat)!.push(tool);
}

// ─── Public Query API ───

/**
 * Get a tool by its unique ID (e.g., "nmap", "hashcat", "gobuster")
 */
export function getTool(id: string): ToolEntry | undefined {
  return toolMap.get(id);
}

/**
 * Get all tools in a given category
 */
export function getToolsByCategory(category: ToolCategory): ToolEntry[] {
  return categoryMap.get(category) ?? [];
}

/**
 * Search tools by name, description, or tags.
 * Case-insensitive substring matching.
 */
export function searchTools(query: string): ToolEntry[] {
  const q = query.toLowerCase().trim();
  if (!q) return [...TOOLS];

  return TOOLS.filter((tool) => {
    if (tool.id.includes(q)) return true;
    if (tool.name.toLowerCase().includes(q)) return true;
    if (tool.description.toLowerCase().includes(q)) return true;
    if (tool.tags.some((t) => t.includes(q))) return true;
    if (tool.details?.toLowerCase().includes(q)) return true;
    return false;
  });
}

/**
 * Get all registered tools (full list)
 */
export function getAllTools(): ToolEntry[] {
  return [...TOOLS];
}

/**
 * Get all tool categories with counts
 */
export function getToolCategories(): Array<{ category: ToolCategory; label: string; count: number }> {
  return Array.from(categoryMap.entries()).map(([cat, tools]) => ({
    category: cat,
    label: CATEGORY_LABELS[cat] ?? cat,
    count: tools.length,
  }));
}

/**
 * Get fallback tool entries for a given tool
 * Returns tool entries for the fallback IDs (if they exist in the library)
 */
export function getFallbacks(toolId: string): ToolEntry[] {
  const tool = getTool(toolId);
  if (!tool) return [];
  return tool.fallbacks
    .map((id) => getTool(id))
    .filter((t): t is ToolEntry => t !== undefined);
}

/**
 * Get install instructions for a tool on a given platform.
 * Returns the recommended install command(s) for the platform.
 */
export function getInstallInstructions(toolId: string, platform: Platform): ToolInstall[] {
  const tool = getTool(toolId);
  if (!tool) return [];

  // Try exact platform match first
  const platformInstalls = tool.install[platform];
  if (platformInstalls && platformInstalls.length > 0) return platformInstalls;

  // Fallback: if on WSL, try linux installs
  if (platform === 'wsl') {
    const linuxInstalls = tool.install['linux'];
    if (linuxInstalls) return linuxInstalls;
  }

  return [];
}

/**
 * Get a human-readable summary of install options for a tool
 */
export function getInstallSummary(toolId: string): string {
  const tool = getTool(toolId);
  if (!tool) return `"${toolId}" is not in the tool library.`;

  const parts: string[] = [`## ${tool.name}`, '', tool.description, ''];

  const platforms: Platform[] = ['linux', 'macos', 'windows', 'wsl'];
  for (const platform of platforms) {
    const installs = tool.install[platform];
    if (installs && installs.length > 0) {
      parts.push(`### ${platform.charAt(0).toUpperCase() + platform.slice(1)}`);
      for (const inst of installs) {
        const prefix = inst.requiresSudo ? '  `sudo`' : '  `    `';
        parts.push(`${prefix} ${inst.command}`);
        if (inst.notes) parts.push(`  *${inst.notes}*`);
      }
      parts.push('');
    }
  }

  if (tool.fallbacks.length > 0) {
    parts.push(`**Fallbacks:** ${tool.fallbacks.map((f) => `\`${f}\``).join(', ')}`);
  }

  if (tool.url) {
    parts.push(`**Website:** ${tool.url}`);
  }

  return parts.join('\n');
}

/**
 * Detect the current platform from shell info or navigator.
 */
export function detectPlatform(): Platform {
  // Try to detect from navigator (browser context)
  if (typeof navigator !== 'undefined') {
    const ua = navigator.userAgent.toLowerCase();
    if (ua.includes('win')) return 'windows';
    if (ua.includes('mac')) return 'macos';
    if (ua.includes('linux')) {
      // Heuristic: userAgent alone can't detect WSL, default to linux
      return 'linux';
    }
  }
  return 'linux'; // default assumption
}



/**
 * Detect whether a tool is installed by running its detection command.
 * Returns true if the tool appears to be installed.
 *
 * IMPORTANT: Requires the shell server to be connected.
 */
export async function detectToolInstalled(toolId: string): Promise<{ installed: boolean; method: string } | null> {
  const tool = getTool(toolId);
  if (!tool) return null;

  if (!isShellServerConnected()) {
    return null; // Cannot detect without shell server
  }

  for (const detection of tool.detection) {
    try {
      const result = await shellExec(detection.command);
      const stdout = result.stdout?.trim() || '';
      const stderr = result.stderr?.trim() || '';

      // If exit code is 0 and stdout doesn't contain "NOT_FOUND", it's installed
      if (result.exitCode === 0 && stdout !== 'NOT_FOUND' && !stdout.includes('command not found') && !stderr.includes('not found')) {
        // If there's an expected output, verify it matches
        if (detection.expectedOutput) {
          if (stdout.includes(detection.expectedOutput) || stderr.includes(detection.expectedOutput)) {
            return { installed: true, method: detection.description };
          }
          continue; // Try next detection method
        }
        return { installed: true, method: detection.description };
      }
    } catch {
      // If we can't run the detection command, try the next method
      continue;
    }
  }

  return { installed: false, method: 'All detection methods failed' };
}

/**
 * Batch detect multiple tools at once.
 * Returns a map of tool ID → installation status.
 */
export async function detectMultipleTools(toolIds: string[]): Promise<Map<string, { installed: boolean; method: string } | null>> {
  const results = new Map<string, { installed: boolean; method: string } | null>();
  for (const id of toolIds) {
    results.set(id, await detectToolInstalled(id));
  }
  return results;
}

/**
 * Get all recommended tools for a specific security task.
 * Returns tool entries ordered by recommendation priority.
 */
export function getRecommendedToolsForTask(task: string): ToolEntry[] {
  const taskLower = task.toLowerCase();

  // Map common tasks to tool IDs
  const taskToolMap: Record<string, string[]> = {
    'port-scan': ['nmap', 'masscan', 'netcat'],
    'port scan': ['nmap', 'masscan', 'netcat'],
    'service-enum': ['nmap', 'netcat'],
    'directory-enum': ['gobuster', 'ffuf', 'dirb'],
    'directory enumeration': ['gobuster', 'ffuf', 'dirb'],
    'subdomain-enum': ['subfinder', 'amass', 'dnsrecon'],
    'subdomain enumeration': ['subfinder', 'amass', 'dnsrecon'],
    'dns-enum': ['dnsrecon', 'dnsenum', 'subfinder'],
    'dns enumeration': ['dnsrecon', 'dnsenum', 'subfinder'],
    'web-recon': ['curl', 'whatweb', 'httpx', 'nikto'],
    'web scan': ['nikto', 'sqlmap', 'gobuster', 'ffuf', 'whatweb'],
    'hash-crack': ['hashcat', 'john'],
    'hash crack': ['hashcat', 'john'],
    'password-crack': ['hashcat', 'john', 'hydra'],
    'password crack': ['hashcat', 'john', 'hydra'],
    'brute-force': ['hydra', 'medusa', 'hashcat'],
    'brute force': ['hydra', 'medusa', 'hashcat'],
    'wifi-audit': ['aircrack-ng', 'reaver', 'wash'],
    'wifi audit': ['aircrack-ng', 'reaver', 'wash'],
    'osint': ['theharvester', 'recon-ng', 'subfinder', 'amass'],
    'exploit-search': ['searchsploit', 'metasploit'],
    'exploit search': ['searchsploit', 'metasploit'],
    'packet-capture': ['tcpdump', 'tshark'],
    'packet capture': ['tcpdump', 'tshark'],
    'ssl-check': ['openssl', 'curl'],
    'ssl check': ['openssl', 'curl'],
    'host-discovery': ['fping', 'nmap', 'ping'],
    'host discovery': ['fping', 'nmap', 'ping'],
    'fuzzing': ['ffuf', 'gobuster'],
    'sql-injection': ['sqlmap', 'curl'],
    'sql injection': ['sqlmap', 'curl'],
    'tech-detect': ['whatweb', 'curl', 'httpx'],
    'tech detect': ['whatweb', 'curl', 'httpx'],
    'web-fingerprint': ['whatweb', 'curl', 'httpx'],
    'recon': ['theharvester', 'recon-ng', 'subfinder', 'amass', 'dnsrecon', 'whatweb'],

    // New tools
    'ad-enum': ['impacket', 'bloodhound', 'certipy', 'evil-winrm'],
    'ad enumeration': ['impacket', 'bloodhound', 'certipy', 'evil-winrm'],
    'active-directory': ['impacket', 'bloodhound', 'certipy', 'responder', 'evil-winrm'],
    'lateral-movement': ['impacket', 'evil-winrm', 'chisel', 'metasploit'],
    'lateral movement': ['impacket', 'evil-winrm', 'chisel', 'metasploit'],
    'privilege-escalation': ['linpeas', 'winpeas', 'bloodhound'],
    'privilege escalation': ['linpeas', 'winpeas', 'bloodhound'],
    'mitm': ['bettercap', 'responder', 'nmap'],
    'pivot': ['chisel', 'ligolo-ng', 'ssh'],
    'pivoting': ['chisel', 'ligolo-ng', 'ssh'],
    'tunnel': ['chisel', 'ligolo-ng', 'ssh'],
    'tunneling': ['chisel', 'ligolo-ng', 'ssh'],
    'certificate-abuse': ['certipy', 'bloodhound'],
    'certificate abuse': ['certipy', 'bloodhound'],
    'adcs': ['certipy', 'bloodhound'],
    'smb': ['impacket', 'responder', 'nmap'],
    'winrm': ['evil-winrm', 'impacket'],
    'llmnr-poison': ['responder', 'bettercap'],
    'nmap-auto': ['nmap-automate', 'nmap'],
    'auto-scan': ['nmap-automate', 'nmap'],
    'winpe': ['winpeas', 'bloodhound'],
    'linpe': ['linpeas'],
    'kerberos': ['impacket', 'bloodhound', 'certipy'],
  };

  const toolIds = taskToolMap[taskLower] ?? [];
  return toolIds.map((id) => getTool(id)).filter((t): t is ToolEntry => t !== undefined);
}

/**
 * Get a summarized markdown string of available tools grouped by category.
 * Useful for AI system prompts.
 */
export function getToolLibrarySummary(): string {
  const categories = getToolCategories();
  const parts: string[] = ['## Security Tool Library', '', 'Available tools by category:', ''];

  for (const { category, label, count } of categories) {
    const tools = getToolsByCategory(category);
    parts.push(`### ${label} (${count} tools)`);
    for (const tool of tools) {
      const fallbackStr = tool.fallbacks.length > 0
        ? ` — fallback: ${tool.fallbacks.join(', ')}`
        : '';
      parts.push(`- **${tool.name}** (\`${tool.id}\`): ${tool.description}${fallbackStr}`);
    }
    parts.push('');
  }

  return parts.join('\n');
}
