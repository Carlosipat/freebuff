import { describe, it, expect } from 'vitest';
import { normalizePuterError } from '../aiService';

describe('normalizePuterError', () => {
  it('marks insufficient_funds errors', () => {
    const err = new Error('insufficient_funds');
    const out = normalizePuterError(err);
    expect((out as any).code).toBe('insufficient_funds');
    expect(out.message).toContain("used this month's credits");
  });

  it('marks 402 errors', () => {
    const err = new Error('Request failed with status 402');
    const out = normalizePuterError(err);
    expect((out as any).code).toBe('insufficient_funds');
  });

  it('passes through other errors', () => {
    const err = new Error('timeout');
    const out = normalizePuterError(err);
    expect(out).toBe(err);
    expect((out as any).code).toBeUndefined();
  });
});
