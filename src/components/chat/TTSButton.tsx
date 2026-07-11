/**
 * TTSButton.tsx — Text-to-Speech button with multilingual dialect selectors
 *
 * Uses puter.ai.txt2speech via the ttsService to convert message text
 * to speech and play it through the user's speakers.
 *
 * Per Rule 9: Exposes voice, engine, and language parameter selectors
 * so users can switch verbal playback profiles across varying international
 * language states.
 */

import { useState, useCallback, useRef } from 'react';
import { textToSpeech, playAudioBlob } from '@/services/ttsService';
import { detectLocale, getTtsLanguageForLocale } from '@/services/localeDetector';
import type { TTSOptions } from '@/services/ttsService';

// ─── Waveform Animation ───

const WAVEFORM_KEYFRAMES = `
@keyframes tts-wave {
  0%, 100% { transform: scaleY(0.4); }
  50% { transform: scaleY(1); }
}`;

function WaveformBars({ color }: { color: string }) {
  return (
    <>
      <style>{WAVEFORM_KEYFRAMES}</style>
      <span className="inline-flex items-center gap-[2px] h-3" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="w-[2px] rounded-full"
            style={{
              height: '12px',
              backgroundColor: color,
              animation: `tts-wave 0.6s ease-in-out ${i * 0.15}s infinite`,
              transformOrigin: 'bottom',
            }}
          />
        ))}
      </span>
    </>
  );
}

// ─── Presets ───

interface TTSProfile {
  label: string;
  voice: string;
  engine: string;
  language: string;
}

const TTS_PROFILES: TTSProfile[] = [
  { label: 'English (US) — Joanna',  voice: 'Joanna',  engine: 'neural', language: 'en-US' },
  { label: 'English (US) — Matthew', voice: 'Matthew', engine: 'neural', language: 'en-US' },
  { label: 'English (UK) — Amy',     voice: 'Amy',     engine: 'neural', language: 'en-GB' },
  { label: 'Spanish — Lucia',        voice: 'Lucia',   engine: 'neural', language: 'es-ES' },
  { label: 'French — Lea',           voice: 'Lea',     engine: 'neural', language: 'fr-FR' },
  { label: 'German — Vicki',         voice: 'Vicki',   engine: 'neural', language: 'de-DE' },
  { label: 'Italian — Carla',        voice: 'Carla',   engine: 'neural', language: 'it-IT' },
  { label: 'Portuguese — Camila',    voice: 'Camila',  engine: 'neural', language: 'pt-BR' },
  { label: 'Japanese — Takumi',      voice: 'Takumi',  engine: 'neural', language: 'ja-JP' },
  { label: 'Korean — Seoyeon',       voice: 'Seoyeon', engine: 'neural', language: 'ko-KR' },
  { label: 'Chinese — Zhiyu',        voice: 'Zhiyu',   engine: 'neural', language: 'zh-CN' },
  { label: 'Arabic — Hala',          voice: 'Hala',    engine: 'neural', language: 'ar-SA' },
  { label: 'Dutch — Laura',          voice: 'Laura',   engine: 'neural', language: 'nl-NL' },
  { label: 'Russian — Tatiana',      voice: 'Tatiana', engine: 'standard', language: 'ru-RU' },
  { label: 'Polish — Ewa',           voice: 'Ewa',     engine: 'standard', language: 'pl-PL' },
  { label: 'Turkish — Filiz',        voice: 'Filiz',   engine: 'standard', language: 'tr-TR' },
  { label: 'Swedish — Astrid',       voice: 'Astrid',  engine: 'standard', language: 'sv-SE' },
  { label: 'Norwegian — Liv',        voice: 'Liv',     engine: 'standard', language: 'nb-NO' },
];

interface TTSButtonProps {
  /** The text content to read aloud */
  text: string;
  /** Optional label to show (default: "Listen") */
  label?: string;
  /** Optional inline/compact mode (icon only) */
  compact?: boolean;
  /** Initial TTS options (voice, engine, language) */
  initialOptions?: Partial<TTSOptions>;
}

export function TTSButton({ text, label = 'Listen', compact = false, initialOptions }: TTSButtonProps) {
  const [state, setState] = useState<'idle' | 'loading' | 'playing' | 'error'>('idle');
  const [showSelector, setShowSelector] = useState(false);
  const [ttsOptions, setTtsOptions] = useState<TTSOptions>(() => {
    // Auto-detect locale-matched profile
    const browserLocale = detectLocale();
    const autoLang = getTtsLanguageForLocale(browserLocale);
    const autoProfile = TTS_PROFILES.find(p => p.language === autoLang);
    return {
      voice: initialOptions?.voice || autoProfile?.voice || 'Joanna',
      engine: initialOptions?.engine || autoProfile?.engine || 'neural',
      language: initialOptions?.language || autoProfile?.language || 'en-US',
      speed: initialOptions?.speed || 1.0,
    };
  });

  const playingRef = useRef(false);
  const selectorRef = useRef<HTMLDivElement>(null);
  const stopRef = useRef<(() => void) | null>(null);

  const handleClick = useCallback(async () => {
    if (playingRef.current || state === 'loading') return;

    // If currently playing, stop playback
    if (state === 'playing') {
      stopRef.current?.();
      stopRef.current = null;
      setState('idle');
      return;
    }

    if (!text.trim()) return;

    setState('loading');
    playingRef.current = true;

    try {
      const blob = await textToSpeech(text.trim(), ttsOptions);
      setState('playing');
      const { done, stop } = playAudioBlob(blob);
      stopRef.current = stop;
      await done;
      setState('idle');
    } catch (err) {
      console.warn('[TTS] Failed:', err);
      setState('error');
      setTimeout(() => setState('idle'), 2000);
    } finally {
      playingRef.current = false;
      stopRef.current = null;
    }
  }, [text, state, ttsOptions]);

  const currentProfileLabel = TTS_PROFILES.find(
    p => p.voice === ttsOptions.voice && p.language === ttsOptions.language
  )?.label || `${ttsOptions.voice} (${ttsOptions.language})`;

  const button = compact ? (
    <div className="flex items-center gap-0.5">
      <button
        className="flex items-center justify-center w-6 h-6 rounded-[4px] transition-colors"
        style={{
          color: state === 'playing' ? 'var(--accent)' :
                 state === 'error' ? '#ef4444' :
                 'var(--text3)',
        }}
        onClick={handleClick}
        disabled={state === 'loading'}
        title={state === 'loading' ? 'Generating speech\u2026' :
               state === 'playing' ? 'Pause' :
               state === 'error' ? 'Failed' :
               `${label} \u2014 ${currentProfileLabel}`}
      >
        {state === 'loading' ? (
          <svg className="animate-spin" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48l2.83-2.83" />
          </svg>
        ) : state === 'playing' ? (
          <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" stroke="none">
            <rect x="6" y="4" width="4" height="16" rx="1" />
            <rect x="14" y="4" width="4" height="16" rx="1" />
          </svg>
        ) : (
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M19.114 5.636a9 9 0 0 1 0 12.728M16.463 8.288a5.25 5.25 0 0 1 0 7.424M6.75 8.25l4.72-4.72a.75.75 0 0 1 1.28.53v15.88a.75.75 0 0 1-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.009 9.009 0 0 1 2.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75Z" />
          </svg>
        )}
      </button>
      {state === 'playing' && <WaveformBars color="var(--accent)" />}
      <button
        className="flex items-center justify-center w-4 h-4 rounded-[2px] text-[8px] text-text3 hover:text-text hover:bg-bg-3 transition-colors"
        onClick={(e) => { e.stopPropagation(); setShowSelector(!showSelector); }}
        title="Select voice/dialect"
      >
        <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
        </svg>
      </button>
    </div>
  ) : (
    <div className="relative">
      <div className="flex items-center gap-0.5">
        <button
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-l-[6px] text-[11px] font-medium transition-all ${
            state === 'playing'
              ? 'bg-accent-bg text-accent'
              : state === 'error'
                ? 'bg-[rgba(239,68,68,0.1)] text-danger'
                : 'text-text3 hover:bg-bg-3 hover:text-text2 border border-transparent hover:border-border'
          }`}
          onClick={handleClick}
          disabled={state === 'loading'}
        >
          {state === 'loading' ? (
            <svg className="animate-spin" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48l2.83-2.83" />
            </svg>
          ) : state === 'playing' ? (
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" stroke="none">
              <rect x="6" y="4" width="4" height="16" rx="1" />
              <rect x="14" y="4" width="4" height="16" rx="1" />
            </svg>
          ) : (
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19.114 5.636a9 9 0 0 1 0 12.728M16.463 8.288a5.25 5.25 0 0 1 0 7.424M6.75 8.25l4.72-4.72a.75.75 0 0 1 1.28.53v15.88a.75.75 0 0 1-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.009 9.009 0 0 1 2.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75Z" />
            </svg>
          )}
          {state === 'playing' && <WaveformBars color="var(--accent)" />}
          <span>{state === 'loading' ? 'Generating\u2026' : state === 'playing' ? 'Pause' : state === 'error' ? 'Failed' : label}</span>
        </button>
        <button
          className="flex items-center justify-center h-full px-1.5 rounded-r-[6px] text-text3 hover:text-text hover:bg-bg-3 transition-colors border border-transparent hover:border-border text-[9px]"
          style={{
            borderLeft: '1px solid var(--border)',
            marginLeft: '-1px',
          }}
          onClick={(e) => { e.stopPropagation(); setShowSelector(!showSelector); }}
          title={`Current: ${currentProfileLabel}`}
        >
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
          </svg>
        </button>
      </div>

      {/* Dialect/Language Selector Popover */}
      {showSelector && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setShowSelector(false)} />
          <div
            ref={selectorRef}
            className="absolute bottom-full left-0 mb-1 z-50 w-[260px] max-h-[320px] overflow-y-auto rounded-[10px] border border-border2 bg-bg-2 shadow-[0_8px_24px_rgba(0,0,0,0.4)] p-1.5"
          >
            <div className="px-2 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-text3 border-b border-border mb-1">
              Voice / Dialect Selector
            </div>
            {TTS_PROFILES.map((profile) => (
              <button
                key={profile.label}
                className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-[6px] text-[11px] transition-colors text-left ${
                  ttsOptions.voice === profile.voice && ttsOptions.language === profile.language
                    ? 'bg-accent/10 text-accent'
                    : 'text-text2 hover:bg-bg-3'
                }`}
                onClick={() => {
                  setTtsOptions({
                    ...ttsOptions,
                    voice: profile.voice,
                    engine: profile.engine,
                    language: profile.language,
                  });
                  setShowSelector(false);
                }}
              >
                <div className="flex-1">
                  <div className="font-medium">{profile.label}</div>
                  <div className="text-[9px] text-text3 mt-0.5">
                    {profile.engine} &middot; {profile.language}
                  </div>
                </div>
                {ttsOptions.voice === profile.voice && ttsOptions.language === profile.language && (
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                  </svg>
                )}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );

  return compact ? (
    <div className="relative">
      {button}
      {showSelector && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setShowSelector(false)} />
          <div
            ref={selectorRef}
            className="absolute bottom-full right-0 mb-1 z-50 w-[240px] max-h-[300px] overflow-y-auto rounded-[10px] border border-border2 bg-bg-2 shadow-[0_8px_24px_rgba(0,0,0,0.4)] p-1.5"
          >
            <div className="px-2 py-1.5 text-[9px] font-semibold uppercase tracking-wider text-text3 border-b border-border mb-1">
              Voice / Dialect
            </div>
            {TTS_PROFILES.map((profile) => (
              <button
                key={profile.label}
                className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-[5px] text-[10px] transition-colors text-left ${
                  ttsOptions.voice === profile.voice && ttsOptions.language === profile.language
                    ? 'bg-accent/10 text-accent'
                    : 'text-text2 hover:bg-bg-3'
                }`}
                onClick={() => {
                  setTtsOptions({
                    ...ttsOptions,
                    voice: profile.voice,
                    engine: profile.engine,
                    language: profile.language,
                  });
                  setShowSelector(false);
                }}
              >
                <span className="flex-1">{profile.label}</span>
                {ttsOptions.voice === profile.voice && ttsOptions.language === profile.language && (
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                  </svg>
                )}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  ) : button;
}
