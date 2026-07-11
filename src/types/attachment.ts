export type AttachmentStatus =
  | 'pending'      // selected, not yet uploading
  | 'uploading'    // actively uploading to puter.fs
  | 'ready'        // upload done, ready to send
  | 'error'        // upload failed

export type AttachmentKind =
  | 'image'        // jpg, png, gif, webp, svg
  | 'pdf'          // pdf document
  | 'text'         // .txt, .md, .csv, .json, .ts, .tsx, .js, etc
  | 'code'         // .py, .go, .rs, .java, .c, .cpp
  | 'zip'          // .zip archive (extracted to Puter FS for read/edit)
  | 'other'        // anything else

/** A single entry in the extracted ZIP file tree */
export interface FileIndexEntry {
  path: string;   // relative path within the archive
  size: number;   // bytes (0 for directories)
  type: 'file' | 'dir';
  /** Whether the file was skipped (binary, too large, or in a skipped directory) */
  skipped?: boolean;
}

export interface Attachment {
  id: string
  file: File                   // original File object
  kind: AttachmentKind
  name: string
  size: number                 // bytes
  status: AttachmentStatus
  progress: number             // 0–100
  previewUrl?: string          // object URL for images
  base64?: string              // populated after upload for images
  puterPath?: string           // path in puter.fs after upload
  caption?: string             // user-provided caption/description
  error?: string
  /** Path to the extracted folder on Puter FS (zip attachments only) */
  extractedRoot?: string;
  /** File tree index of the extracted ZIP (zip attachments only) */
  fileIndex?: FileIndexEntry[];
}
