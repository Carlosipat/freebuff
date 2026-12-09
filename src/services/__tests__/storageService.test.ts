import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { kv } = vi.hoisted(() => ({
  kv: {
    get: vi.fn(),
    set: vi.fn(),
    del: vi.fn(),
    list: vi.fn(),
  },
}));

const { isSignedIn } = vi.hoisted(() => ({ isSignedIn: vi.fn() }));

vi.mock('../puter', () => ({ getPuter: () => ({ kv }) }));
vi.mock('../authService', () => ({ isSignedIn }));

import { kvGet, kvSet, kvDel, kvList } from '../storageService';

/** A request that never resolves — the signed-in network failure mode. */
function hang<T>(): Promise<T> {
  return new Promise<T>(() => {});
}

describe('storageService KV', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    vi.useFakeTimers();
    isSignedIn.mockReturnValue(true);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('signed in', () => {
    it('falls back to the cache when a KV get never settles', async () => {
      localStorage.setItem('__cache_retrai:probe', JSON.stringify('cached-value'));
      kv.get.mockReturnValue(hang());

      const pending = kvGet('retrai:probe');
      await vi.advanceTimersByTimeAsync(8_000);

      await expect(pending).resolves.toBe('cached-value');
      expect(kv.get).toHaveBeenCalledWith('retrai:probe');
    });

    it('resolves undefined when a KV get hangs and nothing is cached', async () => {
      kv.get.mockReturnValue(hang());

      const pending = kvGet('retrai:missing');
      await vi.advanceTimersByTimeAsync(8_000);

      await expect(pending).resolves.toBeUndefined();
    });

    it('rejects a hung KV set instead of blocking the caller forever', async () => {
      kv.set.mockReturnValue(hang());

      const pending = kvSet('retrai:probe', 'value');
      const settled = expect(pending).rejects.toThrow(/timed out/);
      await vi.advanceTimersByTimeAsync(8_000);

      await settled;
    });

    it('returns an empty list when a KV list hangs', async () => {
      kv.list.mockReturnValue(hang());

      const pending = kvList('retrai:*');
      await vi.advanceTimersByTimeAsync(8_000);

      await expect(pending).resolves.toEqual([]);
    });
  });

  describe('signed out', () => {
    beforeEach(() => {
      isSignedIn.mockReturnValue(false);
    });

    it('reads the cache without calling Puter KV', async () => {
      localStorage.setItem('__cache_retrai:memory:summary:guest', JSON.stringify('cached summary'));

      await expect(kvGet('retrai:memory:summary:guest')).resolves.toBe('cached summary');
      expect(kv.get).not.toHaveBeenCalled();
    });

    it('writes to the cache without calling Puter KV', async () => {
      await expect(kvSet('retrai:memory:summary:guest', 'new summary')).resolves.toBe('new summary');

      expect(kv.set).not.toHaveBeenCalled();
      await expect(kvGet('retrai:memory:summary:guest')).resolves.toBe('new summary');
    });

    it('deletes from the cache without calling Puter KV', async () => {
      localStorage.setItem('__cache_retrai:memory:probe', JSON.stringify('cached'));

      await kvDel('retrai:memory:probe');

      expect(kv.del).not.toHaveBeenCalled();
      expect(localStorage.getItem('__cache_retrai:memory:probe')).toBeNull();
    });

    it('returns no keys for a list without calling Puter KV', async () => {
      await expect(kvList('retrai:memory:*')).resolves.toEqual([]);
      expect(kv.list).not.toHaveBeenCalled();
    });

    it('does NOT bypass non-memory keys (stays on the normal path)', async () => {
      kv.get.mockReturnValue(hang());
      localStorage.setItem('__cache_retrai:probe', JSON.stringify('cached'));

      const pending = kvGet('retrai:probe');
      await vi.advanceTimersByTimeAsync(8_000);

      // Falls through to KV, times out, then cache fallback.
      await expect(pending).resolves.toBe('cached');
      expect(kv.get).toHaveBeenCalledWith('retrai:probe');
    });

    it('does NOT bypass when signed-in state is unknown (fail-closed)', async () => {
      isSignedIn.mockImplementation(() => { throw new Error('puter not ready'); });
      kv.get.mockReturnValue(hang());
      localStorage.setItem('__cache_retrai:memory:summary:guest', JSON.stringify('cached'));

      const pending = kvGet('retrai:memory:summary:guest');
      await vi.advanceTimersByTimeAsync(8_000);

      await expect(pending).resolves.toBe('cached');
      expect(kv.get).toHaveBeenCalledWith('retrai:memory:summary:guest');
    });
  });
});
