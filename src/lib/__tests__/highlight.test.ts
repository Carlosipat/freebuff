import { describe, it, expect } from 'vitest';
import hljs from '@/lib/highlight';
import { mapLanguageForHljs } from '@/services/previewEngine';

describe('highlight.js subset', () => {
  const languagesMapTokens = [
    'py', 'python', 'js', 'javascript', 'ts', 'typescript',
    'json', 'xml', 'html', 'htm', 'css', 'scss', 'less',
    'java', 'c', 'cpp', 'h', 'cs', 'csharp', 'go', 'golang',
    'rs', 'rust', 'php', 'rb', 'ruby', 'swift', 'kt', 'kotlin',
    'r', 'sh', 'bash', 'zsh', 'ps1', 'powershell', 'sql', 'graphql',
    'dart', 'lua', 'pl', 'perl', 'scala', 'yaml', 'yml', 'toml', 'ini',
    'md', 'markdown', 'dockerfile', 'makefile', 'obj',
  ];

  it('registers every language the app maps to', () => {
    const missing = languagesMapTokens.filter((raw) => {
      const name = mapLanguageForHljs(raw);
      return name !== 'plaintext' && !hljs.getLanguage(name);
    });
    expect(missing).toEqual([]);
  });

  it('highlights representative snippets', () => {
    const cases: Array<[string, string]> = [
      ['typescript', 'const x: number = 1;'],
      ['python', 'def f(x):\n    return x + 1'],
      ['bash', 'echo "hi" | grep h'],
      ['json', '{"a": 1}'],
      ['svg', '<svg><path d="M0 0" /></svg>'],
      ['toml', 'key = "value"'],
    ];

    for (const [lang, code] of cases) {
      expect(hljs.getLanguage(lang), `language ${lang}`).toBeTruthy();
      const html = hljs.highlight(code, { language: lang }).value;
      expect(html, `highlighted output for ${lang}`).toContain('hljs-');
    }
  });

  it('still auto-detects when the language is unknown', () => {
    const html = hljs.highlightAuto('const x = 1;').value;
    expect(html.length).toBeGreaterThan(0);
  });
});
