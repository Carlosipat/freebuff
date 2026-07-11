import type { Page } from '@playwright/test';

/**
 * Block the real Puter SDK from loading (CDN script in index.html)
 * and install a mock `window.puter` that simulates an authenticated user.
 *
 * The mock includes:
 * - A real-looking user object so boot/auth checks succeed
 * - A KV store pre-populated with settings (onboardingCompleted: true)
 *   so the onboarding modal does NOT appear
 * - A file system stub that returns empty data gracefully
 * - A polling interval that dispatches retrai-request-new-chat every
 *   500ms until a session is created, ensuring the event doesn't fire
 *   before React mounts its event listener.
 */
export async function mockPuterAuth(page: Page): Promise<void> {
  // Block the real Puter SDK CDN script from loading
  await page.route('**/js.puter.com/**', async (route) => {
    await route.abort();
  });

  // Install mock puter before page scripts load.
  // Uses Object.defineProperty with writable:false to prevent the
  // inline <script>window.puter={quiet:true};</script> in index.html
  // from overwriting our mock.
  await page.addInitScript(() => {
    const MOCK_UID = 'e2e-test-user-uuid';

    const mockUser = {
      uuid: MOCK_UID,
      id: 'e2e-test-user-id',
      username: 'e2e-tester',
      name: 'E2E Tester',
      email: 'e2e@test.local',
    };

    // In-memory KV store with pre-populated settings
    const kvStore: Record<string, unknown> = {
      [`retrai:settings:${MOCK_UID}:onboardingCompleted`]: true,
      [`retrai:settings:${MOCK_UID}:theme`]: 'dark',
      [`retrai:settings:${MOCK_UID}:displayName`]: 'E2E Tester',
      [`retrai:settings:${MOCK_UID}:nickname`]: 'E2E Tester',
    };

    let sessionCreated = false;

    Object.defineProperty(window, 'puter', {
      value: {
        auth: {
          isSignedIn: () => true,
          getUser: async () => mockUser,
          signIn: async () => mockUser,
          signOut: async () => {},
        },
        ai: {},
        kv: {
          get: async (key: string) => (kvStore as any)[key] ?? null,
          set: async (key: string, value: unknown) => {
            (kvStore as any)[key] = value;
          },
          list: async () => [],
          delete: async (key: string) => {
            delete (kvStore as any)[key];
          },
        },
        fs: {
          read: async () => null,
          write: async () => {},
          delete: async () => {},
          list: async () => [],
          exists: async () => false,
        },
        ui: {
          alert: async () => {},
          showSpinner: () => ({ dismiss: () => {} }),
        },
        app: {
          getUID: () => MOCK_UID,
        },
        quiet: true,
      },
      writable: false,
      configurable: false,
    });

    // Poll for the new-chat event listener to be ready.
    // The MutationObserver approach fires before MainLayout's useEffect
    // registers the event listener. Polling every 500ms ensures the event
    // is eventually caught.
    const createSessionInterval = setInterval(() => {
      if (sessionCreated) {
        clearInterval(createSessionInterval);
        return;
      }
      window.dispatchEvent(new CustomEvent('retrai-request-new-chat'));
    }, 500);

    // Listen for the new-chat confirmation to stop polling
    window.addEventListener('retrai-new-chat', () => {
      sessionCreated = true;
    });

    // Stop polling after 15 seconds as a safety net
    setTimeout(() => {
      clearInterval(createSessionInterval);
    }, 15_000);
  });
}
