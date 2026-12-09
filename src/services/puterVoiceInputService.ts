/**
 * puterVoiceInputService.ts — Voice input via MediaRecorder + Puter STT
 *
 * Records audio from the microphone, then transcribes it with
 * puter.ai.speech2txt. Exposes the same shape as voiceInputService so
 * ChatView can swap implementations.
 */

export type VoiceInputState = 'idle' | 'listening' | 'error' | 'unsupported';

export interface VoiceInputCallbacks {
  onInterim?: (text: string) => void;
  onFinal?: (text: string) => void;
  onStateChange?: (state: VoiceInputState, error?: string) => void;
  onError?: (error: string) => void;
}

export function isPuterVoiceSupported(): boolean {
  return typeof navigator !== 'undefined'
    && !!navigator.mediaDevices
    && typeof navigator.mediaDevices.getUserMedia === 'function'
    && typeof MediaRecorder !== 'undefined'
    && typeof (window as any)?.puter?.ai?.speech2txt === 'function';
}

let mediaRecorder: MediaRecorder | null = null;
let chunks: Blob[] = [];
let currentState: VoiceInputState = 'idle';
let currentCallbacks: VoiceInputCallbacks | null = null;
let stream: MediaStream | null = null;

function notify(state: VoiceInputState, error?: string) {
  currentState = state;
  currentCallbacks?.onStateChange?.(state, error);
}

export function createPuterVoiceInput() {
  return {
    get state() { return currentState; },
    get supported() { return isPuterVoiceSupported(); },
    async start(callbacks?: VoiceInputCallbacks) {
      if (currentState === 'listening') return;
      currentCallbacks = callbacks || null;
      if (!isPuterVoiceSupported()) {
        const msg = 'Voice input is not supported in this browser. Try Chrome, Edge, or Safari.';
        notify('unsupported', msg);
        callbacks?.onError?.(msg);
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (err: any) {
        const msg = err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError'
          ? 'Microphone access denied. Allow microphone access in your browser settings.'
          : `Could not access microphone: ${err?.message || 'Unknown error'}`;
        notify('error', msg);
        callbacks?.onError?.(msg);
        return;
      }
      chunks = [];
      try {
        mediaRecorder = new MediaRecorder(stream, {
          mimeType: MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
            ? 'audio/webm;codecs=opus'
            : 'audio/webm',
        });
      } catch {
        mediaRecorder = new MediaRecorder(stream);
      }
      mediaRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };
      mediaRecorder.onstop = async () => {
        const blob = new Blob(chunks, { type: mediaRecorder?.mimeType || 'audio/webm' });
        chunks = [];
        if (stream) {
          stream.getTracks().forEach(t => t.stop());
          stream = null;
        }
        notify('idle');
        currentCallbacks?.onInterim?.('Transcribing…');
        try {
          const puter = (window as any).puter;
          const result = await puter.ai.speech2txt(blob);
          const text = (result && (result.text || result.transcript)) || (typeof result === 'string' ? result : '');
          if (text) {
            currentCallbacks?.onFinal?.(text);
          } else {
            currentCallbacks?.onError?.('No speech detected.');
          }
        } catch (err: any) {
          const msg = `Transcription failed: ${err?.message || 'Unknown error'}`;
          currentCallbacks?.onError?.(msg);
          notify('error', msg);
        } finally {
          currentCallbacks?.onInterim?.('');
        }
      };
      mediaRecorder.start();
      notify('listening');
      callbacks?.onInterim?.('Listening…');
    },
    stop() {
      if (mediaRecorder && mediaRecorder.state !== 'inactive') {
        try { mediaRecorder.stop(); } catch { /* ignore */ }
      } else {
        if (stream) {
          stream.getTracks().forEach(t => t.stop());
          stream = null;
        }
        notify('idle');
      }
      mediaRecorder = null;
    },
    toggle(callbacks?: VoiceInputCallbacks) {
      if (currentState === 'listening') {
        this.stop();
      } else {
        this.start(callbacks);
      }
    },
  };
}
