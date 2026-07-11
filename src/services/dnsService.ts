/**
 * dnsService.ts — DNS Lookup via Puter net.fetch
 *
 * Performs DNS record lookups using puter.net.fetch to query Google's
 * DNS-over-HTTPS API (dns.google/resolve). No backend server needed.
 *
 * All networking is proxied through Puter's infrastructure via puter.net.fetch,
 * which provides CORS-free HTTP fetching through the WISP protocol.
 */

import { getPuter, isPuterReady } from './puter';

/** Supported DNS record types */
export type DnsRecordType =
  | 'A' | 'AAAA' | 'ANY' | 'CNAME' | 'MX' | 'NS' | 'PTR'
  | 'SOA' | 'SRV' | 'TXT' | 'CAA' | 'NAPTR';

export interface DnsRecord {
  value?: string;
  priority?: number;
  exchange?: string;
  weight?: number;
  port?: number;
  name?: string;
  nsname?: string;
  hostmaster?: string;
  serial?: number;
  refresh?: number;
  retry?: number;
  expire?: number;
  minttl?: number;
  critical?: number;
  property?: string;
  order?: number;
  preference?: number;
  flags?: string;
  service?: string;
  regexp?: string;
  replacement?: string;
}

export interface DnsResult {
  success: boolean;
  hostname: string;
  type: DnsRecordType;
  records: (string | DnsRecord)[];
  count: number;
  error?: string;
  timestamp: string;
}

/** Map DNS record types to Google DNS API type numbers */
const DNS_TYPE_MAP: Record<string, number> = {
  A: 1, AAAA: 28, ANY: 255, CNAME: 5, MX: 15, NS: 2,
  PTR: 12, SOA: 6, SRV: 33, TXT: 16, CAA: 257, NAPTR: 35,
};

const RECORD_TYPE_LABELS: Record<string, string> = {
  A: 'IPv4 Address', AAAA: 'IPv6 Address', ANY: 'All Records',
  CNAME: 'Canonical Name', MX: 'Mail Exchange', NS: 'Name Server',
  PTR: 'Pointer (Reverse DNS)', SOA: 'Start of Authority',
  SRV: 'Service Record', TXT: 'Text Record',
  CAA: 'Certification Authority Authorization',
  NAPTR: 'Naming Authority Pointer',
};

/**
 * Perform a DNS lookup using Google DNS-over-HTTPS via puter.net.fetch.
 */
export async function dnsLookup(
  hostname: string,
  type: DnsRecordType = 'A',
): Promise<DnsResult> {
  const trimmed = hostname.trim();

  if (!trimmed) {
    return {
      success: false,
      hostname: '',
      type,
      records: [],
      count: 0,
      error: 'No hostname provided.',
      timestamp: new Date().toISOString(),
    };
  }

  const dnsType = DNS_TYPE_MAP[type] || 1;
  const url = `https://dns.google/resolve?name=${encodeURIComponent(trimmed)}&type=${dnsType}`;

  try {
    let response: Response;

    if (isPuterReady()) {
      const puter = getPuter();
      if (puter.net && typeof puter.net.fetch === 'function') {
        response = await puter.net.fetch(url, {
          method: 'GET',
          headers: { 'Accept': 'application/dns-json' },
          signal: AbortSignal.timeout(15000),
        });
      } else {
        response = await fetch(url, { signal: AbortSignal.timeout(15000) });
      }
    } else {
      response = await fetch(url, { signal: AbortSignal.timeout(15000) });
    }

    if (!response.ok) {
      return {
        success: false,
        hostname: trimmed,
        type,
        records: [],
        count: 0,
        error: `DNS lookup failed (HTTP ${response.status})`,
        timestamp: new Date().toISOString(),
      };
    }

    const data = await response.json();

    // Parse Google DNS response into our format
    const records: (string | DnsRecord)[] = [];

    if (data.Answer && Array.isArray(data.Answer)) {
      for (const ans of data.Answer) {
        records.push(parseDnsAnswer(ans, type));
      }
    }

    return {
      success: true,
      hostname: trimmed,
      type,
      records,
      count: records.length,
      timestamp: new Date().toISOString(),
    };
  } catch (err: any) {
    if (err.name === 'TimeoutError' || err.name === 'AbortError') {
      return {
        success: false,
        hostname: trimmed,
        type,
        records: [],
        count: 0,
        error: 'DNS lookup timed out after 15 seconds.',
        timestamp: new Date().toISOString(),
      };
    }
    return {
      success: false,
      hostname: trimmed,
      type,
      records: [],
      count: 0,
      error: `DNS lookup failed: ${err.message || String(err)}`,
      timestamp: new Date().toISOString(),
    };
  }
}

/** Parse a DNS answer from Google DNS JSON into our record format */
function parseDnsAnswer(ans: any, type: DnsRecordType): string | DnsRecord {
  const data = ans.data || '';

  switch (type) {
    case 'A':
    case 'AAAA':
    case 'CNAME':
    case 'NS':
    case 'PTR':
      return data;

    case 'MX': {
      const match = data.match(/(\d+)\s+(\S+)/);
      return {
        priority: match ? parseInt(match[1]) : 0,
        exchange: match ? match[2] : data,
      };
    }

    case 'TXT':
      // TXT records from Google DNS have quoted strings
      return data.replace(/"/g, '');

    case 'SOA': {
      // SOA format: "ns1.example.com hostmaster.example.com 2024010100 3600 900 1209600 86400"
      const parts = data.split(/\s+/);
      return {
        nsname: parts[0] || '',
        hostmaster: parts[1] || '',
        serial: parseInt(parts[2]) || 0,
        refresh: parseInt(parts[3]) || 0,
        retry: parseInt(parts[4]) || 0,
        expire: parseInt(parts[5]) || 0,
        minttl: parseInt(parts[6]) || 0,
      };
    }

    case 'SRV': {
      // SRV format: "0 5 80 svr.example.com"
      const srvParts = data.split(/\s+/);
      return {
        priority: parseInt(srvParts[0]) || 0,
        weight: parseInt(srvParts[1]) || 0,
        port: parseInt(srvParts[2]) || 0,
        name: srvParts.slice(3).join(' ') || '',
      };
    }

    case 'CAA': {
      // CAA format: "0 issue \"letsencrypt.org\""
      const caaMatch = data.match(/(\d+)\s+(\w+)\s+"([^"]+)"/);
      return {
        critical: caaMatch ? parseInt(caaMatch[1]) : 0,
        property: caaMatch ? caaMatch[2] : '',
        value: caaMatch ? caaMatch[3] : data,
      };
    }

    default:
      return data;
  }
}

/**
 * Format DNS lookup result as a readable Markdown string.
 */
export function formatDnsResult(result: DnsResult): string {
  const lines: string[] = [];

  if (!result.success) {
    lines.push(`❌ **DNS lookup failed**`);
    if (result.error) lines.push(`\n${result.error}`);
    return lines.join('\n');
  }

  const typeLabel = RECORD_TYPE_LABELS[result.type] || result.type;
  lines.push(`## DNS Lookup: \`${result.hostname}\``);
  lines.push('');
  lines.push(`**Query type:** ${result.type} (${typeLabel})`);
  lines.push(`**Records found:** ${result.count}`);
  lines.push('');

  if (result.count === 0) {
    lines.push(`No ${result.type} records found for \`${result.hostname}\`.`);
    return lines.join('\n');
  }

  lines.push('### Records');
  lines.push('');

  for (let i = 0; i < result.records.length; i++) {
    const record = result.records[i];

    if (typeof record === 'string') {
      lines.push(`${i + 1}. \`${record}\``);
    } else if (record && typeof record === 'object') {
      const r = record as DnsRecord;

      if ('exchange' in r && r.exchange) {
        lines.push(`${i + 1}. **Priority:** ${r.priority} | **Mail server:** \`${r.exchange}\``);
      } else if ('nsname' in r && r.nsname) {
        lines.push(`${i + 1}. **Primary NS:** \`${r.nsname}\``);
        lines.push(`   **Hostmaster:** \`${r.hostmaster}\``);
        lines.push(`   **Serial:** ${r.serial} | **Refresh:** ${r.refresh}s | **Retry:** ${r.retry}s | **Expire:** ${r.expire}s | **Min TTL:** ${r.minttl}s`);
      } else if ('port' in r && r.port) {
        lines.push(`${i + 1}. **Priority:** ${r.priority} | **Weight:** ${r.weight} | **Port:** ${r.port} | **Target:** \`${r.name}\``);
      } else if ('property' in r && r.property) {
        lines.push(`${i + 1}. **Flag:** ${r.critical} | **Tag:** ${r.property} | **Value:** \`${r.value}\``);
      } else if ('flags' in r && r.flags) {
        lines.push(`${i + 1}. **Order:** ${r.order} | **Pref:** ${r.preference} | **Flags:** ${r.flags} | **Service:** ${r.service} | **Replacement:** \`${r.replacement}\``);
      } else if ('value' in r && r.value) {
        lines.push(`${i + 1}. \`${r.value}\``);
      }
    }
  }

  lines.push('');
  lines.push(`> Lookup performed at ${new Date(result.timestamp).toLocaleString()}`);
  lines.push(`> Via Google DNS-over-HTTPS through Puter.net`);

  return lines.join('\n');
}

export const DNS_RECORD_TYPES: { value: DnsRecordType; label: string; description: string }[] = [
  { value: 'A', label: 'A', description: 'IPv4 address records' },
  { value: 'AAAA', label: 'AAAA', description: 'IPv6 address records' },
  { value: 'CNAME', label: 'CNAME', description: 'Canonical name / alias records' },
  { value: 'MX', label: 'MX', description: 'Mail exchange records (with priority)' },
  { value: 'NS', label: 'NS', description: 'Name server records' },
  { value: 'TXT', label: 'TXT', description: 'Text records (SPF, DKIM, verification)' },
  { value: 'SOA', label: 'SOA', description: 'Start of authority records' },
  { value: 'SRV', label: 'SRV', description: 'Service location records' },
  { value: 'CAA', label: 'CAA', description: 'Certification authority authorization' },
  { value: 'NAPTR', label: 'NAPTR', description: 'Naming authority pointer records' },
  { value: 'PTR', label: 'PTR', description: 'Reverse DNS pointer records' },
  { value: 'ANY', label: 'ANY', description: 'All available record types' },
];
