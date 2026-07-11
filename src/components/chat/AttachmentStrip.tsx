/**
 * AttachmentStrip.tsx — Row of file chips displayed above the input area.
 *
 * Shows image/file chips in a flex-wrap row. When 2+ files are attached,
 * a "Clear all" button appears on the right.
 * Max 8 files visible — shows "+3 more" chip if exceeded.
 */

import type { Attachment } from '@/types/attachment';
import { AttachmentChip } from './AttachmentChip';

interface AttachmentStripProps {
  attachments: Attachment[]
  onRemove: (id: string) => void
  onRetry?: (id: string) => void
  onClearAll?: () => void
}

const MAX_VISIBLE = 8;

export function AttachmentStrip({
  attachments,
  onRemove,
  onRetry,
  onClearAll,
}: AttachmentStripProps) {
  if (attachments.length === 0) return null;

  const visible = attachments.slice(0, MAX_VISIBLE);
  const overflow = attachments.length - MAX_VISIBLE;

  return (
    <div className="flex flex-row gap-2 flex-wrap px-3 pt-2 animate-slideUp">
      {visible.map((attachment) => (
        <AttachmentChip
          key={attachment.id}
          attachment={attachment}
          onRemove={onRemove}
          onRetry={onRetry}
        />
      ))}

      {/* Overflow indicator */}
      {overflow > 0 && (
        <div className="w-[60px] h-[52px] rounded-xl border border-gray-700 bg-gray-900 flex items-center justify-center text-[12px] text-text3 font-medium">
          +{overflow}
        </div>
      )}

      {/* Clear all button (2+ files) */}
      {attachments.length >= 2 && onClearAll && (
        <button
          className="self-start mt-1 px-2 py-1 rounded-[6px] text-[10px] text-text3 hover:text-danger hover:bg-danger/10 transition-colors border border-transparent hover:border-danger/20"
          onClick={onClearAll}
          title="Clear all attachments"
        >
          Clear all
        </button>
      )}
    </div>
  );
}
