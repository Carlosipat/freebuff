/**
 * UploadProgressRing.tsx — Circular SVG progress indicator.
 *
 * Shows a stroke-dashoffset animated circle with percentage text.
 * When 100%: ring turns green, checkmark replaces number, brief scale animation.
 */

import { useMemo } from 'react';

interface UploadProgressRingProps {
  progress: number // 0–100
  size?: number   // diameter in px (default 32)
  strokeWidth?: number // (default 2)
  className?: string
}

export function UploadProgressRing({
  progress,
  size = 32,
  strokeWidth = 2,
  className = '',
}: UploadProgressRingProps) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (progress / 100) * circumference;
  const isComplete = progress >= 100;
  const center = size / 2;

  const strokeColor = useMemo(() => {
    if (isComplete) return '#22c55e'; // green-500
    if (progress > 60) return '#d97706'; // amber-500
    if (progress > 20) return '#f59e0b'; // amber-400
    return '#d97706'; // amber-500
  }, [progress, isComplete]);

  return (
    <div
      className={`relative inline-flex items-center justify-center flex-shrink-0 ${className}`}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="-rotate-90">
        {/* Track */}
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-gray-700"
        />
        {/* Progress arc */}
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-300 ease-out"
        />
      </svg>

      {/* Center content */}
      <span
        className={`absolute inset-0 flex items-center justify-center leading-none ${
          isComplete ? 'animate-scale-check' : ''
        }`}
        style={{ fontSize: size * 0.35 }}
      >
        {isComplete ? (
          <svg
            width={size * 0.45}
            height={size * 0.45}
            viewBox="0 0 24 24"
            fill="none"
            stroke="#22c55e"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline points="20 6 9 17 4 12" />
          </svg>
        ) : (
          <span className="text-[10px] font-semibold tabular-nums" style={{ color: strokeColor }}>
            {Math.round(progress)}
          </span>
        )}
      </span>

      {/* Scale animation keyframe injected once */}
      {isComplete && (
        <style>{`
          @keyframes scale-check {
            0% { transform: scale(1); }
            50% { transform: scale(1.3); }
            100% { transform: scale(1); }
          }
          .animate-scale-check {
            animation: scale-check 0.35s ease-out;
          }
        `}</style>
      )}
    </div>
  );
}
