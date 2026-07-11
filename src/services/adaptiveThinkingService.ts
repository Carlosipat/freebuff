/**
 * adaptiveThinkingService.ts — Adaptive Thinking Service
 *
 * Tier 1 (Frontend-Only) feature that assesses task complexity from the user's
 * message and adjusts the reasoning depth accordingly. Works alongside the
 * existing intent detection + reasoning effort system, adding a complementary
 * complexity scoring layer based on keyword signals.
 *
 * Integration: call assessTaskComplexity() before each chat to determine the
 * optimal thinking depth, then feed the result into the existing reasoning_effort
 * pipeline and inject the adaptive prompt as system guidance.
 */

// ─── Types ───

export type ComplexityCategory = 'simple' | 'moderate' | 'complex' | 'expert';

export interface TaskComplexity {
  /** Numeric complexity score from 1-10 */
  level: number;
  /** Categorized complexity bucket */
  category: ComplexityCategory;
  /** Factors that contributed to the score */
  factors: string[];
  /** Confidence in the assessment (0.0-1.0) */
  confidence: number;
}

// ─── Keyword Indicators ───

interface KeywordGroup {
  keywords: string[];
  weight: number;
  factorLabel: string;
}

const COMPLEXITY_INDICATORS: Record<string, KeywordGroup[]> = {
  simple: [
    {
      keywords: ['what', 'when', 'where', 'who', 'list', 'define', 'tell me', 'show me', 'give me'],
      weight: 1,
      factorLabel: 'factual query',
    },
    {
      keywords: ['summarize', 'tldr', 'brief', 'short', 'quick'],
      weight: 1,
      factorLabel: 'brevity requested',
    },
    {
      keywords: ['hello', 'hi', 'hey', 'thanks', 'good', 'sure', 'ok'],
      weight: 1,
      factorLabel: 'casual greeting',
    },
    {
      keywords: ['how to', 'how do i', 'guide', 'tutorial', 'steps to'],
      weight: 2,
      factorLabel: 'procedural query',
    },
  ],
  moderate: [
    {
      keywords: ['compare', 'contrast', 'difference between', 'versus', 'vs'],
      weight: 2,
      factorLabel: 'comparison requested',
    },
    {
      keywords: ['explain', 'describe', 'how does', 'why does', 'what causes'],
      weight: 2,
      factorLabel: 'explanation requested',
    },
    {
      keywords: ['analyze', 'break down', 'walk through', 'detail'],
      weight: 2,
      factorLabel: 'analysis requested',
    },
    {
      keywords: ['solve', 'calculate', 'find', 'determine', 'compute'],
      weight: 2,
      factorLabel: 'problem solving',
    },
    {
      keywords: ['example', 'sample', 'scenario', 'case'],
      weight: 2,
      factorLabel: 'example requested',
    },
  ],
  complex: [
    {
      keywords: ['design', 'architect', 'plan', 'structure', 'system'],
      weight: 3,
      factorLabel: 'design/architecture',
    },
    {
      keywords: ['optimize', 'optimize', 'improve', 'enhance', 'refactor', 'migrate'],
      weight: 3,
      factorLabel: 'optimization requested',
    },
    {
      keywords: ['edge case', 'trade-off', 'pros and cons', 'caveat', 'limitation'],
      weight: 3,
      factorLabel: 'edge case analysis',
    },
    {
      keywords: ['debug', 'fix', 'error', 'bug', 'issue', 'problem', 'broken'],
      weight: 3,
      factorLabel: 'debugging',
    },
    {
      keywords: ['implement', 'build', 'create', 'develop', 'write a full'],
      weight: 3,
      factorLabel: 'implementation',
    },
    {
      keywords: ['test', 'unit test', 'integration test', 'verify', 'validate'],
      weight: 3,
      factorLabel: 'testing',
    },
  ],
  expert: [
    {
      keywords: ['research', 'investigate', 'explore', 'study', 'literature'],
      weight: 4,
      factorLabel: 'research required',
    },
    {
      keywords: ['security', 'vulnerability', 'exploit', 'threat', 'attack vector'],
      weight: 4,
      factorLabel: 'security analysis',
    },
    {
      keywords: ['performance', 'benchmark', 'scalability', 'throughput', 'latency'],
      weight: 4,
      factorLabel: 'performance analysis',
    },
    {
      keywords: ['architecture', 'enterprise', 'production', 'distributed', 'microservices'],
      weight: 4,
      factorLabel: 'enterprise/architecture',
    },
    {
      keywords: ['comprehensive', 'thorough', 'complete', 'full', 'in-depth'],
      weight: 3,
      factorLabel: 'comprehensive analysis',
    },
    {
      keywords: ['migrate', 'deploy', 'ci/cd', 'pipeline', 'infrastructure'],
      weight: 4,
      factorLabel: 'infrastructure/devops',
    },
    {
      keywords: ['async', 'concurrent', 'parallel', 'race condition', 'deadlock'],
      weight: 4,
      factorLabel: 'concurrency analysis',
    },
    {
      keywords: ['protocol', 'algorithm', 'data structure', 'complexity', 'big o'],
      weight: 4,
      factorLabel: 'algorithmic analysis',
    },
  ],
};

// ─── Code-Specific Complexity Boosters ───

const CODE_COMPLEXITY_PATTERNS = [
  { pattern: /function\s+\w+\s*\([^)]{50,}\)/g, weight: 3, label: 'complex function signature' },
  { pattern: /class\s+\w+[\s\S]{200,}class/g, weight: 3, label: 'multiple class definitions' },
  { pattern: /(async|await|Promise|Observable)/g, weight: 2, label: 'async patterns' },
  { pattern: /(interface|type|enum)\s+\w+/g, weight: 2, label: 'type definitions' },
  { pattern: /(import|require|from)\s+['"][^'"]+['"]/g, weight: 1, label: 'multiple imports' },
  { pattern: /(try|catch|finally)/g, weight: 2, label: 'error handling' },
  { pattern: /(for|while|map|reduce|filter|forEach)\s*\(/g, weight: 1, label: 'iteration patterns' },
  { pattern: /(SELECT|INSERT|UPDATE|DELETE|CREATE TABLE|ALTER)/gi, weight: 3, label: 'SQL operations' },
  { pattern: /(GET|POST|PUT|DELETE|PATCH)\s+\/[\w\/]+/g, weight: 2, label: 'API routes' },
];

// ─── Helper Functions ───

function countKeywordMatches(text: string, keywords: string[]): number {
  const lower = text.toLowerCase();
  let count = 0;
  for (const kw of keywords) {
    // Count each occurrence (not just presence)
    let idx = 0;
    while ((idx = lower.indexOf(kw, idx)) !== -1) {
      count++;
      idx += kw.length;
    }
  }
  return count;
}

function extractFactors(text: string, indicators: KeywordGroup[]): string[] {
  const factors: string[] = [];
  const lower = text.toLowerCase();
  for (const group of indicators) {
    for (const kw of group.keywords) {
      if (lower.includes(kw)) {
        factors.push(group.factorLabel);
        break; // One factor per group
      }
    }
  }
  return factors;
}

function scoreToCategory(score: number): ComplexityCategory {
  if (score <= 2) return 'simple';
  if (score <= 5) return 'moderate';
  if (score <= 8) return 'complex';
  return 'expert';
}

// ─── Main API ───

/**
 * Assess the complexity of a user message.
 * Analyzes keywords, code patterns, and message length to produce
 * a complexity score (1-10) and category (simple/moderate/complex/expert).
 *
 * @param userMessage - The user's message text
 * @returns TaskComplexity assessment
 */
export function assessTaskComplexity(userMessage: string): TaskComplexity {
  const text = userMessage.trim();
  let score = 0;
  const allFactors: string[] = [];

  // 1. Base score from message length
  const wordCount = text.split(/\s+/).filter(Boolean).length;
  if (wordCount > 100) score += 2;
  else if (wordCount > 50) score += 1;

  // 2. Keyword-based complexity
  for (const [category, groups] of Object.entries(COMPLEXITY_INDICATORS)) {
    for (const group of groups) {
      const matches = countKeywordMatches(text, group.keywords);
      if (matches > 0) {
        score += group.weight * Math.min(matches, 3); // Cap at 3 matches per group
        if (!allFactors.includes(group.factorLabel)) {
          allFactors.push(group.factorLabel);
        }
      }
    }
  }

  // 3. Code-specific complexity patterns
  for (const cp of CODE_COMPLEXITY_PATTERNS) {
    const matches = text.match(cp.pattern);
    if (matches && matches.length > 0) {
      score += cp.weight * Math.min(matches.length, 2);
      if (!allFactors.includes(cp.label)) {
        allFactors.push(cp.label);
      }
    }
  }

  // 4. Question marks and multi-sentence structure
  const questionCount = (text.match(/\?/g) || []).length;
  if (questionCount > 2) score += 1;
  if (questionCount > 5) score += 1;

  // 5. Sentence count (complex multi-part questions)
  const sentenceCount = (text.match(/[.!?]\s+[A-Z]/g) || []).length + 1;
  if (sentenceCount > 5) score += 1;

  // Clamp score to 1-10 range
  score = Math.max(1, Math.min(10, score));

  // Determine confidence based on how many factors contributed
  const uniqueIndicators = new Set(allFactors).size;
  const confidence = Math.min(1, uniqueIndicators * 0.15 + 0.2);

  return {
    level: score,
    category: scoreToCategory(score),
    factors: allFactors,
    confidence,
  };
}

/**
 * Generate an adaptive system prompt based on task complexity.
 * Injects this prompt alongside the existing reasoning guidance
 * to fine-tune the model's processing depth.
 *
 * @param complexity - The assessed task complexity
 * @returns A system prompt string to inject, or empty string for simple tasks
 */
export function generateAdaptivePrompt(complexity: TaskComplexity): string {
  const prompts: Record<ComplexityCategory, string> = {
    simple: '', // No extra prompting needed for simple tasks
    moderate: [
      '=== ADAPTIVE REASONING ===',
      'This query requires moderate analysis.',
      'Explain your reasoning step by step before providing the final answer.',
      'Structure your response logically with clear sections.',
      '=== END ADAPTIVE REASONING ===',
    ].join('\n'),

    complex: [
      '=== ADAPTIVE REASONING ===',
      'This query requires thorough analysis.',
      'Break down the problem into components, consider multiple approaches,',
      'and evaluate trade-offs before recommending a solution.',
      'Address edge cases, failure modes, and alternative approaches.',
      'Provide concrete examples where applicable.',
      '=== END ADAPTIVE REASONING ===',
    ].join('\n'),

    expert: [
      '=== ADAPTIVE REASONING ===',
      'This query requires deep, expert-level analysis.',
      'Provide comprehensive analysis with:',
      '- Edge case identification and mitigation strategies',
      '- Security considerations and potential vulnerabilities',
      '- Performance implications and scalability concerns',
      '- Implementation details with concrete examples',
      '- Alternative approaches with trade-off analysis',
      '- Any relevant standards, best practices, or design patterns',
      'Assume the user has strong domain knowledge — avoid over-explaining fundamentals.',
      '=== END ADAPTIVE REASONING ===',
    ].join('\n'),
  };

  return prompts[complexity.category];
}

/**
 * Map a TaskComplexity to the equivalent reasoning effort.
 * Bridges the adaptive thinking system to the existing reasoning_effort pipeline.
 */
export function complexityToEffort(
  complexity: TaskComplexity,
): 'none' | 'low' | 'medium' | 'high' | 'xhigh' {
  if (complexity.level <= 2) return 'none';
  if (complexity.level <= 4) return 'low';
  if (complexity.level <= 6) return 'medium';
  if (complexity.level <= 8) return 'high';
  return 'xhigh';
}

/**
 * Get a user-facing label for the complexity assessment.
 */
export function getComplexityLabel(category: ComplexityCategory): string {
  const labels: Record<ComplexityCategory, string> = {
    simple: 'Quick answer',
    moderate: 'Step-by-step',
    complex: 'Deep analysis',
    expert: 'Expert analysis',
  };
  return labels[category];
}
