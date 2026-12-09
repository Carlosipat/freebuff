import { ResponseBody } from './ResponseBody';

interface ResponseBlockProps {
  /** The actual response markdown content */
  content: string;
  /** Whether the response is still streaming */
  isStreaming?: boolean;
  /** Elapsed time in ms (shown after completion) */
  elapsedMs?: number;

  /** Message ID */
  messageId?: string;
  /** Whether this is the last message (shows streaming cursor) */
  isLast?: boolean;
  /** Citation blocks parsed from the AI response */
  citedBlocks?: Array<{ type: 'text'; text: string; citations?: Array<{ type: string; cited_text: string; document_index: number }> }>;
  /** Document sources for citation reference labels */
  documentSources?: Array<{ id: string; title: string; label: string }>;
}

/**
 * ResponseBlock — master wrapper for one assistant turn.
 *
 * Renders the AI avatar, header, and the final response body.
 * No intermediate process details are shown.
 */
export function ResponseBlock({
  content,
  isStreaming,
  elapsedMs,
  isLast,
  citedBlocks,
  documentSources,
}: ResponseBlockProps) {
  const hasContent = content || isStreaming;

  if (!hasContent) return null;

  return (
    <div className="flex flex-col items-stretch py-1 group max-sm:py-0.5 animate-slideUp">
      <div className="flex gap-3 px-6 max-md:px-3 max-sm:px-2 max-sm:gap-1.5">
        <div className="flex-1 min-w-0">
          {/* Response body — always visible */}
          {hasContent && (
            <ResponseBody content={content} isStreaming={isStreaming} citedBlocks={citedBlocks} documentSources={documentSources} />
          )}

          {/* Status bar — elapsed time */}
          {elapsedMs !== undefined && !isStreaming && (
            <div
              className="flex items-center justify-between mt-2 text-xs"
              style={{ color: 'var(--text3)', opacity: 0.5, fontFamily: 'monospace' }}
            >
              <span />
              <span>{formatElapsed(elapsedMs)}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function formatElapsed(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${minutes}m ${secs}s`;
}
