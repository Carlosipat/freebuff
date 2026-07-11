/**
 * builtin/whoisTool.ts — WHOIS Lookup Tool
 *
 * Performs domain/IP WHOIS lookups without requiring the system `whois` command.
 * Uses the Retrai backend proxy to query WHOIS servers, so it works on any
 * platform (Windows, macOS, Linux) without additional tools installed.
 *
 * Tool name: whois_lookup
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { whoisLookup, formatWhoisResult } from '@/services/whoisService';

// ─── Input/Output types ───

export type WhoisInput = {
  domain: string;
};

export type WhoisOutput = {
  domain: string;
  raw: string;
  summary: string;
};

// ─── Schema ───

const SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    domain: {
      type: 'string',
      description: 'The domain name (e.g., "example.com") or IP address to look up. Must be a valid domain with a TLD or a numeric IPv4 address.',
    },
  },
  required: ['domain'],
};

// ─── Tool ───

export class WhoisLookupTool extends RetraiTool<WhoisInput, WhoisOutput> {
  readonly name = 'whois_lookup';
  readonly description =
    'Perform a WHOIS lookup on a domain name or IP address to find registration details, ' +
    'registrar information, creation/expiration dates, name servers, and contact info. ' +
    'Works without the system `whois` command by using a built-in proxy. ' +
    'Example inputs: "example.com", "google.com", "8.8.8.8".';
  readonly schema = SCHEMA;
  readonly category = 'search';
  readonly requiresConfirmation = false;

  async execute(
    input: WhoisInput,
    context: ToolContext,
  ): Promise<ToolResult<WhoisOutput>> {
    const startTime = performance.now();

    // Validate
    if (!input.domain || !input.domain.trim()) {
      return {
        success: false,
        output: '',
        error: 'Please provide a domain name or IP address to look up (e.g., "example.com" or "8.8.8.8").',
        durationMs: Math.round(performance.now() - startTime),
      };
    }

    const domain = input.domain.trim();
    context.notify?.(`🔍 Looking up WHOIS: ${domain}`, 'info');

    try {
      const result = await whoisLookup(domain);
      const durationMs = Math.round(performance.now() - startTime);

      if (!result.success) {
        context.notify?.(`❌ WHOIS lookup failed for ${domain}`, 'error');
        return {
          success: false,
          output: '',
          error: result.error || 'WHOIS lookup failed',
          durationMs,
        };
      }

      const formatted = formatWhoisResult(result);
      context.notify?.(`✅ WHOIS lookup complete for ${domain}`, 'success');

      return {
        success: true,
        output: formatted,
        data: {
          domain: result.domain,
          raw: result.raw,
          summary: result.summary ? JSON.stringify(result.summary, null, 2) : 'No summary available',
        },
        durationMs,
      };
    } catch (err: any) {
      const durationMs = Math.round(performance.now() - startTime);
      const errorMsg = err?.message || String(err);
      context.notify?.(`❌ WHOIS lookup error: ${errorMsg.slice(0, 120)}`, 'error');
      return {
        success: false,
        output: '',
        error: `WHOIS lookup failed: ${errorMsg}. WHOIS lookups go through free API via Puter.net.`,
        durationMs,
      };
    }
  }

  canExecute(input: WhoisInput): { allowed: boolean; reason?: string } {
    if (!input.domain || !input.domain.trim()) {
      return { allowed: false, reason: 'A domain or IP address is required.' };
    }
    return { allowed: true };
  }
}
