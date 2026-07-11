/**
 * voiceInputService.ts — Browser Speech-to-Text (Voice Input)
 *
 * Wraps the Web Speech API (SpeechRecognition) to provide real-time
 * voice-to-text transcription. Supports interim results for live preview,
 * automatic restart for continuous dictation, and error handling for
 * common failure modes.
 *
 * Browser support: Chrome, Edge, Safari (webkit prefix), Firefox (behind flag).
 * Falls back gracefully with descriptive error messages.
 */

// ─── Web Speech API Type Declarations ───
// (Inlined here instead of a separate .d.ts since only this file uses them)

declare class SpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  grammars: SpeechGrammarList;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onstart: (() => void) | null;
}

interface SpeechRecognitionEvent extends Event {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultList;
}

interface SpeechRecognitionResultList {
  readonly length: number;
  item(index: number): SpeechRecognitionResult;
  [index: number]: SpeechRecognitionResult;
}

interface SpeechRecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  item(index: number): SpeechRecognitionAlternative;
  [index: number]: SpeechRecognitionAlternative;
}

interface SpeechRecognitionAlternative {
  readonly transcript: string;
  readonly confidence: number;
}

interface SpeechRecognitionErrorEvent extends Event {
  readonly error: string;
  readonly message: string;
}

interface SpeechGrammarList {
  readonly length: number;
  item(index: number): SpeechGrammar;
  [index: number]: SpeechGrammar;
  addFromString(string: string, weight?: number): void;
  addFromURI(src: string, weight?: number): void;
}

interface SpeechGrammar {
  src: string;
  weight: number;
}

// ─── Types ───

export type VoiceInputState = 'idle' | 'listening' | 'error' | 'unsupported';

export interface VoiceInputCallbacks {
  /** Called with each interim (partial) transcript during speech */
  onInterim?: (text: string) => void;
  /** Called with the final transcript when speech ends */
  onFinal?: (text: string) => void;
  /** Called when the state changes */
  onStateChange?: (state: VoiceInputState, error?: string) => void;
  /** Called when a speech recognition error occurs */
  onError?: (error: string) => void;
}

export interface VoiceInputService {
  /** Current state of the voice input */
  readonly state: VoiceInputState;
  /** Whether the browser supports speech recognition */
  readonly supported: boolean;
  /** Start listening for speech */
  start(callbacks?: VoiceInputCallbacks): void;
  /** Stop listening */
  stop(): void;
  /** Toggle listening on/off */
  toggle(callbacks?: VoiceInputCallbacks): void;
}

// ─── Speech Recognition Detection ───

function getSpeechRecognition(): typeof SpeechRecognition | null {
  if (typeof window === 'undefined') return null;
  const SpeechRecognition =
    (window as any).SpeechRecognition ||
    (window as any).webkitSpeechRecognition ||
    null;
  return SpeechRecognition || null;
}

/** Check if speech recognition is supported in this browser */
export function isSpeechSupported(): boolean {
  return getSpeechRecognition() !== null;
}

// ─── Service Implementation ───

let _recognition: SpeechRecognition | null = null;
let _currentState: VoiceInputState = 'idle';
let _currentCallbacks: VoiceInputCallbacks | null = null;
let _restartTimer: ReturnType<typeof setTimeout> | null = null;
let _stopRequested = false;

const stateListeners = new Set<(state: VoiceInputState, error?: string) => void>();

/** Notify all state listeners */
function notifyState(state: VoiceInputState, error?: string): void {
  _currentState = state;
  stateListeners.forEach(fn => fn(state, error));
  _currentCallbacks?.onStateChange?.(state, error);
}

/**
 * Create and configure a SpeechRecognition instance.
 */
function createRecognition(): SpeechRecognition | null {
  const SpeechRecognition = getSpeechRecognition();
  if (!SpeechRecognition) return null;

  const recognition = new SpeechRecognition();
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.lang = 'en-US';
  recognition.maxAlternatives = 1;

  return recognition;
}

/**
 * Handle speech recognition results.
 */
function handleResult(event: SpeechRecognitionEvent): void {
  let interimText = '';
  let finalText = '';

  for (let i = event.resultIndex; i < event.results.length; i++) {
    const result = event.results[i];
    const transcript = result[0]?.transcript || '';

    if (result.isFinal) {
      finalText += transcript;
    } else {
      interimText += transcript;
    }
  }

  // Send interim results for live preview
  if (interimText) {
    _currentCallbacks?.onInterim?.(interimText);
  }

  // Send final results
  if (finalText) {
    _currentCallbacks?.onFinal?.(finalText);
  }
}

/**
 * Handle speech recognition end.
 * Automatically restarts if continuous mode and stop wasn't explicitly requested.
 */
function handleEnd(): void {
  if (_stopRequested) {
    notifyState('idle');
    return;
  }

  // Auto-restart for continuous listening
  if (_currentState === 'listening' && _recognition && !_stopRequested) {
    _restartTimer = setTimeout(() => {
      try {
        _recognition?.start();
      } catch {
        notifyState('error', 'Failed to restart speech recognition');
      }
    }, 100);
  } else {
    notifyState('idle');
  }
}

/**
 * Handle speech recognition errors.
 */
function handleError(event: SpeechRecognitionErrorEvent): void {
  const errorMap: Record<string, string> = {
    'no-speech': 'No speech detected. Try speaking again.',
    'aborted': 'Voice input was aborted.',
    'audio-capture': 'No microphone found. Check your microphone connection.',
    'network': 'Network error. Speech recognition requires an internet connection.',
    'not-allowed': 'Microphone access denied. Allow microphone access in your browser settings.',
    'service-not-allowed': 'Speech recognition service is not available.',
    'bad-grammar': 'Speech recognition grammar error.',
    'language-not-supported': 'Language is not supported.',
  };

  const message = errorMap[event.error] || `Speech recognition error: ${event.error}`;
  _currentCallbacks?.onError?.(message);
  notifyState('error', message);
}

// ─── Public API ───

/**
 * Create a voice input service instance.
 */
export function createVoiceInput(): VoiceInputService {
  const service: VoiceInputService = {
    get state(): VoiceInputState {
      return _currentState;
    },

    get supported(): boolean {
      return isSpeechSupported();
    },

    start(callbacks?: VoiceInputCallbacks) {
      if (_currentState === 'listening') return;

      const SpeechRecognition = getSpeechRecognition();
      if (!SpeechRecognition) {
        notifyState('unsupported', 'Speech recognition is not supported in this browser. Try Chrome, Edge, or Safari.');
        return;
      }

      _currentCallbacks = callbacks || null;
      _stopRequested = false;

      // Clean up any previous instance
      if (_recognition) {
        try { _recognition.abort(); } catch { /* ignore */ }
        _recognition = null;
      }

      if (_restartTimer) {
        clearTimeout(_restartTimer);
        _restartTimer = null;
      }

      const recognition = createRecognition();
      if (!recognition) {
        notifyState('unsupported', 'Failed to create speech recognition instance.');
        return;
      }

      recognition.onresult = handleResult;
      recognition.onend = handleEnd;
      recognition.onerror = handleError;

      try {
        recognition.start();
        _recognition = recognition;
        notifyState('listening');
      } catch (err: any) {
        notifyState('error', `Failed to start voice input: ${err.message || 'Unknown error'}`);
      }
    },

    stop() {
      _stopRequested = true;

      if (_restartTimer) {
        clearTimeout(_restartTimer);
        _restartTimer = null;
      }

      if (_recognition) {
        try {
          _recognition.stop();
        } catch { /* ignore */ }
        _recognition = null;
      }

      notifyState('idle');
    },

    toggle(callbacks?: VoiceInputCallbacks) {
      if (_currentState === 'listening') {
        service.stop();
      } else {
        service.start(callbacks);
      }
    },
  };

  return service;
}

/**
 * Subscribe to voice input state changes.
 */
export function onVoiceInputState(fn: (state: VoiceInputState, error?: string) => void): () => void {
  stateListeners.add(fn);
  return () => stateListeners.delete(fn);
}

/**
 * Get the current voice input state.
 */
export function getVoiceInputState(): VoiceInputState {
  return _currentState;
}
