import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../authService', () => ({
  getUid: vi.fn(() => 'user-1'),
  isSignedIn: vi.fn(() => true),
}));

vi.mock('../puter', () => ({
  getPuter: vi.fn(() => ({
    auth: {
      isSignedIn: vi.fn(() => true),
      getMonthlyUsage: vi.fn(async () => ({
        allowanceInfo: { monthUsageAllowance: 100_000_000, remaining: 80_000_000 },
        usage: { 'puter-chat': { cost: 20_000_000, count: 5, units: 1000 } },
      })),
    },
  })),
}));

import { getUsageState, subscribeUsage, refreshUsage, clearUsage, formatDollars } from '../usageStore';

describe('usageStore', () => {
  beforeEach(() => {
    clearUsage();
  });

  it('formats dollars with 4 decimals under $0.01', () => {
    expect(formatDollars(0.005)).toBe('$0.0050');
    expect(formatDollars(1.5)).toBe('$1.50');
  });

  it('refreshes from getMonthlyUsage and converts microcents', async () => {
    await refreshUsage(true);
    const s = getUsageState();
    expect(s.status).toBe('ok');
    expect(s.allowance).toBe(1);
    expect(s.remaining).toBe(0.8);
    expect(s.used).toBeCloseTo(0.2);
    expect(s.perApi['puter-chat'].cost).toBe(0.2);
    expect(s.perApi['puter-chat'].count).toBe(5);
  });

  it('clears store on clearUsage', async () => {
    await refreshUsage(true);
    clearUsage();
    const s = getUsageState();
    expect(s.allowance).toBe(0);
    expect(s.remaining).toBe(0);
    expect(s.perApi).toEqual({});
  });

  it('notifies subscribers', async () => {
    const cb = vi.fn();
    const unsub = subscribeUsage(cb);
    await refreshUsage(true);
    expect(cb).toHaveBeenCalled();
    unsub();
  });
});
