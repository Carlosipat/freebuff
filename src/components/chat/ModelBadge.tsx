/**
 * ModelBadge.tsx — Shows active model and detected intent above assistant responses.
 *
 * Renders a small pill badge above assistant messages showing the routed model
 * and intent category. Fades in with animate-fadeIn.
 */

import { INTENT_META, type Intent } from '@/types/models';

interface ModelBadgeProps {
  /** Display name of the model (e.g. "Qwen3-Coder 480B") */
  modelName: string;
  /** Detected intent category */
  intent: Intent;
  /** Whether this badge is for a streaming message (no entering animation) */
  isStreaming?: boolean;
}

const INTENT_COLORS: Record<Intent, string> = {
  web_search:     'text-sky-400 bg-sky-950/40 border-sky-800/40',
  research:       'text-cyan-400 bg-cyan-950/40 border-cyan-800/40',
  coding:         'text-emerald-400 bg-emerald-950/40 border-emerald-800/40',
  image_vision:   'text-violet-400 bg-violet-950/40 border-violet-800/40',
  image_generation: 'text-pink-400 bg-pink-950/40 border-pink-800/40',
  reasoning:      'text-amber-400 bg-amber-950/40 border-amber-800/40',
  translation:    'text-teal-400 bg-teal-950/40 border-teal-800/40',
  long_document:  'text-blue-400 bg-blue-950/40 border-blue-800/40',
  fast_chat:      'text-gray-400 bg-gray-950/40 border-gray-800/40',
  hacking:        'text-green-400 bg-green-950/40 border-green-800/40',
  agentic_conversation: 'text-yellow-400 bg-yellow-950/40 border-yellow-800/40',
  creative_writing:'text-rose-400 bg-rose-950/40 border-rose-800/40',
  automation:     'text-orange-400 bg-orange-950/40 border-orange-800/40',
  general:        'text-purple-400 bg-purple-950/40 border-purple-800/40',
};

export function ModelBadge({ modelName, intent, isStreaming }: ModelBadgeProps) {
  const meta = INTENT_META[intent];
  const colors = INTENT_COLORS[intent];

  return (
    <div
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-mono leading-none ${
        colors
      } ${isStreaming ? '' : 'animate-fadeIn'}`}
      title={`Routed to ${modelName} · ${meta.label}`}
    >
      <span className="text-[12px]" role="img" aria-label={meta.label}>
        {meta.icon}
      </span>
      <span className="font-medium">{modelName}</span>
      <span className="opacity-60 mx-0.5">·</span>
      <span className="opacity-80">{meta.label}</span>
    </div>
  );
}
