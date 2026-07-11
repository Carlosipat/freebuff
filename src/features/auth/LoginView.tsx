import { useState } from 'react';
import { useApp } from '@/context/AppContext';
import * as authService from '@/services/authService';

export function LoginView() {
  const { actions } = useApp();
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSignIn() {
    setSigningIn(true);
    setError(null);
    try {
      await actions.signIn();
    } catch (err: any) {
      const msg = err?.message || 'Sign in failed. Please try again.';
      setError(msg);
      console.error('Sign in error:', err);
    } finally {
      setSigningIn(false);
    }
  }

  async function handleGuestContinue() {
    await actions.setGuestMode();
  }

  return (
    <div className="fixed inset-0 bg-bg z-[9999] flex items-center justify-center">
      <div
        className="bg-bg-2 border border-border2 rounded-[16px] p-9 px-8"
        style={{ width: 'min(420px, 92vw)' }}
      >
        <div className="flex items-center gap-2.5 justify-center mb-6">
          <div className="w-10 h-10 bg-accent rounded-[10px] flex items-center justify-center font-extrabold text-[18px] text-white overflow-hidden">
            <img src="/icon-192.png" className="w-full h-full object-cover rounded-[8px]" alt="Retrai" />
          </div>
          <span className="text-[22px] font-bold text-accent">Retrai</span>
        </div>

        <div className="text-[18px] font-bold text-center mb-1.5 tracking-tight">
          Welcome to Retrai
        </div>
        <div className="text-[13px] text-text3 text-center mb-6">
          Sign in with Puter to continue your conversations
        </div>

        {error && (
          <div className="bg-[rgba(239,68,68,0.1)] border border-[rgba(239,68,68,0.2)] rounded-[8px] p-2.5 text-[12px] text-[#f87171] mb-3 text-center">
            {error}
          </div>
        )}

        <button
          className="w-full py-2.5 rounded-[8px] font-bold text-[14px] cursor-pointer transition-all active:scale-[0.98] mb-2.5 flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
          style={{
            background: signingIn ? 'var(--bg4)' : 'var(--accent)',
            color: '#fff',
            border: 'none',
          }}
          onClick={handleSignIn}
          disabled={signingIn}
        >
          <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" style={{ verticalAlign: 'middle' }}>
            <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z" />
          </svg>
          {signingIn ? 'Signing in…' : 'Sign in with Puter'}
        </button>

        <div className="text-center text-[13px] text-text3 mt-3.5">
          Just browsing?{' '}
          <span
            className="text-accent font-medium cursor-pointer hover:underline"
            onClick={handleGuestContinue}
          >
            Continue as Guest
          </span>
        </div>
      </div>
    </div>
  );
}
