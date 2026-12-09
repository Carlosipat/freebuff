import { useState } from 'react';

interface DiffViewProps {
  open: boolean;
  onClose: () => void;
  initialLeft?: string;
  initialRight?: string;
}

function diffLines(a: string, b: string): { type: 'same' | 'add' | 'remove'; text: string }[] {
  const A = a.split('\n');
  const B = b.split('\n');
  const m = A.length;
  const n = B.length;
  // LCS table
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (A[i] === B[j]) dp[i][j] = dp[i + 1][j + 1] + 1;
      else dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const result: { type: 'same' | 'add' | 'remove'; text: string }[] = [];
  let i = 0, j = 0;
  while (i < m && j < n) {
    if (A[i] === B[j]) {
      result.push({ type: 'same', text: A[i] });
      i++; j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      result.push({ type: 'remove', text: A[i] });
      i++;
    } else {
      result.push({ type: 'add', text: B[j] });
      j++;
    }
  }
  while (i < m) { result.push({ type: 'remove', text: A[i] }); i++; }
  while (j < n) { result.push({ type: 'add', text: B[j] }); j++; }
  return result;
}

export function DiffView({ open, onClose, initialLeft = '', initialRight = '' }: DiffViewProps) {
  const [left, setLeft] = useState(initialLeft);
  const [right, setRight] = useState(initialRight);
  const [showDiff, setShowDiff] = useState(false);

  if (!open) return null;

  const lines = showDiff ? diffLines(left, right) : [];

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-bg-2 border border-border rounded-[12px] w-[90vw] max-w-[900px] max-h-[85vh] flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <span className="text-[14px] font-semibold">Diff View</span>
          <button className="text-text3 hover:text-text" onClick={onClose}>✕</button>
        </div>
        <div className="flex-1 flex gap-2 p-3 overflow-hidden min-h-0">
          <textarea
            className="flex-1 bg-bg-3 border border-border rounded-[8px] p-2 text-[12px] font-mono resize-none"
            placeholder="Original code..."
            value={left}
            onChange={(e) => { setLeft(e.target.value); setShowDiff(false); }}
          />
          <textarea
            className="flex-1 bg-bg-3 border border-border rounded-[8px] p-2 text-[12px] font-mono resize-none"
            placeholder="Modified code..."
            value={right}
            onChange={(e) => { setRight(e.target.value); setShowDiff(false); }}
          />
        </div>
        <div className="px-4 pb-2">
          <button
            className="px-3 py-1.5 rounded-[6px] bg-accent text-white text-[12px] font-medium"
            onClick={() => setShowDiff(true)}
          >
            Compare
          </button>
        </div>
        {showDiff && (
          <div className="flex-1 overflow-auto px-4 pb-4 max-h-[40vh]">
            <pre className="text-[12px] font-mono leading-relaxed">
              {lines.map((l, i) => (
                <div
                  key={i}
                  style={{
                    background: l.type === 'add' ? 'rgba(34,197,94,0.12)' : l.type === 'remove' ? 'rgba(239,68,68,0.12)' : 'transparent',
                    color: l.type === 'add' ? '#22c55e' : l.type === 'remove' ? '#ef4444' : 'var(--text2)',
                  }}
                >
                  {l.type === 'add' ? '+' : l.type === 'remove' ? '-' : ' '} {l.text}
                </div>
              ))}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
