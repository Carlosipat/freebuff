/**
 * artifactTag.ts — <artifact> tag parser for structured code isolation
 *
 * The AI uses <artifact> tags to send self-contained files that should be
 * displayed in the artifact panel rather than inline in the chat.
 *
 * Tag format:
 *   <artifact identifier="unique-id" type="application/vnd.ant.code" filename="app.py">
 *     code content
 *   </artifact>
 *
 * During streaming, we need to:
 *   1. Detect when an <artifact> tag opens
 *   2. Collect all chunk content until the closing </artifact>
 *   3. When closed, dispatch the code to the artifact panel
 *   4. Strip the entire <artifact> block from the chat display
 */

/** Parsed artifact tag info */
export interface ArtifactTag {
  identifier: string;
  type: string;
  filename: string;
  code: string;
}

/** Result of parsing a chunk for artifact tags */
export interface ArtifactParseResult {
  /** The text with artifact tags stripped out, safe for chat display */
  cleanText: string;
  /** Any newly completed artifact tags found */
  completedArtifacts: ArtifactTag[];
  /** Whether we're currently inside an artifact tag (opened but not yet closed) */
  isInsideArtifact: boolean;
}

/**
 * Regex to match a complete <artifact>...</artifact> block (including attributes).
 *
 * Matches:
 *   <artifact identifier="..." type="..." filename="...">code</artifact>
 *
 * The attributes can be in any order, and only `filename` is required.
 */
const COMPLETE_ARTIFACT_REGEX = /<artifact\s+([^>]*)>([\s\S]*?)<\/artifact>/g;

/**
 * Regex to match just the opening tag (for streaming detection).
 */
const OPENING_TAG_REGEX = /<artifact\s+([^>]*?)>/;

/**
 * Regex to match the closing tag.
 */
const CLOSING_TAG_REGEX = /<\/artifact>/;

/**
 * Parse attributes from the opening tag.
 */
function parseAttributes(attrString: string): { identifier: string; type: string; filename: string } {
  const identifierMatch = attrString.match(/identifier\s*=\s*["']([^"']+)["']/);
  const typeMatch = attrString.match(/type\s*=\s*["']([^"']+)["']/);
  const filenameMatch = attrString.match(/filename\s*=\s*["']([^"']+)["']/);
  return {
    identifier: identifierMatch?.[1] || '',
    type: typeMatch?.[1] || 'application/vnd.ant.code',
    filename: filenameMatch?.[1] || 'artifact.txt',
  };
}

/**
 * Parse a complete artifact tag from a string and return the parsed artifact + cleaned text.
 * Handles all complete <artifact>...</artifact> blocks in the string.
 */
export function parseCompleteArtifacts(text: string): { artifacts: ArtifactTag[]; cleaned: string } {
  const artifacts: ArtifactTag[] = [];
  const cleaned = text.replace(COMPLETE_ARTIFACT_REGEX, (match, attrs, code) => {
    const { identifier, type, filename } = parseAttributes(attrs);
    artifacts.push({ identifier, type, filename, code: code.trim() });
    return '';
  }).trim();
  return { artifacts, cleaned };
}

/**
 * Check if a string contains an unclosed <artifact> opening tag.
 */
export function hasOpenArtifactTag(text: string): boolean {
  // Count opening tags vs closing tags
  const opens = (text.match(/<artifact\s/g) || []).length;
  const closes = (text.match(/<\/artifact>/g) || []).length;
  return opens > closes;
}

/**
 * Extract the content between the opening <artifact> tag and the current position.
 * Returns null if there's no open artifact tag or if the tag is complete.
 */
export function extractOpenArtifactContent(text: string): { attributes: ReturnType<typeof parseAttributes>; code: string } | null {
  const openMatch = OPENING_TAG_REGEX.exec(text);
  if (!openMatch) return null;

  const closeMatch = CLOSING_TAG_REGEX.exec(text);
  const openIndex = openMatch.index;
  const closeIndex = closeMatch ? closeMatch.index : -1;

  // If the artifact is complete, don't return partial content (parseCompleteArtifacts handles it)
  if (closeIndex > openIndex) return null;

  const attrs = openMatch[1];
  const code = text.substring(openMatch.index + openMatch[0].length).trim();
  return {
    attributes: parseAttributes(attrs),
    code,
  };
}

/**
 * Main streaming parser: takes the full accumulated streaming text and returns
 * the clean text (with artifact tags stripped) and any completed artifacts.
 *
 * This is designed to be called on every chunk with the full accumulated text.
 */
export function parseStreamForArtifacts(
  fullText: string,
  previousCompletedCount: number = 0,
): ArtifactParseResult {
  const { artifacts, cleaned } = parseCompleteArtifacts(fullText);
  const newArtifacts = artifacts.slice(previousCompletedCount);
  const isInsideArtifact = hasOpenArtifactTag(fullText);

  // If inside an artifact tag, show text before the opening tag
  let cleanText = cleaned;
  if (isInsideArtifact) {
    const openIdx = fullText.indexOf('<artifact');
    if (openIdx > 0) {
      // Show everything before the opening tag, with artifacts already stripped
      // Find what was before the artifact in the original text
      const beforeTag = fullText.substring(0, openIdx).trim();
      cleanText = beforeTag || cleaned;
    }
  }

  return {
    cleanText,
    completedArtifacts: newArtifacts,
    isInsideArtifact,
  };
}

/**
 * Strip all <artifact> tags from a text string.
 * Useful for completed/non-streaming content.
 */
export function stripArtifactTags(text: string): string {
  return text.replace(/<artifact[^>]*>[\s\S]*?<\/artifact>/g, '').trim();
}

/**
 * Generate a download for an artifact file in the browser.
 * Creates a Blob URL and triggers a download.
 */
export function downloadArtifactFile(filename: string, code: string): void {
  const blob = new Blob([code], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || 'artifact.txt';
  a.click();
  URL.revokeObjectURL(url);
}
