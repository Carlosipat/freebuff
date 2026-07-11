/**
 * structuredOutputService.ts — Structured Output Enforcement
 *
 * Registers structured output schemas that force the AI model to respond
 * in a specific JSON schema when a particular mode is active.
 *
 * Instead of telling the AI "output <retrai_tool> tags" as free-form text,
 * we inject a structured JSON schema into the system prompt and parse
 * the response against that schema. If parsing fails, we retry with a
 * correction prompt.
 *
 * Modes:
 *   - 'default': Free-form response with natural language
 *   - 'tools':    Structured JSON with "response" and "tool_calls" fields
 *   - 'plan':     Structured JSON with "plan" object
 *   - 'compact':  Structured JSON for compaction summarization
 *   - 'memory':   Structured JSON with "memories" array
 *
 * Also provides schema transformation utilities mirroring Anthropic's SDK
 * helpers (transform_schema, jsonSchemaOutputFormat):
 * - transformSchema(): Auto-adds additionalProperties: false, removes unsupported features
 * - validateSchemaComplexity(): Enforces limits matching Anthropic's
 *   (20 strict tools, 24 optional params, 16 union type params)
 */

import type { OutputSchema, OutputMode, ParsedOutput, OutputFormatConfig } from '@/types';

// ─── Module State ───

/** Registered output schemas by mode */
const _schemas = new Map<OutputMode, OutputSchema>();

/** Whether built-in schemas have been initialized */
let _initialized = false;

/** Currently active output mode */
let _activeMode: OutputMode = 'default';

/** History of parse attempts for the current response (for debugging) */
let _parseAttempts = 0;

// ─── Schema Definitions ───

function defineSchemas(): OutputSchema[] {
  return [
    // ── Tools Mode ──
    {
      name: 'tools_output',
      description: 'Structured output for tool-using mode. The AI responds with a JSON object containing response text and optionally tool calls.',
      mode: 'tools',
      schema: {
        type: 'object',
        properties: {
          response: {
            type: 'string',
            description: 'Your natural language response to the user.',
          },
          tool_calls: {
            type: 'array',
            description: 'Optional tool calls to execute. Only include if you need to use a tool.',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string', description: 'The tool name from the available tools list.' },
                input: { type: 'object', description: 'Tool parameters matching the tool\'s schema.' },
              },
              required: ['name', 'input'],
            },
          },
        },
        required: ['response'],
      },
      example: JSON.stringify({
        response: 'I\'ll check the current file contents.',
        tool_calls: [{ name: 'file_read', input: { path: 'src/index.ts' } }],
      }, null, 2),
      instructionPrompt: `You MUST output your response as valid JSON matching this schema:
{
  "response": "your natural language reply to the user",
  "tool_calls": [
    { "name": "tool_name", "input": { "param1": "value1" } }
  ]
}

- The "response" field is REQUIRED and contains your message to the user.
- The "tool_calls" array is OPTIONAL. Only include tools you actually need to call.
- If you have no tool calls, just omit the "tool_calls" field entirely.
- Output ONLY the JSON object — no markdown, no code fences, no other text.`,
    },

    // ── Plan Mode ──
    {
      name: 'plan_output',
      description: 'Structured output for plan mode. The AI outputs a plan with steps instead of executing tools.',
      mode: 'plan',
      schema: {
        type: 'object',
        properties: {
          summary: {
            type: 'string',
            description: 'A brief summary of the plan.',
          },
          plan: {
            type: 'object',
            properties: {
              title: { type: 'string', description: 'Short title for the plan.' },
              description: { type: 'string', description: 'Detailed explanation of the plan.' },
              steps: {
                type: 'array',
                description: 'Ordered list of steps to accomplish the plan.',
                items: {
                  type: 'object',
                  properties: {
                    description: { type: 'string', description: 'What this step does.' },
                    tool: { type: 'string', description: 'Optional: which tool this step uses.' },
                  },
                  required: ['description'],
                },
              },
            },
            required: ['title', 'steps'],
          },
        },
        required: ['summary', 'plan'],
      },
      example: JSON.stringify({
        summary: 'Refactor the authentication module into a service layer.',
        plan: {
          title: 'Auth Module Refactoring',
          description: 'Extract auth logic from controllers into a dedicated service.',
          steps: [
            { description: 'Create AuthService class with login/logout methods.', tool: 'file_write' },
            { description: 'Update controllers to use AuthService.', tool: 'file_edit' },
            { description: 'Write unit tests for AuthService.', tool: 'file_write' },
          ],
        },
      }, null, 2),
      instructionPrompt: `You MUST output your response as valid JSON matching this schema:
{
  "summary": "brief plan summary",
  "plan": {
    "title": "plan title",
    "description": "detailed description",
    "steps": [
      { "description": "step description", "tool": "optional_tool_name" }
    ]
  }
}

- All fields shown above are REQUIRED.
- Do NOT output <retrai_tool> tags or call any tools directly.
- Output ONLY the JSON object — no markdown, no code fences, no other text.`,
    },

    // ── Memory Mode (for memory extraction) ──
    {
      name: 'memory_output',
      description: 'Structured output for extracting memories from the conversation.',
      mode: 'memory',
      schema: {
        type: 'object',
        properties: {
          response: { type: 'string', description: 'Your natural language response.' },
          memories: {
            type: 'array',
            description: 'New memories to save about the user.',
            items: {
              type: 'object',
              properties: {
                content: { type: 'string', description: 'The memory content to remember.' },
              },
              required: ['content'],
            },
          },
        },
        required: ['response'],
      },
      example: JSON.stringify({
        response: 'Got it! I\'ll remember that you prefer TypeScript for new projects.',
        memories: [{ content: 'User prefers TypeScript for new projects.' }],
      }, null, 2),
      instructionPrompt: `You MUST output your response as valid JSON matching this schema:
{
  "response": "your natural language reply",
  "memories": [
    { "content": "fact to remember about the user" }
  ]
}

- The "response" field is REQUIRED.
- The "memories" array is OPTIONAL. Include it when the user shares personal preferences, facts, or important information.
- Output ONLY the JSON object — no markdown, no code fences, no other text.`,
    },
  ];
}

// ─── Schema Registry ───

/**
 * Register an output schema for a mode.
 */
export function registerSchema(schema: OutputSchema): void {
  _schemas.set(schema.mode, schema);
}

/**
 * Initialize built-in schemas. Called during app boot.
 */
export function initSchemas(): void {
  for (const schema of defineSchemas()) {
    _schemas.set(schema.mode, schema);
  }
  _initialized = true;
}

/**
 * Get the schema for a specific mode.
 */
export function getSchema(mode: OutputMode): OutputSchema | undefined {
  return _schemas.get(mode);
}

/**
 * Get all registered schemas.
 */
export function getAllSchemas(): OutputSchema[] {
  return Array.from(_schemas.values());
}

// ─── Active Mode ───

/**
 * Set the active output mode.
 */
export function setOutputMode(mode: OutputMode): void {
  _activeMode = mode;
  _parseAttempts = 0;
}

/**
 * Get the currently active output mode.
 */
export function getOutputMode(): OutputMode {
  return _activeMode;
}

// ─── System Prompt Builder ───

/**
 * Build the system prompt snippet for the active mode.
 * Returns empty string if no schema is registered for the current mode.
 */
export function buildSchemaPrompt(mode?: OutputMode): string {
  if (!_initialized) initSchemas();
  const activeMode = mode ?? _activeMode;
  const schema = _schemas.get(activeMode);
  if (!schema) return '';

  if (activeMode === 'default') return '';

  return [
    '',
    '── STRUCTURED OUTPUT FORMAT ──',
    schema.instructionPrompt,
    '',
    'Example of a valid response:',
    '```json',
    schema.example,
    '```',
    '── END STRUCTURED OUTPUT FORMAT ──',
  ].join('\n');
}

// ─── Response Parsing ───

/**
 * Extract a JSON object from an AI response.
 * Handles responses wrapped in markdown code fences, as well as bare JSON.
 */
function extractJson(text: string): string | null {
  const trimmed = text.trim();

  // Try to find JSON in markdown code blocks first
  const jsonBlockMatch = trimmed.match(/```(?:json)?\s*\n?([\s\S]*?)```/);
  if (jsonBlockMatch) {
    const candidate = jsonBlockMatch[1].trim();
    if (isValidJson(candidate)) return candidate;
  }

  // Try to find a JSON object starting with { or [
  const objectMatch = trimmed.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
  if (objectMatch) {
    const candidate = objectMatch[1].trim();
    if (isValidJson(candidate)) return candidate;
  }

  // Try the entire trimmed text
  if (isValidJson(trimmed)) return trimmed;

  return null;
}

/**
 * Check if a string is valid JSON.
 */
function isValidJson(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Parse an AI response against the schema for a given mode.
 */
export function parseResponse<T = Record<string, unknown>>(
  text: string,
  mode?: OutputMode,
): ParsedOutput<T> {
  if (!_initialized) initSchemas();
  const activeMode = mode ?? _activeMode;
  const schema = _schemas.get(activeMode);

  // If no schema is registered, return the raw text as-is
  if (!schema || activeMode === 'default') {
    return {
      success: true,
      data: { response: text } as T,
      raw: text,
      shouldRetry: false,
    };
  }

  const jsonStr = extractJson(text);
  if (!jsonStr) {
    return {
      success: false,
      raw: text,
      error: 'Response is not valid JSON. Expected a JSON object matching the schema.',
      shouldRetry: true,
    };
  }

  try {
    const parsed = JSON.parse(jsonStr);

    // Validate required fields from the schema
    const schemaObj = schema.schema as Record<string, any>;
    const required = schemaObj.required as string[] | undefined;

    if (required) {
      const missing = required.filter((field: string) => parsed[field] === undefined);
      if (missing.length > 0) {
        return {
          success: false,
          raw: text,
          error: `Response is missing required field(s): ${missing.join(', ')}. The response must include these fields.`,
          shouldRetry: true,
        };
      }
    }

    _parseAttempts++;
    return {
      success: true,
      data: parsed as T,
      raw: text,
      shouldRetry: false,
    };
  } catch (err: any) {
    return {
      success: false,
      raw: text,
      error: `Failed to parse JSON response: ${err.message || 'Unknown error'}`,
      shouldRetry: true,
    };
  }
}

// ─── Retry Prompt Builder ───

/**
 * Build a correction prompt when the AI's response doesn't match the expected schema.
 */
export function buildCorrectionPrompt(error: string, schema: OutputSchema): string {
  return [
    'Your previous response did not match the required format.',
    '',
    `Error: ${error}`,
    '',
    'Please try again. Your entire response MUST be valid JSON matching this schema:',
    schema.instructionPrompt,
    '',
    'Example:',
    '```json',
    schema.example,
    '```',
    '',
    'Output ONLY valid JSON. No markdown, no explanation, no conversation.',
  ].join('\n');
}

// ─── Formatting Existing Tags as Structured JSON ───

/**
 * Convert a response with free-form XML-style tags (tool calls, plans, memories)
 * into the structured JSON format. This is the bridge between the old parsing
 * approach and the new schema enforcement.
 *
 * Used when the AI may still output tags despite schema enforcement.
 */
export function convertTagsToStructured(text: string, mode: OutputMode): string {
  switch (mode) {
    case 'tools': {
      // Extract tool calls
      const toolRegex = /<retrai_tool\s+name="([^"]+)"\s*>([\s\S]*?)<\/retrai_tool>/g;
      const toolCalls: Array<{ name: string; input: Record<string, unknown> }> = [];
      let cleanText = text;
      let match;

      while ((match = toolRegex.exec(text)) !== null) {
        cleanText = cleanText.replace(match[0], '');
        try {
          toolCalls.push({ name: match[1], input: JSON.parse(match[2].trim()) });
        } catch {
          toolCalls.push({ name: match[1], input: { raw: match[2].trim() } });
        }
      }

      return JSON.stringify({
        response: cleanText.trim() || '(executing tools)',
        ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {}),
      });
    }

    case 'plan': {
      const planRegex = /<plan>([\s\S]*?)<\/plan>/g;
      const planMatch = planRegex.exec(text);
      if (planMatch) {
        try {
          // Try to parse plan content as JSON first
          const planContent = JSON.parse(planMatch[1].trim());
          return JSON.stringify({
            summary: planContent.description || planContent.title || 'Plan proposed',
            plan: planContent,
          });
        } catch {
          // Plan content is not JSON — wrap it as a single-step plan
          return JSON.stringify({
            summary: 'Plan proposed',
            plan: {
              title: 'Proposed Plan',
              description: planMatch[1].trim(),
              steps: [{ description: planMatch[1].trim() }],
            },
          });
        }
      }
      return text;
    }

    case 'memory': {
      const memoryRegex = /<save_memory>([\s\S]*?)<\/save_memory>/g;
      const memories: Array<{ content: string }> = [];
      let cleanText = text;
      let match;

      while ((match = memoryRegex.exec(text)) !== null) {
        cleanText = cleanText.replace(match[0], '');
        memories.push({ content: match[1].trim() });
      }

      return JSON.stringify({
        response: cleanText.trim() || text,
        ...(memories.length > 0 ? { memories } : {}),
      });
    }

    default:
      return text;
  }
}

// ─── Retry Orchestration ───

/**
 * Maximum number of parse retry attempts before falling back to free-form.
 */
const MAX_RETRIES = 2;

/**
 * Attempt to get a valid structured output from the AI.
 * If parsing fails, sends a correction prompt and retries.
 *
 * @param originalMessages The messages sent to get the original response
 * @param originalResponse The AI's original response text
 * @param mode The output mode to enforce
 * @param retryCall Function that sends a follow-up prompt and returns the response
 * @returns A valid parsed output
 */
export async function enforceStructuredOutput<T = Record<string, unknown>>(
  originalResponse: string,
  mode: OutputMode,
  retryCall: (prompt: string) => Promise<string>,
): Promise<ParsedOutput<T>> {
  // First, try parsing as structured JSON
  let parsed = parseResponse<T>(originalResponse, mode);

  // If that fails, try converting any existing tags to structured format
  if (!parsed.success) {
    const converted = convertTagsToStructured(originalResponse, mode);
    parsed = parseResponse<T>(converted, mode);
  }

  // If still failed, attempt retries
  let attempts = 0;
  while (!parsed.success && parsed.shouldRetry && attempts < MAX_RETRIES) {
    const schema = _schemas.get(mode);
    if (!schema) break;

    const correctionPrompt = buildCorrectionPrompt(parsed.error || '', schema);
    try {
      const retryResponse = await retryCall(correctionPrompt);
      parsed = parseResponse<T>(retryResponse, mode);

      // Try tag conversion on retry too
      if (!parsed.success) {
        const converted = convertTagsToStructured(retryResponse, mode);
        parsed = parseResponse<T>(converted, mode);
      }
    } catch {
      break;
    }
    attempts++;
  }

  return parsed;
}

// ─── Schema Transformation Utilities ───
// Puter.js equivalents of Anthropic's transform_schema() and jsonSchemaOutputFormat() helpers.

/**
 * Unsupported JSON Schema features that should be removed during transformation.
 * These are features that the prompt-injection approach can't reliably enforce
 * and may cause confusion in system prompts.
 */
const UNSUPPORTED_PATTERNS = [
  // Regex patterns with backreferences
  /\\\d+/g,  // \1, \2, etc.
  // Lookahead/lookbehind
  /\(\?=[^)]+\)/g,  // (?=...)
  /\(\?!["']/g,     // (?!...)
  /\(\?<=["']/g,    // (?<=...)
  /\(\?<![^)]+\)/g, // (?<!...)
  // Word boundaries
  /\\b/g,
  /\\B/g,
];

/** Pattern to detect regex features in a string */
const HAS_REGEX_PATTERN = /\\(?:d|w|s|b|B|D|W|S|[0-9]+|x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|p\{[^}]+\}|k<[^>]+>|g<[^>]+>)/;

/**
 * Transform a JSON Schema for Puter's structured output.
 * Analogous to Anthropic SDK's transform_schema() which:
 * - Adds `additionalProperties: false` to all object schemas
 * - Removes unsupported features (complex regex patterns)
 * - Adds format descriptions to constrained string fields
 *
 * @param schema - The raw JSON Schema to transform
 * @param options - Transformation options
 * @returns The transformed schema
 */
export function transformSchema(
  schema: Record<string, unknown>,
  options: { addAdditionalProperties?: boolean; simplifyRegex?: boolean } = {},
): Record<string, unknown> {
  const opts = {
    addAdditionalProperties: options.addAdditionalProperties ?? true,
    simplifyRegex: options.simplifyRegex ?? true,
  };

  return deepTransformSchema(schema, opts);
}

/**
 * Deep-transform a schema recursively.
 */
function deepTransformSchema(
  schema: Record<string, unknown>,
  opts: { addAdditionalProperties: boolean; simplifyRegex: boolean },
): Record<string, unknown> {
  const result: Record<string, unknown> = { ...schema };

  // 1. Add additionalProperties: false to object schemas
  if (opts.addAdditionalProperties && result.type === 'object' && result.properties) {
    result.additionalProperties = false;
  }

  // 2. Simplify or flag complex regex patterns in string constraints
  if (opts.simplifyRegex && typeof result.pattern === 'string') {
    const simplified = simplifyRegexPattern(result.pattern as string);
    if (simplified !== result.pattern) {
      // Add a description note about the simplified pattern
      const existingDesc = (result.description as string) || '';
      result.description = existingDesc
        ? `${existingDesc} (pattern: ${result.pattern})`
        : `Must match pattern: ${result.pattern}`;
      delete result.pattern;
    }
  }

  // 3. Recursively transform nested objects
  if (result.properties && typeof result.properties === 'object' && !Array.isArray(result.properties)) {
    const props: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(result.properties as Record<string, unknown>)) {
      if (val && typeof val === 'object' && !Array.isArray(val)) {
        props[key] = deepTransformSchema(val as Record<string, unknown>, opts);
      } else {
        props[key] = val;
      }
    }
    result.properties = props;
  }

  // 4. Transform items in array schemas
  if (result.items && typeof result.items === 'object' && !Array.isArray(result.items)) {
    result.items = deepTransformSchema(result.items as Record<string, unknown>, opts);
  }

  // 5. Transform allOf/anyOf/oneOf
  for (const combinator of ['allOf', 'anyOf', 'oneOf']) {
    if (Array.isArray(result[combinator])) {
      result[combinator] = (result[combinator] as Record<string, unknown>[]).map(
        (sub: Record<string, unknown>) => deepTransformSchema(sub, opts),
      );
    }
  }

  return result;
}

/**
 * Simplify a regex pattern by removing backreferences and lookarounds.
 * Returns the simplified pattern, or keeps it if it's simple enough.
 */
function simplifyRegexPattern(pattern: string): string {
  let simplified = pattern;

  // Remove backreferences (\1, \2, etc.)
  simplified = simplified.replace(/\\\d+/g, '');

  // Remove lookahead/lookbehind
  simplified = simplified.replace(/\(\?=[^)]*\)/g, '');
  simplified = simplified.replace(/\(\?!["']/g, '(?!');
  simplified = simplified.replace(/\(\?<=[^)]*\)/g, '');
  simplified = simplified.replace(/\(\?<![^)]*\)/g, '');

  // Remove word boundaries
  simplified = simplified.replace(/\\b/g, '');
  simplified = simplified.replace(/\\B/g, '');

  // If nothing was removed, pattern is simple enough
  return simplified === pattern ? pattern : simplified;
}

// ─── Schema Complexity Validation ───
// Puter.js equivalent of Anthropic's structured output complexity limits.
// These are advisory limits since we use prompt injection, not strict decoding.

/**
 * Maximum number of strict tools per request (matching Anthropic's limit).
 */
const MAX_STRICT_TOOLS = 20;

/**
 * Maximum total optional parameters across all schemas (matching Anthropic's limit).
 */
const MAX_OPTIONAL_PARAMS = 24;

/**
 * Maximum total parameters with union types (matching Anthropic's limit).
 */
const MAX_UNION_TYPE_PARAMS = 16;

/**
 * Result of schema complexity validation.
 */
export interface SchemaComplexityResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  /** Count of strict tools */
  strictToolCount: number;
  /** Count of optional parameters across all schemas */
  optionalParamCount: number;
  /** Count of union type parameters across all schemas */
  unionTypeParamCount: number;
}

/**
 * Validate schema complexity against Anthropic's limits.
 * Returns validation result with errors and warnings.
 *
 * @param schemas - Array of schemas to validate (combining output schemas + tool schemas)
 * @returns Complexity validation result
 */
export function validateSchemaComplexity(schemas: Array<{
  schema: Record<string, unknown>;
  strict?: boolean;
}>): SchemaComplexityResult {
  const result: SchemaComplexityResult = {
    valid: true,
    errors: [],
    warnings: [],
    strictToolCount: 0,
    optionalParamCount: 0,
    unionTypeParamCount: 0,
  };

  for (const entry of schemas) {
    const isStrict = entry.strict === true;

    if (isStrict) {
      result.strictToolCount++;
    }

    if (isStrict || true) {
      // Count optional parameters and union types
      const props = entry.schema.properties as Record<string, unknown> | undefined;
      const required = entry.schema.required as string[] | undefined;
      const requiredSet = new Set(required || []);

      if (props) {
        for (const [key, val] of Object.entries(props)) {
          if (val && typeof val === 'object') {
            const propSchema = val as Record<string, unknown>;

            // Check for union types (anyOf or type array)
            if (propSchema.anyOf || (Array.isArray(propSchema.type))) {
              result.unionTypeParamCount++;
            }

            // Count optional params
            if (!requiredSet.has(key)) {
              result.optionalParamCount++;
            }
          }
        }
      }
    }
  }

  // Check limits
  if (result.strictToolCount > MAX_STRICT_TOOLS) {
    result.errors.push(
      `Too many strict tools: ${result.strictToolCount} (max ${MAX_STRICT_TOOLS}). ` +
      'Reduce the number of tools with strict: true.',
    );
  }

  if (result.optionalParamCount > MAX_OPTIONAL_PARAMS) {
    result.warnings.push(
      `High optional parameter count: ${result.optionalParamCount} (max ${MAX_OPTIONAL_PARAMS}). ` +
      'Consider making some parameters required to reduce schema complexity.',
    );
  }

  if (result.unionTypeParamCount > MAX_UNION_TYPE_PARAMS) {
    result.warnings.push(
      `High union type parameter count: ${result.unionTypeParamCount} (max ${MAX_UNION_TYPE_PARAMS}). ` +
      'Consider simplifying union types to reduce schema complexity.',
    );
  }

  result.valid = result.errors.length === 0;

  return result;
}

/**
 * Build a schema-based system prompt from an OutputFormatConfig.
 * Injects the schema description and structure into the system prompt
 * so the AI knows what JSON format to produce.
 */
export function buildOutputFormatPrompt(format: OutputFormatConfig): string {
  const schema = format.transform !== false
    ? transformSchema(format.schema)
    : format.schema;

  const schemaStr = JSON.stringify(schema, null, 2);
  const description = format.description
    ? `\n\nPurpose: ${format.description}`
    : '';

  return [
    '',
    '── STRUCTURED OUTPUT FORMAT ──',
    `You MUST output your entire response as valid JSON matching this schema exactly.${description}`,
    '',
    '```json',
    schemaStr,
    '```',
    '',
    'Rules:',
    '- Output ONLY the JSON object — no markdown, no code fences, no other text.',
    '- All required fields MUST be present.',
    '- Do not include additional properties beyond those defined in the schema.',
    '- Ensure all values match the specified types (string, number, boolean, array, object).',
    '── END STRUCTURED OUTPUT FORMAT ──',
    '',
  ].join('\n');
}

// ─── Validate Tool Input Against Schema ───

/**
 * Validate a tool's input against its schema.
 * Used when strict mode is enabled — validates that all required fields
 * are present and types match before execution.
 *
 * This is the Puter.js equivalent of Anthropic's strict tool schema enforcement.
 */
export function validateToolInput(
  input: Record<string, unknown>,
  schema: Record<string, unknown>,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const props = schema.properties as Record<string, { type: string; description?: string; enum?: string[] }> | undefined;
  const required = schema.required as string[] | undefined;

  // Check required fields
  if (required) {
    for (const field of required) {
      if (input[field] === undefined || input[field] === null) {
        const desc = props?.[field]?.description || '';
        errors.push(`Missing required field "${field}"${desc ? ` (${desc})` : ''}`);
      }
    }
  }

  // Check type constraints on present fields
  if (props) {
    for (const [key, propSchema] of Object.entries(props)) {
      const val = input[key];
      if (val === undefined || val === null) continue;

      const expectedType = propSchema.type;
      if (!expectedType || expectedType === 'any') continue;

      // Handle type arrays (union types)
      const types = Array.isArray(expectedType) ? expectedType : [expectedType];

      const typeOk = types.some(t => {
        switch (t) {
          case 'string': return typeof val === 'string';
          case 'number': return typeof val === 'number';
          case 'integer': return Number.isInteger(val);
          case 'boolean': return typeof val === 'boolean';
          case 'array': return Array.isArray(val);
          case 'object': return typeof val === 'object' && val !== null && !Array.isArray(val);
          case 'null': return val === null;
          default: return true; // unknown type, skip validation
        }
      });

      if (!typeOk) {
        errors.push(`Field "${key}" expected type ${expectedType} but got ${typeof val}`);
      }

      // Check enum constraints
      if (propSchema.enum && !propSchema.enum.includes(val as string)) {
        errors.push(`Field "${key}" must be one of: ${propSchema.enum.join(', ')}`);
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Check if a schema has complex regex that needs simplification.
 */
export function hasComplexRegex(schema: Record<string, unknown>): boolean {
  return checkRegexDepth(schema);
}

/**
 * Recursively check for complex regex patterns in a schema.
 */
function checkRegexDepth(schema: Record<string, unknown>): boolean {
  if (typeof schema.pattern === 'string' && HAS_REGEX_PATTERN.test(schema.pattern)) {
    return true;
  }

  const props = schema.properties as Record<string, unknown> | undefined;
  if (props) {
    for (const val of Object.values(props)) {
      if (val && typeof val === 'object' && !Array.isArray(val)) {
        if (checkRegexDepth(val as Record<string, unknown>)) return true;
      }
    }
  }

  if (schema.items && typeof schema.items === 'object' && !Array.isArray(schema.items)) {
    return checkRegexDepth(schema.items as Record<string, unknown>);
  }

  return false;
}

// ─── Common Pre-built Schemas ───
// Puter.js equivalents of the spec's Zod-based schemas.
// These are plain JSON Schema objects (no Zod dependency needed).

/**
 * Code generation schema — for structured code output with metadata.
 */
export const CodeSchema: Record<string, unknown> = {
  type: 'object',
  properties: {
    language: { type: 'string', description: 'The programming language of the code.' },
    code: { type: 'string', description: 'The actual code content.' },
    explanation: { type: 'string', description: 'Explanation of what the code does.' },
    imports: {
      type: 'array',
      description: 'Required imports or dependencies.',
      items: { type: 'string' },
    },
  },
  required: ['language', 'code', 'explanation'],
  additionalProperties: false,
};

/**
 * Article/content generation schema — for structured long-form content.
 */
export const ArticleSchema: Record<string, unknown> = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'The article title.' },
    sections: {
      type: 'array',
      description: 'Content sections of the article.',
      items: {
        type: 'object',
        properties: {
          heading: { type: 'string', description: 'Section heading.' },
          content: { type: 'string', description: 'Section body text.' },
        },
        required: ['heading', 'content'],
        additionalProperties: false,
      },
    },
    summary: { type: 'string', description: 'Brief summary of the entire article.' },
    sources: {
      type: 'array',
      description: 'Optional list of source URLs or references.',
      items: { type: 'string' },
    },
  },
  required: ['title', 'sections', 'summary'],
  additionalProperties: false,
};

/**
 * Analysis schema — for structured analytical responses.
 */
export const AnalysisSchema: Record<string, unknown> = {
  type: 'object',
  properties: {
    summary: { type: 'string', description: 'Concise summary of the analysis.' },
    keyPoints: {
      type: 'array',
      description: 'Key findings or points.',
      items: { type: 'string' },
    },
    recommendations: {
      type: 'array',
      description: 'Actionable recommendations.',
      items: { type: 'string' },
    },
    confidence: {
      type: 'number',
      description: 'Confidence level in the analysis (0.0 to 1.0).',
      minimum: 0,
      maximum: 1,
    },
  },
  required: ['summary', 'keyPoints', 'recommendations', 'confidence'],
  additionalProperties: false,
};

// ─── Structured Output Request API ───
// High-level wrapper matching the Part 3 spec interface.

/**
 * Fallback mode for structured output validation.
 * - 'strict': Only accept valid output matching the schema exactly
 * - 'lenient': Accept output even if validation fails, return data as-is
 * - 'retry': Send correction prompt and retry on validation failure
 */
export type FallbackMode = 'strict' | 'lenient' | 'retry';

/**
 * Request configuration for structured output.
 * Mirrors the Part 3 spec's StructuredOutputRequest interface.
 */
export interface StructuredOutputRequest {
  /** JSON Schema definition for the expected output */
  schema: Record<string, unknown>;
  /** Optional example outputs to help guide the AI */
  examples?: unknown[];
  /** How to handle validation failures */
  fallbackMode: FallbackMode;
}

/**
 * Generate a system prompt that tells the AI to output structured JSON
 * matching the given schema, with optional examples.
 *
 * @param schema - JSON Schema to enforce
 * @param examples - Optional array of example valid outputs
 * @returns A system prompt string
 */
export function generateStructuredPrompt(
  schema: Record<string, unknown>,
  examples?: unknown[],
): string {
  const schemaStr = JSON.stringify(schema, null, 2);

  let prompt = [
    '',
    '── STRUCTURED OUTPUT FORMAT ──',
    'Respond ONLY with valid JSON matching this schema:',
    '',
    '```json',
    schemaStr,
    '```',
    '',
    'Rules:',
    '- Output ONLY the JSON object — no markdown, no code fences, no other text.',
    '- All required fields MUST be present.',
    '- Do not include additional properties beyond those defined in the schema.',
    '- Ensure all values match the specified types.',
  ].join('\n');

  if (examples && examples.length > 0) {
    const exampleStr = examples
      .map(e => `- ${JSON.stringify(e, null, 2)}`)
      .join('\n');
    prompt += `\n\nExamples of valid responses:\n${exampleStr}`;
  }

  prompt += '\n── END STRUCTURED OUTPUT FORMAT ──\n';

  return prompt;
}

/**
 * Validate an AI response against a schema and handle failures
 * according to the fallback mode.
 *
 * @param response - Raw AI response text
 * @param schema - JSON Schema to validate against
 * @param fallbackMode - How to handle validation failures
 * @returns Validation result with parsed data or error
 *
 * @example
 * ```typescript
 * const result = await validateStructuredOutput(
 *   aiResponse,
 *   CodeSchema,
 *   'retry',
 *   async (correction) => await retryCall(correction),
 * );
 * ```
 */
export async function validateStructuredOutput(
  response: string,
  schema: Record<string, unknown>,
  fallbackMode: FallbackMode,
  retryFn?: (correctionPrompt: string) => Promise<string>,
): Promise<{ valid: boolean; data?: unknown; error?: string }> {
  // 1. Extract JSON from the response
  const jsonStr = extractJson(response);
  if (!jsonStr) {
    if (fallbackMode === 'strict') {
      return { valid: false, error: 'Response is not valid JSON' };
    }
    if (fallbackMode === 'lenient') {
      return { valid: false, data: response, error: 'Response is not valid JSON, returning raw text' };
    }
    // 'retry' — attempt retry if retryFn is provided
    if (retryFn && retryFn !== undefined) {
      const correction = buildCorrectionPromptFromSchema(response, schema);
      try {
        const retryResponse = await retryFn(correction);
        return validateStructuredOutput(retryResponse, schema, 'strict');
      } catch (err: any) {
        return { valid: false, error: `Retry failed: ${err?.message || 'Unknown error'}` };
      }
    }
    return { valid: false, error: 'Response is not valid JSON and no retry function available' };
  }

  // 2. Parse JSON
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonStr);
  } catch (err: any) {
    if (fallbackMode === 'strict') {
      return { valid: false, error: `Invalid JSON: ${err?.message || 'Unknown error'}` };
    }
    if (fallbackMode === 'lenient') {
      return { valid: false, data: response, error: `Invalid JSON: ${err?.message || 'Unknown error'}` };
    }
    // 'retry'
    if (retryFn) {
      const correction = buildCorrectionPromptFromSchema(response, schema);
      try {
        const retryResponse = await retryFn(correction);
        return validateStructuredOutput(retryResponse, schema, 'strict');
      } catch (err2: any) {
        return { valid: false, error: `Retry failed: ${err2?.message || 'Unknown error'}` };
      }
    }
    return { valid: false, error: 'Failed to parse JSON and no retry function available' };
  }

  // 3. Validate against schema (required fields + type checking)
  const validation = validateToolInput(
    parsed as Record<string, unknown>,
    schema,
  );

  if (!validation.valid) {
    if (fallbackMode === 'strict') {
      return { valid: false, error: validation.errors.join('; ') };
    }
    if (fallbackMode === 'lenient') {
      return { valid: false, data: parsed, error: validation.errors.join('; ') };
    }
    // 'retry'
    if (retryFn) {
      const errorMsg = validation.errors.join('; ');
      const correction = `Your previous response did not match the required format.\n\nErrors: ${errorMsg}\n\nPlease try again and output ONLY valid JSON matching the schema.`;
      try {
        const retryResponse = await retryFn(correction);
        return validateStructuredOutput(retryResponse, schema, 'strict');
      } catch (err: any) {
        return { valid: false, data: parsed, error: `Schema validation failed (${validation.errors.join('; ')}) and retry failed: ${err?.message}` };
      }
    }
    return { valid: false, data: parsed, error: validation.errors.join('; ') };
  }

  return { valid: true, data: parsed };
}

/**
 * Build a correction prompt from a schema for retry scenarios.
 */
function buildCorrectionPromptFromSchema(
  originalResponse: string,
  schema: Record<string, unknown>,
): string {
  const schemaStr = JSON.stringify(schema, null, 2);
  return [
    'Your previous response did not match the required format.',
    '',
    'Your response was:',
    originalResponse.slice(0, 500) + (originalResponse.length > 500 ? '...' : ''),
    '',
    'Please try again. Your ENTIRE response MUST be valid JSON matching this schema exactly:',
    '',
    '```json',
    schemaStr,
    '```',
    '',
    'Output ONLY valid JSON. No markdown, no explanation, no other text.',
  ].join('\n');
}

// ─── Session Cleanup ───

/**
 * Reset the structured output service state.
 */
export function resetStructuredOutput(): void {
  _activeMode = 'default';
  _parseAttempts = 0;
}
