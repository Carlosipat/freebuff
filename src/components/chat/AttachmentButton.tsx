/**
 * AttachmentButton.tsx — Image upload trigger button (+ icon) with hidden file input.
 *
 * Opens a file picker limited to image files. Shows a red badge with count
 * when images are attached. Pulses while any image is still uploading.
 */

import { useRef } from 'react';

interface AttachmentButtonProps {
  /** Number of attachments currently in the attachment strip */
  count: number
  /** Whether any attachment is currently uploading */
  hasUploading: boolean
  /** Called when files are selected via the file picker */
  onFilesSelected: (files: FileList) => void
  disabled?: boolean
  /** Whether the button is disabled because quota is exceeded (shows specific tooltip) */
  quotaExceeded?: boolean
}

export function AttachmentButton({
  count,
  hasUploading,
  onFilesSelected,
  disabled = false,
  quotaExceeded = false,
}: AttachmentButtonProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <>
      <button
        className={`relative flex items-center justify-center w-[28px] h-[28px] rounded-[7px] text-text3 text-[20px] font-medium leading-none border border-border hover:bg-bg-3 hover:text-text hover:border-border2 transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
          count > 0
            ? 'text-accent border-accent/30 bg-accent-bg'
            : ''
        } ${
          hasUploading ? 'animate-pulse-upload' : ''
        }`}
        onClick={() => inputRef.current?.click()}
        title={quotaExceeded ? 'Monthly quota exceeded' : 'Attach file'}
        disabled={disabled}
      >
        +
        {count > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-[16px] rounded-full bg-danger text-white text-[9px] font-bold flex items-center justify-center px-1 leading-none shadow">
            {count > 9 ? '9+' : count}
          </span>
        )}
      </button>

      <input
        ref={inputRef}
        type="file"
        accept="*/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = e.target.files;
          if (files && files.length > 0) {
            onFilesSelected(files);
          }
          e.target.value = '';
        }}
      />

      {/* Pulse animation for uploading state */}
      {hasUploading && (
        <style>{`
          @keyframes pulse-upload {
            0%, 100% { opacity: 1; }
            50% { opacity: 0.6; }
          }
          .animate-pulse-upload {
            animation: pulse-upload 1.4s ease-in-out infinite;
          }
        `}</style>
      )}
    </>
  );
}
