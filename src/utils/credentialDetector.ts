/**
 * credentialDetector.ts — Scans AI response text for password/credential patterns
 * and fires toast notifications when credentials are detected.
 *
 * Matches output formats from security skills:
 *   - /wifihack: "✅ WiFi password found!" + "Password: ..." + "WiFi Name: ..."
 *   - /crack:    "🔑 CRACK RESULTS" + "Password: ..." (not N/A)
 *   - /recon:    "🔍 RECON RESULTS" with notable findings containing keys/secrets
 *   - Generic:   "Password:" lines, "credentials:" lines, "🔑" key emoji signals
 */

export interface DetectedCredential {
  /** Short label: 'wifi_password' | 'cracked_password' | 'credential' */
  type: string;
  /** The credential value or a brief summary */
  value: string;
  /** Optional context like SSID, username, service name */
  context?: string;
}

// ─── Detection Patterns ───

/** Regex patterns that detect credential lines in AI output */
const CREDENTIAL_PATTERNS: { type: string; regex: RegExp; extract: (match: RegExpExecArray) => DetectedCredential }[] = [
  // /wifihack format: ✅ WiFi password found! + Password: xxx + WiFi Name: yyy
  {
    type: 'wifi_password',
    regex: /✅\s*WiFi password found![\s\S]*?Password:\s*(\S+)[\s\S]*?WiFi Name:\s*(.+?)(?:\n|$)/i,
    extract: (match) => ({
      type: 'wifi_password',
      value: match[1],
      context: match[2]?.trim() ? `WiFi: ${match[2].trim()}` : undefined,
    }),
  },
  // /crack format: 🔑 CRACK RESULTS + Password: xxx (not N/A)
  {
    type: 'cracked_password',
    regex: /🔑\s*CRACK RESULTS[\s\S]*?Password:\s*(\S+)/i,
    extract: (match) => {
      const pw = match[1];
      if (/^(?:N\/A|n\/a|none|None|-|not found)$/.test(pw)) {
        return null as unknown as DetectedCredential; // filtered below
      }
      return { type: 'cracked_password', value: pw };
    },
  },
  // Generic: "Password:" line where the value is not N/A/empty
  {
    type: 'credential',
    regex: /Password:\s*(\S{4,})/g,
    extract: (match) => {
      const pw = match[1];
      if (/^(?:N\/A|n\/a|none|None|-|not found|unknown|Not applicable)$/i.test(pw)) {
        return null as unknown as DetectedCredential;
      }
      return { type: 'credential', value: pw };
    },
  },
  // Generic: "credentials:" or "Credential:" line with a value
  {
    type: 'credential',
    regex: /(?:Credentials?|API Key|Secret|Token):\s*(\S{8,})/gi,
    extract: (match) => ({
      type: 'credential',
      value: match[1],
      context: match[0].split(':')[0].trim(),
    }),
  },
  // 🔑 emoji signal followed by found/discovered text
  {
    type: 'credential',
    regex: /🔑\s*.{0,40}(?:found|discovered|captured|cracked|obtained)/i,
    extract: () => ({
      type: 'credential',
      value: 'Credentials detected',
    }),
  },
];

// ─── State ───

/** Set of credential hashes already notified to avoid duplicate toasts */
const notifiedCredentials = new Set<string>();

/** Generate a stable hash for a credential to track uniqueness */
function credentialHash(dc: DetectedCredential): string {
  return `${dc.type}::${dc.value}::${dc.context || ''}`;
}

/** Reset notification state (called on new conversation / clear) */
export function resetCredentialNotifications(): void {
  notifiedCredentials.clear();
}

// ─── Detection ───

/**
 * Scan response text for credential patterns.
 * Returns newly detected credentials that haven't been notified yet.
 * Should be called on each streaming chunk update.
 */
export function detectCredentials(text: string): DetectedCredential[] {
  const detected: DetectedCredential[] = [];

  for (const pattern of CREDENTIAL_PATTERNS) {
    // Reset regex lastIndex for global patterns
    pattern.regex.lastIndex = 0;

    let match: RegExpExecArray | null;
    while ((match = pattern.regex.exec(text)) !== null) {
      try {
        const cred = pattern.extract(match);
        if (!cred) continue; // filtered (e.g. N/A password)

        const hash = credentialHash(cred);
        if (!notifiedCredentials.has(hash)) {
          notifiedCredentials.add(hash);
          detected.push(cred);
        }
      } catch {
        // skip invalid matches
        continue;
      }
    }
  }

  return detected;
}
