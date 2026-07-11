/**
 * builtin/dnsTool.ts — DNS Lookup Tool
 *
 * Performs DNS record lookups (A, AAAA, MX, NS, TXT, CNAME, SOA, SRV, etc.)
 * without requiring the system `nslookup` or `dig` commands.
 * Uses the Retrai backend proxy which leverages Node.js built-in dns module,
 * so it works on any platform without additional tools.
 *
 * Tool name: dns_lookup
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { dnsLookup, formatDnsResult, DNS_RECORD_TYPES, type DnsRecordType } from '@/services/dnsService';

// ─── Input/Output types ───

export type DnsInput = {
  hostname: string;
  type?: string;
};

export type DnsOutput = {
  hostname: string;
  type: string;
  records: string;
  count: number;
};

// ─── Schema ───

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    hostname: {
      type: 'string',
      description: 'The domain name (e.g., "example.com") or IP address to look up DNS records for.',
    },
    type: {
      type: 'string',
      description: 'DNS record type to query. Defaults to "A" (IPv4 address). Supports: A, AAAA, CNAME, MX, NS, TXT, SOA, SRV, CAA, NAPTR, PTR, ANY.',
      enum: ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT', 'SOA', 'SRV', 'CAA', 'NAPTR', 'PTR', 'ANY'],
    },
  },
  required: ['hostname'],
};

// ─── Tool ───

export class DnsLookupTool extends RetraiTool<DnsInput, DnsOutput> {
  readonly name = 'dns_lookup';
  readonly description =
    'Perform DNS record lookups on a domain name or IP address. ' +
    'Supports all common record types: A (IPv4), AAAA (IPv6), MX (mail servers), ' +
    'NS (name servers), TXT (text records), CNAME (aliases), SOA (authority), ' +
    'SRV (services), CAA (CAs), NAPTR, PTR (reverse DNS), and ANY (all types). ' +
    'Works without the system `nslookup` or `dig` commands by using a built-in proxy. ' +
    'Example inputs: "google.com", "8.8.8.8". For ALL records: set type to "ANY".';
  readonly schema = SCHEMA;
  readonly category = 'search';
  readonly requiresConfirmation = false;

  async execute(
    input: DnsInput,
    context: ToolContext,
  ): Promise<ToolResult<DnsOutput>> {
    const startTime = performance.now();

    if (!input.hostname || !input.hostname.trim()) {
      return {
        success: false,
        output: '',
        error: 'Please provide a domain name or IP address to look up (e.g., "example.com" or "8.8.8.8").',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const hostname = input.hostname.trim();
    const type = (input.type || 'A').toUpperCase() as DnsRecordType;
    const validTypes = ['A', 'AAAA', 'ANY', 'CNAME', 'MX', 'NS', 'PTR', 'SOA', 'SRV', 'TXT', 'CAA', 'NAPTR'];
    const recordType = validTypes.includes(type) ? type : 'A';

    context.notify?.(`🌐 Looking up DNS ${recordType} records for: ${hostname}`, 'info');

    try {
      const result = await dnsLookup(hostname, recordType);
      const durationMs = Math.round(performance.now() - startTime);

      if (!result.success) {
        context.notify?.(`❌ DNS lookup failed for ${hostname}`, 'error');
        return {
          success: false,
          output: '',
          error: result.error || 'DNS lookup failed',
          durationMs,
        };
      }

      const formatted = formatDnsResult(result);
      const summary = result.count > 0
        ? `✅ Found ${result.count} ${recordType} record(s) for ${hostname}`
        : `ℹ️ No ${recordType} records found for ${hostname}`;
      context.notify?.(summary, result.count > 0 ? 'success' : 'info');

      return {
        success: true,
        output: formatted,
        data: {
          hostname: result.hostname,
          type: result.type,
          records: JSON.stringify(result.records, null, 2),
          count: result.count,
        },
        durationMs,
      };
    } catch (err: any) {
      const durationMs = Math.round(performance.now() - startTime);
      const errorMsg = err?.message || String(err);
      context.notify?.(`❌ DNS lookup error: ${errorMsg.slice(0, 120)}`, 'error');
      return {
        success: false,
        output: '',
        error: `DNS lookup failed: ${errorMsg}. DNS queries go through Google DNS-over-HTTPS via Puter.net.`,
        durationMs,
      };
    }
  }

  canExecute(input: DnsInput): { allowed: boolean; reason?: string } {
    if (!input.hostname || !input.hostname.trim()) {
      return { allowed: false, reason: 'A hostname or IP address is required.' };
    }
    return { allowed: true };
  }
}
