/**
 * whoisService.ts — WHOIS Lookup via Puter net.fetch
 *
 * Performs WHOIS lookups using puter.net.fetch to query free WHOIS APIs.
 * No backend server is needed — all networking goes through Puter's
 * infrastructure via puter.net.fetch (WISP protocol), providing CORS-free
 * HTTP fetching.
 */

import { getPuter, isPuterReady } from './puter';

export interface WhoisResult {
  success: boolean;
  domain: string;
  raw: string;
  summary?: WhoisSummary;
  error?: string;
  timestamp: string;
}

export interface WhoisSummary {
  domainName?: string;
  registrar?: string;
  creationDate?: string;
  expirationDate?: string;
  updatedDate?: string;
  nameServers?: string[];
  registrantName?: string;
  registrantOrganization?: string;
  registrantEmail?: string;
  adminEmail?: string;
  techEmail?: string;
  status?: string[];
}

/**
 * Perform a WHOIS lookup using a free WHOIS API via puter.net.fetch.
 * Uses whois.freeaiapi.com as the primary source (free, no key needed).
 */
export async function whoisLookup(domain: string): Promise<WhoisResult> {
  const trimmed = domain.trim();

  if (!trimmed) {
    return {
      success: false,
      domain: '',
      raw: '',
      error: 'No domain provided.',
      timestamp: new Date().toISOString(),
    };
  }

  // Basic validation
  const domainRegex = /^[a-zA-Z0-9][a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

  try {
    const url = `https://whois.freeaiapi.com/?domain=${encodeURIComponent(trimmed)}`;

    let response: Response;

    if (isPuterReady()) {
      const puter = getPuter();
      if (puter.net && typeof puter.net.fetch === 'function') {
        response = await puter.net.fetch(url, {
          method: 'GET',
          headers: { 'Accept': 'application/json' },
          signal: AbortSignal.timeout(15000),
        });
      } else {
        response = await fetch(url, { signal: AbortSignal.timeout(15000) });
      }
    } else {
      response = await fetch(url, { signal: AbortSignal.timeout(15000) });
    }

    if (!response.ok) {
      // Fallback: try direct browser fetch (may have CORS issues but worth trying)
      try {
        response = await fetch(url, { signal: AbortSignal.timeout(15000) });
      } catch {
        return {
          success: false,
          domain: trimmed,
          raw: '',
          error: `WHOIS lookup failed (HTTP ${response.status}). The free WHOIS API may be unavailable.`,
          timestamp: new Date().toISOString(),
        };
      }
    }

    const body = await response.text();
    let data: any;

    try {
      data = JSON.parse(body);
    } catch {
      return {
        success: false,
        domain: trimmed,
        raw: body.slice(0, 5000),
        error: 'Failed to parse WHOIS response.',
        timestamp: new Date().toISOString(),
      };
    }

    const rawText = JSON.stringify(data, null, 2);

    const result: WhoisResult = {
      success: true,
      domain: trimmed,
      raw: rawText,
      summary: parseWhoisData(data),
      timestamp: new Date().toISOString(),
    };

    return result;
  } catch (err: any) {
    if (err.name === 'TimeoutError' || err.name === 'AbortError') {
      return {
        success: false,
        domain: trimmed,
        raw: '',
        error: 'WHOIS lookup timed out after 15 seconds.',
        timestamp: new Date().toISOString(),
      };
    }

    return {
      success: false,
      domain: trimmed,
      raw: '',
      error: `WHOIS lookup failed: ${err.message || String(err)}`,
      timestamp: new Date().toISOString(),
    };
  }
}

/**
 * Parse WHOIS JSON data into a structured summary.
 * Handles multiple response formats from different WHOIS APIs.
 */
function parseWhoisData(data: any): WhoisSummary | undefined {
  if (!data) return undefined;

  const summary: WhoisSummary = {};

  // Handle whois.freeaiapi.com format
  if (data.domain) summary.domainName = data.domain;
  if (data.registrar) summary.registrar = data.registrar;
  if (data.creationDate) summary.creationDate = data.creationDate;
  if (data.expirationDate) summary.expirationDate = data.expirationDate;
  if (data.updatedDate) summary.updatedDate = data.updatedDate;

  if (data.nameServers && Array.isArray(data.nameServers)) {
    summary.nameServers = data.nameServers;
  } else if (data.nameservers && Array.isArray(data.nameservers)) {
    summary.nameServers = data.nameservers;
  }

  if (data.registrant?.name || data.registrantName) {
    summary.registrantName = data.registrant?.name || data.registrantName;
  }
  if (data.registrant?.organization || data.registrantOrganization) {
    summary.registrantOrganization = data.registrant?.organization || data.registrantOrganization;
  }
  if (data.registrant?.email || data.registrantEmail) {
    summary.registrantEmail = data.registrant?.email || data.registrantEmail;
  }
  if (data.admin?.email || data.adminEmail) {
    summary.adminEmail = data.admin?.email || data.adminEmail;
  }
  if (data.tech?.email || data.techEmail) {
    summary.techEmail = data.tech?.email || data.techEmail;
  }

  if (data.status) {
    summary.status = Array.isArray(data.status) ? data.status : [String(data.status)];
  }

  // Handle WhoisXMLAPI format
  if (data.WhoisRecord) {
    const r = data.WhoisRecord;
    if (r.domainName) summary.domainName = r.domainName;
    if (r.registrarName) summary.registrar = r.registrarName;
    if (r.createdDate) summary.creationDate = r.createdDate;
    if (r.expiresDate) summary.expirationDate = r.expiresDate;
    if (r.updatedDate) summary.updatedDate = r.updatedDate;
    if (r.nameServers?.hostNames) {
      summary.nameServers = r.nameServers.hostNames;
    }
  }

  return Object.keys(summary).length > 0 ? summary : undefined;
}

/**
 * Format WHOIS result as a readable Markdown string.
 */
export function formatWhoisResult(result: WhoisResult): string {
  const lines: string[] = [];

  if (!result.success) {
    lines.push(`❌ **WHOIS lookup failed**`);
    if (result.error) lines.push(`\n${result.error}`);
    return lines.join('\n');
  }

  lines.push(`## WHOIS Lookup: \`${result.domain}\``);
  lines.push('');

  const s = result.summary;
  if (s) {
    lines.push('### Summary');
    lines.push('');
    if (s.domainName) lines.push(`- **Domain:** ${s.domainName}`);
    if (s.registrar) lines.push(`- **Registrar:** ${s.registrar}`);
    if (s.creationDate) lines.push(`- **Created:** ${s.creationDate}`);
    if (s.expirationDate) lines.push(`- **Expires:** ${s.expirationDate}`);
    if (s.updatedDate) lines.push(`- **Updated:** ${s.updatedDate}`);
    if (s.nameServers && s.nameServers.length > 0) {
      lines.push(`- **Name Servers:** ${s.nameServers.join(', ')}`);
    }
    if (s.status && s.status.length > 0) {
      lines.push(`- **Status:** ${s.status.join(', ')}`);
    }
    if (s.registrantName) lines.push(`- **Registrant:** ${s.registrantName}`);
    if (s.registrantOrganization) lines.push(`- **Organization:** ${s.registrantOrganization}`);
    lines.push('');
  }

  // Raw data
  lines.push('### Raw WHOIS Data');
  lines.push('');
  lines.push('```json');
  lines.push(result.raw || '(no data)');
  lines.push('```');
  lines.push('');
  lines.push(`> Lookup performed at ${new Date(result.timestamp).toLocaleString()}`);
  lines.push(`> Via free WHOIS API through Puter.net`);

  return lines.join('\n');
}
