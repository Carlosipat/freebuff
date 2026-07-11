/**
 * PuterErrorBoundary.tsx — Specialized error boundary for Puter API failures.
 *
 * Wraps components that depend on Puter.js (FS, KV, AI, Auth, Hosting).
 * Shows a friendly fallback when Puter operations fail, with retry
 * and sign-in guidance. Silently handles transient errors with auto-retry.
 */

import { Component, type ReactNode, type ErrorInfo } from 'react';

interface Props {
  children: ReactNode;
  name?: string;
  fallback?: ReactNode;
  /** Whether to auto-retry on error (default: true) */
  autoRetry?: boolean;
  /** How long to wait before retrying (ms, default: 5000) */
  retryDelay?: number;
}

interface State {
  hasError: boolean;
  error?: Error;
  /** Timestamp of the last error — used for cooldown */
  lastErrorAt: number;
}

export class PuterErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, lastErrorAt: 0 };
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error, lastErrorAt: Date.now() };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[PuterErrorBoundary${this.props.name ? ':' + this.props.name : ''}]`, error, info);
  }

  componentWillUnmount() {
    if (this.retryTimer) clearTimeout(this.retryTimer);
  }

  private handleRetry = () => {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    this.setState({ hasError: false, error: undefined });
  };

  private handleAutoRetry = () => {
    const delay = this.props.retryDelay ?? 5000;
    this.retryTimer = setTimeout(() => {
      this.setState({ hasError: false, error: undefined });
    }, delay);
  };

  render() {
    if (this.state.hasError) {
      // If auto-retry is enabled, schedule a retry
      if (this.props.autoRetry !== false && !this.retryTimer) {
        this.handleAutoRetry();
      }

      const errorMsg = this.state.error?.message || '';
      const isAuthError = errorMsg.toLowerCase().includes('auth') ||
        errorMsg.toLowerCase().includes('sign in') ||
        errorMsg.toLowerCase().includes('token');
      const isRateLimit = errorMsg.toLowerCase().includes('rate limit') ||
        errorMsg.toLowerCase().includes('too many') ||
        errorMsg.toLowerCase().includes('slow down');
      const isNetwork = errorMsg.toLowerCase().includes('network') ||
        errorMsg.toLowerCase().includes('fetch') ||
        errorMsg.toLowerCase().includes('econnrefused') ||
        errorMsg.toLowerCase().includes('timeout');

      // Allow custom fallback
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <div className="flex flex-col items-center justify-center h-full gap-4 p-8">
          {/* Icon */}
          <div className="w-14 h-14 rounded-full bg-[rgba(239,68,68,0.1)] flex items-center justify-center">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth={1.8}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z" />
            </svg>
          </div>

          {/* Title */}
          <div className="text-center">
            <h3 className="text-[15px] font-semibold text-text mb-1">
              {isAuthError ? 'Puter Authentication Required' :
               isRateLimit ? 'Puter Rate Limit Reached' :
               isNetwork ? 'Puter Connection Lost' :
               'Puter API Error'}
            </h3>
            <p className="text-[13px] text-text3 max-w-[360px] leading-relaxed">
              {isAuthError ? (
                'This feature requires a Puter account. Sign in to access cloud storage, AI models, and more.'
              ) : isRateLimit ? (
                'Puter is temporarily rate-limiting requests. Please wait a moment and try again. Requests are queued and will resume automatically.'
              ) : isNetwork ? (
                'Cannot connect to Puter servers. Check your internet connection and try again.'
              ) : (
                <>Something went wrong with Puter. This is typically transient.
                {this.props.name && <span> Section: <strong className="text-text2">{this.props.name}</strong>.</span>}</>
              )}
            </p>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2.5">
            {isAuthError ? (
              <button
                className="px-4 py-2 rounded-[8px] text-[13px] font-semibold text-white bg-accent hover:bg-accent2 transition-colors"
                onClick={async () => {
                  this.handleRetry();
                  try {
                    const { signIn: puterSignIn } = await import('@/services/authService');
                    puterSignIn().catch(() => {});
                  } catch { /* signIn failed silently */ }
                }}
              >
                Sign in with Puter
              </button>
            ) : (
              <button
                className="px-4 py-2 rounded-[8px] text-[13px] font-semibold text-white bg-accent hover:bg-accent2 transition-colors"
                onClick={this.handleRetry}
              >
                Retry
              </button>
            )}
            {!isAuthError && (
              <span className="text-[11px] text-text3">
                {this.props.autoRetry !== false ? 'Auto-retrying...' : ''}
              </span>
            )}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
