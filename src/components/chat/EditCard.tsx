interface EditCardProps {
  filePath: string;
}

/**
 * EditCard — renders the bullet header before each diff block.
 *
 * ┌─────────────────────────────────────────┐
 * │  •  Edit src\path\File.tsx              │
 * └─────────────────────────────────────────┘
 */
export function EditCard({ filePath }: EditCardProps) {
  return (
    <div
      className="flex items-center gap-2 py-1.5 pl-3 border-l-2 mb-1"
      style={{ borderColor: 'var(--accent)' }}
    >
      <span
        className="text-sm font-semibold select-none"
        style={{ color: 'var(--accent)' }}
      >
        •
      </span>
      <span className="text-sm font-mono" style={{ color: 'var(--text2)' }}>
        Edit {filePath}
      </span>
    </div>
  );
}
