import type {
  ReasoningPipeline,
  PipelineStage,
  ThinkStage,
  SearchStage,
  SearchQuery,
  VerifyStage,
  Claim,
  Verdict,
  UnderstandStage,
  RespondStage,
} from '@/types/reasoning';
import { generateId } from '@/utils/helpers';

const PIPELINE_TAGS = /<\/?(?:think|search|verify|understand|respond)>/gi;

/**
 * Parse raw AI message text into pipeline stages.
 *
 * The AI wraps each stage in XML-like tags:
 *   <think>...</think>
 *   <search>query: ... | source: ...\nresult: ...</search>
 *   <verify>claim: ...\nverdict: ...\nevidence: ...</verify>
 *   <understand>intent: ...\nsummary: ...\nconfidence: ...</understand>
 *   <respond>...</respond>
 */
export function parseReasoningPipeline(
  raw: string,
  messageId: string,
): ReasoningPipeline {
  const pipelineId = generateId();
  const stages: PipelineStage[] = [];
  const stageStartTimes: Record<string, number> = {};
  let overallConfidence = 0;
  let confidenceCount = 0;
  let allRespondContent = '';
  const now = Date.now();

  // 1. Parse <think>
  const thinkMatch = raw.match(/<think>([\s\S]*?)<\/think>/);
  if (thinkMatch) {
    stageStartTimes.think = now;
    stages.push({
      type: 'think',
      status: 'done',
      content: thinkMatch[1].trim(),
    });
  }

  // 2. Parse <search>
  const searchMatch = raw.match(/<search>([\s\S]*?)<\/search>/);
  if (searchMatch) {
    stageStartTimes.search = now;
    const queries = parseSearchQueries(searchMatch[1]);
    stages.push({
      type: 'search',
      status: 'done',
      queries,
    });
  }

  // 3. Parse <verify>
  const verifyMatch = raw.match(/<verify>([\s\S]*?)<\/verify>/);
  if (verifyMatch) {
    stageStartTimes.verify = now;
    const claims = parseClaims(verifyMatch[1]);
    stages.push({
      type: 'verify',
      status: 'done',
      claims,
    });
  }

  // 4. Parse <understand>
  const understandMatch = raw.match(/<understand>([\s\S]*?)<\/understand>/);
  let intent = '';
  let summary = '';
  let plan = '';
  let readFiles = '';
  if (understandMatch) {
    stageStartTimes.understand = now;
    const block = understandMatch[1];
    intent = extractField(block, 'intent');
    summary = extractField(block, 'summary');
    plan = extractField(block, 'plan');
    readFiles = extractField(block, 'read');
    const confStr = extractField(block, 'confidence');
    const conf = parseInt(confStr, 10);
    if (!isNaN(conf)) {
      overallConfidence += conf;
      confidenceCount++;
    }
    stages.push({
      type: 'understand',
      status: 'done',
      summary: summary || 'Synthesizing findings...',
      intent: intent || 'Answering the user',
      plan: plan || undefined,
      read: readFiles || undefined,
      confidence: isNaN(conf) ? 0 : conf,
    });
  }

  // 5. Parse <respond>
  const respondMatch = raw.match(/<respond>([\s\S]*?)<\/respond>/);
  if (respondMatch) {
    stageStartTimes.respond = now;
    allRespondContent = respondMatch[1].trim();
  }

  // Collect flagged claims from verify stage
  const flaggedClaims: Claim[] = [];
  for (const stage of stages) {
    if (stage.type === 'verify') {
      for (const claim of stage.claims) {
        if (claim.verdict === 'false' || claim.verdict === 'unsure') {
          flaggedClaims.push(claim);
        }
      }
    }
  }

  stages.push({
    type: 'respond',
    status: 'done',
    content: allRespondContent,
    flagged: flaggedClaims,
  });

  const avgConfidence = confidenceCount > 0
    ? Math.round(overallConfidence / confidenceCount)
    : 0;

  return {
    id: pipelineId,
    messageId,
    stages,
    overallConfidence: avgConfidence,
    streaming: false,
    elapsed: 0,
  };
}

/**
 * Strip all pipeline tags (<think>, <search>, <verify>, <understand>, <respond>)
 * from the raw content, leaving only the response text.
 */
export function stripPipelineTags(raw: string): string {
  return raw
    .replace(PIPELINE_TAGS, '')
    .trim();
}

/**
 * Extract only the <respond> block content, stripping all pipeline tags.
 */
export function getRespondContent(raw: string): string {
  const respondMatch = raw.match(/<respond>([\s\S]*?)<\/respond>/);
  if (respondMatch) {
    return respondMatch[1].trim();
  }
  // Fallback: strip all pipeline tags and return the rest
  return stripPipelineTags(raw);
}

/**
 * Parse <search> block content into SearchQuery objects.
 * Format:
 *   query: "search term" | source: knowledge
 *   result: what was found
 */
function parseSearchQueries(block: string): SearchQuery[] {
  const queries: SearchQuery[] = [];
  const blocks = block.trim().split(/\n(?=query:)/);

  for (const raw of blocks) {
    const queryMatch = raw.match(/query:\s*"([^"]*)"\s*\|\s*source:\s*(\w+)/);
    const queryMatchAlt = raw.match(/query:\s*([^|\n]+)\s*\|\s*source:\s*(\w+)/);
    let query = '';
    let source: SearchQuery['source'] = 'knowledge';

    if (queryMatch) {
      query = queryMatch[1].trim();
      const src = queryMatch[2].trim().toLowerCase();
      if (src === 'file') source = 'file';
      else if (src === 'web') source = 'web';
      else if (src === 'codebase') source = 'codebase';
      else source = 'knowledge';
    } else if (queryMatchAlt) {
      query = queryMatchAlt[1].trim();
      const src = queryMatchAlt[2].trim().toLowerCase();
      if (src === 'file') source = 'file';
      else if (src === 'web') source = 'web';
      else if (src === 'codebase') source = 'codebase';
      else source = 'knowledge';
    }

    // Extract result lines
    const resultLines: string[] = [];
    const lines = raw.split('\n');
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith('result:')) {
        resultLines.push(trimmed.replace(/^result:\s*/, '').trim());
      }
    }

    if (query) {
      queries.push({
        id: generateId(),
        query,
        results: resultLines,
        source,
      });
    }
  }

  return queries;
}

/**
 * Parse <verify> block content into Claim objects.
 * Format:
 *   claim: "statement"
 *   verdict: true|false|unsure|unverifiable
 *   evidence: why
 */
function parseClaims(block: string): Claim[] {
  const claims: Claim[] = [];
  const claimBlocks = block.trim().split(/\n(?=claim:)/);

  for (const raw of claimBlocks) {
    const statement = extractField(raw, 'claim');
    const verdictRaw = extractField(raw, 'verdict').toLowerCase().trim();
    const evidence = extractField(raw, 'evidence');

    let verdict: Verdict = 'unsure';
    if (verdictRaw === 'true') verdict = 'true';
    else if (verdictRaw === 'false') verdict = 'false';
    else if (verdictRaw === 'unverifiable') verdict = 'unverifiable';

    if (statement) {
      claims.push({
        id: generateId(),
        statement: statement.replace(/^"|"$/g, ''),
        verdict,
        evidence: evidence || 'No evidence provided',
      });
    }
  }

  return claims;
}

/** Extract a named field from a structured block (field: value) */
export function extractField(block: string, field: string): string {
  const regex = new RegExp(`${field}:\\s*"((?:[^"\\\\]|\\\\.)*)"|${field}:\\s*(.+?)(?:\\n|$)`, 'i');
  const match = block.match(regex);
  if (match) {
    return (match[1] || match[2] || '').trim();
  }
  return '';
}

/** Check if a raw response contains reasoning pipeline tags */
export function hasPipelineTags(raw: string): boolean {
  return /<think>[\s\S]*?<\/think>/i.test(raw);
}

/**
 * Build a streaming pipeline from partial content.
 * Stages appear as their opening tags are detected in the stream.
 */
export function buildStreamingPipeline(
  raw: string,
  messageId: string,
  startTime: number = Date.now(),
  prevPipeline?: ReasoningPipeline,
): ReasoningPipeline {
  const stages: PipelineStage[] = [];
  let overallConfidence = 0;
  let confidenceCount = 0;
  let streaming = true;
  const now = Date.now();

  // 1. Think stage — show once <think> tag opens
  if (raw.includes('<think>')) {
    const thinkContent = raw.match(/<think>([\s\S]*?)(?:<\/think>|$)/)?.[1] || '';
    const thinkDone = raw.includes('</think>');
    stages.push({
      type: 'think',
      status: thinkDone ? 'done' : 'running',
      content: thinkContent.trim(),
    });
  }

  // 2. Search stage — show once </think> closes
  if (raw.includes('</think>') && raw.includes('<search>')) {
    const searchContent = raw.match(/<search>([\s\S]*?)(?:<\/search>|$)/)?.[1] || '';
    const searchDone = raw.includes('</search>');
    const queries = searchDone ? parseSearchQueries(searchContent) : [];
    if (!searchDone && searchContent.trim()) {
      const partialQueries = parsePartialQueries(searchContent);
      stages.push({
        type: 'search',
        status: 'running',
        queries: partialQueries,
      });
    } else {
      stages.push({
        type: 'search',
        status: searchDone ? 'done' : 'running',
        queries,
      });
    }
  }

  // 3. Verify stage — show once </search> closes
  if (raw.includes('</search>') && raw.includes('<verify>')) {
    const verifyContent = raw.match(/<verify>([\s\S]*?)(?:<\/verify>|$)/)?.[1] || '';
    const verifyDone = raw.includes('</verify>');
    stages.push({
      type: 'verify',
      status: verifyDone ? 'done' : 'running',
      claims: verifyDone ? parseClaims(verifyContent) : [],
    });
  }

  // 4. Understand stage — show once </verify> closes
  if (raw.includes('</verify>') && raw.includes('<understand>')) {
    const understandContent = raw.match(/<understand>([\s\S]*?)(?:<\/understand>|$)/)?.[1] || '';
    const understandDone = raw.includes('</understand>');
    if (understandDone) {
      const intent = extractField(understandContent, 'intent');
      const summary = extractField(understandContent, 'summary');
      const plan = extractField(understandContent, 'plan');
      const readFiles = extractField(understandContent, 'read');
      const confStr = extractField(understandContent, 'confidence');
      const conf = parseInt(confStr, 10);
      if (!isNaN(conf)) { overallConfidence += conf; confidenceCount++; }
      stages.push({
        type: 'understand',
        status: 'done',
        summary: summary || 'Synthesizing...',
        intent: intent || 'Analyzing results',
        plan: plan || undefined,
        read: readFiles || undefined,
        confidence: isNaN(conf) ? 0 : conf,
      });
    } else {
      stages.push({
        type: 'understand',
        status: 'running',
        summary: 'Synthesizing findings...',
        intent: 'Analyzing results',
        confidence: 0,
      });
    }
  }

  // 5. Respond stage — show once </understand> closes
  if (raw.includes('</understand>') && raw.includes('<respond>')) {
    const respondContent = raw.match(/<respond>([\s\S]*?)(?:<\/respond>|$)/)?.[1] || '';
    const respondDone = raw.includes('</respond>');
    if (respondDone) {
      streaming = false;
    }
    const flaggedClaims: Claim[] = [];
    for (const s of stages) {
      if (s.type === 'verify') {
        for (const c of s.claims) {
          if (c.verdict === 'false' || c.verdict === 'unsure') flaggedClaims.push(c);
        }
      }
    }
    stages.push({
      type: 'respond',
      status: respondDone ? 'done' : 'running',
      content: respondContent,
      flagged: flaggedClaims,
    });
  }

  // Fallback
  if (stages.length === 0 && raw.trim()) {
    stages.push({
      type: 'think',
      status: 'running',
      content: raw.trim(),
    });
  }

  const avgConfidence = confidenceCount > 0
    ? Math.round(overallConfidence / confidenceCount)
    : prevPipeline?.overallConfidence ?? 0;

  return {
    id: prevPipeline?.id || generateId(),
    messageId,
    stages,
    overallConfidence: avgConfidence,
    streaming,
    elapsed: (now - startTime) / 1000,
  };
}

/** Parse partially streamed search content into available queries */
function parsePartialQueries(raw: string): SearchQuery[] {
  const queries: SearchQuery[] = [];
  const lines = raw.split('\n');
  let currentQuery = '';
  let currentSource: SearchQuery['source'] = 'knowledge';
  let currentResults: string[] = [];

  for (const line of lines) {
    const queryMatch = line.match(/query:\s*"([^"]*)"\s*\|\s*source:\s*(\w+)/);
    if (queryMatch) {
      if (currentQuery) {
        queries.push({ id: generateId(), query: currentQuery, results: currentResults, source: currentSource });
        currentResults = [];
      }
      currentQuery = queryMatch[1].trim();
      const src = queryMatch[2].trim().toLowerCase();
      currentSource = (src === 'file' || src === 'web' || src === 'codebase') ? src : 'knowledge';
    } else if (line.trim().startsWith('result:')) {
      currentResults.push(line.trim().replace(/^result:\s*/, '').trim());
    }
  }

  if (currentQuery) {
    queries.push({ id: generateId(), query: currentQuery, results: currentResults, source: currentSource });
  }

  return queries;
}
