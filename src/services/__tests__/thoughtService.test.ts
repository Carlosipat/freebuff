import { describe, it, expect } from 'vitest';
import {
  injectExtendedThinkingPrompt,
  getDefaultThinkingConfig,
  isThinkingCompatible,
  getThinkingBudgetInstruction,
} from '../thoughtService';
import type { ExtendedThinkingConfig } from '../thoughtService';

describe('Extended Thinking (thoughtService)', () => {
  const userMsg = 'What is 2+2?';

  describe('injectExtendedThinkingPrompt', () => {
    it('returns original message when thinking is disabled', () => {
      const config: ExtendedThinkingConfig = {
        enabled: false,
        budget: 'low',
        visible: true,
      };
      const result = injectExtendedThinkingPrompt(userMsg, config);
      expect(result).toBe(userMsg);
    });

    it('injects low-budget thinking instructions', () => {
      const config: ExtendedThinkingConfig = {
        enabled: true,
        budget: 'low',
        visible: true,
      };
      const result = injectExtendedThinkingPrompt(userMsg, config);
      expect(result).toContain('50-100 tokens');
      expect(result).toContain(userMsg);
    });

    it('injects medium-budget thinking instructions', () => {
      const config: ExtendedThinkingConfig = {
        enabled: true,
        budget: 'medium',
        visible: true,
      };
      const result = injectExtendedThinkingPrompt(userMsg, config);
      expect(result).toContain('200-300 tokens');
      expect(result).toContain(userMsg);
    });

    it('injects high-budget thinking instructions', () => {
      const config: ExtendedThinkingConfig = {
        enabled: true,
        budget: 'high',
        visible: true,
      };
      const result = injectExtendedThinkingPrompt(userMsg, config);
      expect(result).toContain('500+ tokens');
      expect(result).toContain(userMsg);
    });

    it('includes extended thinking XML tags', () => {
      const result = injectExtendedThinkingPrompt(userMsg, {
        enabled: true,
        budget: 'medium',
        visible: true,
      });
      expect(result).toContain('<EXTENDED_THINKING>');
      expect(result).toContain('</EXTENDED_THINKING>');
    });

    it('includes visible-to-user true indicator', () => {
      const result = injectExtendedThinkingPrompt(userMsg, {
        enabled: true,
        budget: 'medium',
        visible: true,
      });
      expect(result).toContain('Visible to User: true');
    });

    it('includes visible-to-user false indicator', () => {
      const result = injectExtendedThinkingPrompt(userMsg, {
        enabled: true,
        budget: 'medium',
        visible: false,
      });
      expect(result).toContain('Visible to User: false');
    });

    it('includes thinking questions', () => {
      const result = injectExtendedThinkingPrompt(userMsg, {
        enabled: true,
        budget: 'medium',
        visible: true,
      });
      expect(result).toContain('What is being asked?');
      expect(result).toContain('What are edge cases?');
    });
  });

  describe('getDefaultThinkingConfig', () => {
    it('returns enabled with medium budget and visible true', () => {
      const config = getDefaultThinkingConfig();
      expect(config.enabled).toBe(true);
      expect(config.budget).toBe('medium');
      expect(config.visible).toBe(true);
    });
  });

  describe('getThinkingBudgetInstruction', () => {
    it('returns low budget instruction', () => {
      const instruction = getThinkingBudgetInstruction('low');
      expect(instruction).toContain('50-100 tokens');
    });

    it('returns medium budget instruction', () => {
      const instruction = getThinkingBudgetInstruction('medium');
      expect(instruction).toContain('200-300 tokens');
    });

    it('returns high budget instruction', () => {
      const instruction = getThinkingBudgetInstruction('high');
      expect(instruction).toContain('500+ tokens');
    });
  });

  describe('isThinkingCompatible', () => {
    it('returns true for unknown models', () => {
      expect(isThinkingCompatible('unknown-model')).toBe(true);
    });

    it('returns true when no model specified', () => {
      expect(isThinkingCompatible()).toBe(true);
    });

    it('returns true for all supported models', () => {
      expect(isThinkingCompatible('deepseek/deepseek-v4-flash')).toBe(true);
    });
  });
});
