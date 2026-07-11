import { describe, it, expect } from 'vitest';
import {
  CodeSchema,
  ArticleSchema,
  AnalysisSchema,
  generateStructuredPrompt,
} from '../structuredOutputService';

/** Helper: assert that a value is a non-null object (safer than 'as' casts) */
function expectObject(v: unknown): asserts v is Record<string, unknown> {
  expect(v).toBeTruthy();
  expect(typeof v).toBe('object');
}

describe('Structured Outputs (structuredOutputService)', () => {
  describe('CodeSchema', () => {
    it('has the correct shape', () => {
      expect(CodeSchema.type).toBe('object');
      expectObject(CodeSchema.properties);
      expect(CodeSchema.properties).toHaveProperty('language');
      expect(CodeSchema.properties).toHaveProperty('code');
      expect(CodeSchema.properties).toHaveProperty('explanation');
      expect(CodeSchema.properties).toHaveProperty('imports');
    });

    it('has language as string', () => {
      const props = CodeSchema.properties as Record<string, { type?: string }>;
      expect(props.language?.type).toBe('string');
    });

    it('has imports as array of strings', () => {
      const props = CodeSchema.properties as Record<string, { type?: string; items?: { type?: string } }>;
      expect(props.imports?.type).toBe('array');
      expect(props.imports?.items?.type).toBe('string');
    });

    it('has required fields', () => {
      const req = CodeSchema.required as string[] | undefined;
      expect(req).toContain('language');
      expect(req).toContain('code');
      expect(req).toContain('explanation');
    });

    it('does not allow additional properties', () => {
      expect((CodeSchema as Record<string, unknown>).additionalProperties).toBe(false);
    });
  });

  describe('ArticleSchema', () => {
    it('has the correct shape', () => {
      expect(ArticleSchema.type).toBe('object');
      expectObject(ArticleSchema.properties);
      expect(ArticleSchema.properties).toHaveProperty('title');
      expect(ArticleSchema.properties).toHaveProperty('sections');
      expect(ArticleSchema.properties).toHaveProperty('summary');
    });

    it('has sections as array of objects', () => {
      const props = ArticleSchema.properties as Record<string, { type?: string; items?: { type?: string } }>;
      expect(props.sections?.type).toBe('array');
      expect(props.sections?.items?.type).toBe('object');
    });

    it('has sections with heading and content', () => {
      const props = ArticleSchema.properties as Record<string, { type?: string; items?: { properties?: Record<string, unknown> } }>;
      const sectionItems = props.sections?.items;
      expectObject(sectionItems?.properties);
      expect(sectionItems?.properties).toHaveProperty('heading');
      expect(sectionItems?.properties).toHaveProperty('content');
    });

    it('has optional sources field', () => {
      const props = ArticleSchema.properties as Record<string, { type?: string }>;
      expect(props.sources?.type).toBe('array');
      const req = ArticleSchema.required as string[] | undefined;
      expect(req).not.toContain('sources');
    });

    it('does not allow additional properties', () => {
      expect((ArticleSchema as Record<string, unknown>).additionalProperties).toBe(false);
    });
  });

  describe('AnalysisSchema', () => {
    it('has the correct shape', () => {
      expect(AnalysisSchema.type).toBe('object');
      expectObject(AnalysisSchema.properties);
      expect(AnalysisSchema.properties).toHaveProperty('summary');
      expect(AnalysisSchema.properties).toHaveProperty('keyPoints');
      expect(AnalysisSchema.properties).toHaveProperty('recommendations');
      expect(AnalysisSchema.properties).toHaveProperty('confidence');
    });

    it('has confidence as number within valid range', () => {
      const props = AnalysisSchema.properties as Record<string, { type?: string; minimum?: number; maximum?: number }>;
      expect(props.confidence?.type).toBe('number');
      expect(props.confidence?.minimum).toBe(0);
      expect(props.confidence?.maximum).toBe(1);
    });

    it('has all fields required', () => {
      const req = AnalysisSchema.required as string[] | undefined;
      expect(req).toContain('summary');
      expect(req).toContain('keyPoints');
      expect(req).toContain('recommendations');
      expect(req).toContain('confidence');
    });
  });

  describe('generateStructuredPrompt', () => {
    it('generates prompt with schema JSON', () => {
      const prompt = generateStructuredPrompt(CodeSchema);
      expect(prompt).toContain('language');
      expect(prompt).toContain('code');
      expect(prompt).toContain('explanation');
      expect(prompt).toContain('JSON');
    });

    it('includes examples when provided', () => {
      const examples = [{ language: 'TypeScript', code: 'console.log("hi")', explanation: 'Prints hi' }];
      const prompt = generateStructuredPrompt(CodeSchema, examples);
      expect(prompt).toContain('console.log');
      expect(prompt).toContain('TypeScript');
    });

    it('wraps schema in JSON code block', () => {
      const prompt = generateStructuredPrompt(CodeSchema);
      expect(prompt).toMatch(/```json\s*{/);
    });
  });
});
