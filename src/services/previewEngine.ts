/**
 * previewEngine.ts — Universal Live Preview System
 *
 * Generates sandboxed iframe srcdoc HTML for every file type.
 * Preview tab shows the RUNNING/RENDERED result — never raw code.
 */
import { marked } from 'marked';
import hljs from 'highlight.js';

// ─── Caching ───
const previewCache = new Map<string, string>();

export function clearPreviewCache(): void {
  previewCache.clear();
}

export function getCachedPreview(key: string): string | undefined {
  return previewCache.get(key);
}

export function cachePreview(key: string, html: string): void {
  previewCache.set(key, html);
}

// ─── Helpers ───
function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function getExt(filename: string): string {
  return filename.split('.').pop()?.toLowerCase() || '';
}

function getLang(language: string, filename: string): string {
  return (language || '').toLowerCase() || getExt(filename);
}

const BASE_STYLES = `
* { margin: 0; padding: 0; box-sizing: border-box; }
body {
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  background: #1a1a1a;
  color: #e4e4e7;
  font-size: 13px;
  line-height: 1.6;
  padding: 20px;
}
a { color: #d97706; text-decoration: underline; }
::-webkit-scrollbar { width: 4px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.14); border-radius: 4px; }
`;

// ─── Language detection ───
export type FileCategory =
  | 'html' | 'css' | 'javascript' | 'typescript' | 'jsx' | 'tsx' | 'vue' | 'svelte'
  | 'json' | 'xml' | 'yaml' | 'csv' | 'toml'
  | 'markdown' | 'text' | 'pdf' | 'docx'
  | 'image' | 'svg' | 'audio' | 'video'
  | 'code'
  | 'env' | 'ini' | 'cfg' | 'htaccess' | 'gitignore'
  | 'gltf'
  | 'mermaid'
  | 'chart'
  | 'unknown';

function detectCategory(filename: string, language: string): FileCategory {
  const ext = getExt(filename);
  const lang = language.toLowerCase();

  // WEB
  if (lang === 'html' || ext === 'html' || ext === 'htm') return 'html';
  if (lang === 'css' || ext === 'css') return 'css';
  if (lang === 'javascript' || lang === 'js' || ext === 'js') return 'javascript';
  if (lang === 'typescript' || lang === 'ts' || ext === 'ts') return 'typescript';
  if (lang === 'jsx' || ext === 'jsx') return 'jsx';
  if (lang === 'tsx' || ext === 'tsx') return 'tsx';
  if (lang === 'vue' || ext === 'vue') return 'vue';
  if (lang === 'svelte' || ext === 'svelte') return 'svelte';

  // DATA
  if (lang === 'json' || ext === 'json') return 'json';
  if (lang === 'xml' || ext === 'xml') return 'xml';
  if (lang === 'yaml' || lang === 'yml' || ext === 'yaml' || ext === 'yml') return 'yaml';
  if (lang === 'csv' || ext === 'csv') return 'csv';
  if (lang === 'toml' || ext === 'toml') return 'toml';

  // DOCUMENTS
  if (lang === 'markdown' || lang === 'md' || ext === 'md' || ext === 'markdown') return 'markdown';
  if (lang === 'text' || lang === 'txt' || ext === 'txt') return 'text';
  if (ext === 'pdf') return 'pdf';
  if (ext === 'docx') return 'docx';

  // IMAGES
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'ico'].includes(ext)) return 'image';
  if (lang === 'svg' || ext === 'svg') return 'svg';

  // AUDIO
  if (['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac'].includes(ext)) return 'audio';

  // VIDEO
  if (['mp4', 'webm', 'ogv', 'avi', 'mov'].includes(ext)) return 'video';

  // CONFIG
  if (lang === 'env' || ext === 'env') return 'env';
  if (lang === 'ini' || ext === 'ini') return 'ini';
  if (lang === 'cfg' || ext === 'cfg') return 'cfg';
  if (lang === 'htaccess' || ext === 'htaccess') return 'htaccess';
  if (lang === 'gitignore' || ext === 'gitignore') return 'gitignore';

  // DIAGRAMS
  if (lang === 'mermaid' || lang === 'mmd' || ext === 'mermaid' || ext === 'mmd') return 'mermaid';

  // CHARTS
  if (lang === 'chart' || lang === 'chartjs' || ext === 'chart' || ext === 'chartjs') return 'chart';

  // 3D
  if (['glb', 'gltf', 'obj'].includes(ext)) return 'gltf';

  // CODE (fallback for any programming language)
  const codeLangs = [
    'py', 'python', 'java', 'c', 'cpp', 'h', 'cs', 'go', 'rs', 'rust',
    'php', 'rb', 'ruby', 'swift', 'kt', 'kotlin', 'r', 'sh', 'bash',
    'ps1', 'sql', 'graphql', 'dart', 'lua', 'pl', 'perl', 'scala',
  ];
  if (codeLangs.includes(lang) || codeLangs.includes(ext)) return 'code';

  return 'unknown';
}

// ─── Loading spinner HTML ───
export function loadingSpinnerHTML(): string {
  return `<!DOCTYPE html><html><head><style>
    ${BASE_STYLES}
    body { display: flex; align-items: center; justify-content: center; height: 100vh; }
    .spinner { width: 28px; height: 28px; border: 3px solid rgba(217,119,6,0.2); border-top-color: #d97706; border-radius: 50%; animation: spin 0.7s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }
    p { margin-top: 12px; color: #6b6b6b; font-size: 12px; }
  </style></head><body><div style="text-align:center"><div class="spinner"></div><p>Loading preview…</p></div></body></html>`;
}

export function errorHTML(message: string): string {
  return `<!DOCTYPE html><html><head><style>
    ${BASE_STYLES}
    body { display: flex; align-items: center; justify-content: center; height: 100vh; }
    .err { background: rgba(239,68,68,0.1); border: 1px solid rgba(239,68,68,0.2); border-radius: 8px; padding: 16px 20px; max-width: 400px; text-align: center; }
    .err h3 { color: #f87171; font-size: 14px; margin-bottom: 6px; }
    .err p { color: #a8a8a8; font-size: 12px; }
  </style></head><body><div class="err"><h3>⚠ Preview Error</h3><p>${escapeHtml(message)}</p></div></body></html>`;
}

// ─── Main preview generator ───
export function generatePreview(code: string, filename: string, language: string): string {
  const category = detectCategory(filename, language);

  switch (category) {
    // ── WEB ──
    case 'html':
      return wrapHtml(code, false);
    case 'css':
      return cssPreview(code);
    case 'javascript':
    case 'typescript':
      return jsExecutionPreview(code, language);
    case 'jsx':
      return jsxTsxPreview(code, 'jsx');
    case 'tsx':
      return jsxTsxPreview(code, 'tsx');
    case 'vue':
      return vuePreview(code);
    case 'svelte':
      return sveltePreview(code);

    // ── DATA ──
    case 'json':
      return jsonTreePreview(code);
    case 'xml':
      return xmlTreePreview(code);
    case 'yaml':
      return yamlPreview(code);
    case 'csv':
      return csvTablePreview(code);
    case 'toml':
      return tomlPreview(code);

    // ── DOCUMENTS ──
    case 'markdown':
      return markdownPreview(code);
    case 'text':
      return textPreview(code);
    case 'pdf':
      return pdfPreview(code);
    case 'docx':
      return docxPreview(code);

    // ── IMAGES ──
    case 'image':
      return imagePreview(code, getExt(filename));
    case 'svg':
      return svgPreview(code);

    // ── AUDIO ──
    case 'audio':
      return audioPreview(code, getExt(filename));

    // ── VIDEO ──
    case 'video':
      return videoPreview(code, getExt(filename));

    // ── CONFIG ──
    case 'env':
      return envPreview(code);
    case 'ini':
      return iniPreview(code);
    case 'cfg':
      return iniPreview(code);
    case 'htaccess':
      return codeHighlightPreview(code, 'apache');
    case 'gitignore':
      return textPreview(code);

    // ── DIAGRAMS ──
    case 'mermaid':
      return mermaidPreview(code);

    // ── CHARTS ──
    case 'chart':
      return chartPreview(code);

    // ── 3D ──
    case 'gltf':
      return gltfPreview(code, getExt(filename));

    // ── CODE ──
    case 'code':
      return codeHighlightPreview(code, language);

    // ── UNKNOWN ──
    default:
      return unknownPreview(filename, code);
  }
}

// ─── Wrap in full HTML document ───
function wrapHtml(content: string, addBaseStyles = true): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${addBaseStyles ? `<style>${BASE_STYLES}</style>` : ''}</head><body>${content}</body></html>`;
}

// ─── CSS Preview — render a styled demo page applying the CSS ───
function cssPreview(code: string): string {
  return `<!DOCTYPE html><html><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>${code}</style>
    <style>
      body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #1a1a1a; color: #e4e4e7; padding: 24px; margin: 0; }
      .demo-section { background: #212121; border-radius: 8px; border: 1px solid rgba(255,255,255,0.08); padding: 20px; margin-bottom: 16px; }
      .demo-section h2 { font-size: 14px; font-weight: 600; margin-bottom: 12px; color: #a8a8a8; text-transform: uppercase; letter-spacing: 0.05em; }
      .demo-grid { display: flex; flex-wrap: wrap; gap: 12px; }
      .demo-grid > * { flex: 1; min-width: 120px; }
    </style>
  </head><body>
    <div class="demo-section"><h2>CSS Preview — Applied Styles</h2>
    <p style="margin-bottom:12px;color:#a8a8a8;font-size:12px">The CSS above is applied to this demo page.</p>
    <div class="demo-grid">
      <div style="padding:12px;border-radius:6px;background:#2a2a2a;text-align:center"><h3 style="margin-bottom:8px;font-size:16px;font-weight:700">Heading 1</h3><p style="font-size:13px;color:#a8a8a8">Sample paragraph text.</p></div>
      <div style="padding:12px;border-radius:6px;background:#2a2a2a;text-align:center"><a href="#" style="color:#d97706">Link example</a><br><button style="margin-top:8px;padding:8px 16px;border-radius:6px;border:none;background:#d97706;color:white;cursor:pointer">Button</button></div>
      <div style="padding:12px;border-radius:6px;background:#2a2a2a;text-align:center"><input value="Input field" readonly style="padding:8px;border-radius:4px;border:1px solid rgba(255,255,255,0.14);background:#212121;color:#e4e4e7;width:100%"></div>
    </div>
    </div>
    <div class="demo-section"><h2>Layout Elements</h2>
    <div style="display:flex;gap:12px;margin-bottom:12px"><div style="flex:1;padding:12px;border-radius:6px;background:#2a2a2a;text-align:center">Flex Item 1</div><div style="flex:1;padding:12px;border-radius:6px;background:#2a2a2a;text-align:center">Flex Item 2</div><div style="flex:1;padding:12px;border-radius:6px;background:#2a2a2a;text-align:center">Flex Item 3</div></div>
    <div style="padding:16px;border-radius:6px;border:1px solid rgba(255,255,255,0.08);background:#2a2a2a"><span style="display:inline-block;padding:4px 10px;border-radius:4px;background:#d97706;color:white;font-size:11px;margin:2px">Badge 1</span><span style="display:inline-block;padding:4px 10px;border-radius:4px;background:rgba(217,119,6,0.2);color:#d97706;font-size:11px;margin:2px">Badge 2</span><span style="display:inline-block;padding:4px 10px;border-radius:4px;background:#333;color:#a8a8a8;font-size:11px;margin:2px">Badge 3</span></div>
    </div>
    <p style="text-align:center;font-size:11px;color:#6b6b6b">All styles above are from the CSS source — edit in Code tab.</p>
  </body></html>`;
}

// ─── JavaScript/TypeScript execution with console capture ───
function jsExecutionPreview(code: string, language: string): string {
  const isTs = language === 'typescript' || language === 'ts';
  const badge = isTs ? 'TS' : 'JS';

  return `<!DOCTYPE html><html><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    ${isTs ? '<script src="https://unpkg.com/@babel/standalone/babel.min.js"></script>' : ''}
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      body { background: #1a1a1a; color: #e4e4e7; font-family: monospace; font-size: 13px; line-height: 1.6; display: flex; flex-direction: column; height: 100vh; }
      #console { flex: 1; padding: 16px; overflow: auto; background: #111; }
      .log-entry { padding: 4px 0; border-bottom: 1px solid rgba(255,255,255,0.04); font-family: monospace; font-size: 12px; }
      .log-entry .prefix { color: #6b6b6b; margin-right: 6px; }
      .log-string { color: #a8e6cf; }
      .log-number { color: #ffd54f; }
      .log-boolean { color: #64b5f6; }
      .log-null { color: #f48fb1; }
      .log-error { color: #ef5350; background: rgba(239,68,68,0.08); padding: 4px 8px; border-radius: 4px; }
      .log-undefined { color: #78909c; }
      .log-object { color: #ce93d8; }
      .exec-error { color: #ef5350; background: rgba(239,68,68,0.1); border: 1px solid rgba(239,68,68,0.2); border-radius: 6px; padding: 12px 16px; margin: 8px; font-size: 12px; }
      .header { padding: 8px 16px; background: #212121; border-bottom: 1px solid rgba(255,255,255,0.08); font-size: 11px; color: #6b6b6b; display: flex; gap: 8px; align-items: center; }
      .header .badge { padding: 2px 6px; border-radius: 3px; background: rgba(217,119,6,0.2); color: #d97706; font-size: 10px; font-weight: 600; }
    </style>
  </head><body>
    <div class="header"><span class="badge">${badge}</span> <span style="color:#a8a8a8">Console Output</span> <span style="margin-left:auto;font-size:10px">${isTs ? 'Transpiled via Babel' : 'Running in sandbox'}</span></div>
    <div id="console"></div>
    <script>
      (function() {
        var consoleEl = document.getElementById('console');
        var origLog = console.log;
        var origErr = console.error;
        var origWarn = console.warn;
        var origInfo = console.info;

        function formatValue(v) {
          if (v === null) return '<span class="log-null">null</span>';
          if (v === undefined) return '<span class="log-undefined">undefined</span>';
          if (typeof v === 'string') return '<span class="log-string">' + escHtml(v) + '</span>';
          if (typeof v === 'number') return '<span class="log-number">' + v + '</span>';
          if (typeof v === 'boolean') return '<span class="log-boolean">' + v + '</span>';
          if (typeof v === 'object') {
            try { return '<span class="log-object">' + escHtml(JSON.stringify(v, null, 2)) + '</span>'; }
            catch { return '<span class="log-object">[Circular]</span>'; }
          }
          return '<span>' + escHtml(String(v)) + '</span>';
        }

        function escHtml(s) {
          return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
        }

        function addLog(type, args) {
          var line = document.createElement('div');
          line.className = 'log-entry';
          var formatted = Array.from(args).map(formatValue).join(' ');
          line.innerHTML = '<span class="prefix">' + type + '</span>' + formatted;
          consoleEl.appendChild(line);
          consoleEl.scrollTop = consoleEl.scrollHeight;
        }

        console.log = function() { origLog.apply(console, arguments); addLog('\\u25B6', arguments); };
        console.error = function() { origErr.apply(console, arguments); addLog('\\u2716', arguments); };
        console.warn = function() { origWarn.apply(console, arguments); addLog('\\u26A0', arguments); };
        console.info = function() { origInfo.apply(console, arguments); addLog('\\u2139', arguments); };

        window.onerror = function(msg, source, line, col, err) {
          var el = document.createElement('div');
          el.className = 'exec-error';
          el.innerHTML = '<strong>Runtime Error:</strong> ' + escHtml(msg) + (line ? ' (line ' + line + ')' : '');
          consoleEl.appendChild(el);
        };

        try {
          var rawCode = ${JSON.stringify(code)};
          ${isTs ? `
          if (typeof Babel === 'undefined') {
            throw new Error('Babel standalone failed to load. TypeScript transpilation unavailable.');
          }
          var transformed = Babel.transform(rawCode, {
            presets: ['typescript'],
            filename: 'script.ts',
          }).code;
          new Function(transformed)();
          ` : `
          new Function(rawCode)();
          `}
          if (consoleEl.children.length === 0) {
            consoleEl.innerHTML = '<div style="text-align:center;padding:40px 20px;color:#6b6b6b;font-size:13px">No console output<br><span style="font-size:11px">Code executed without errors</span></div>';
          }
        } catch (e) {
          var el = document.createElement('div');
          el.className = 'exec-error';
          el.innerHTML = '<strong>Execution Error:</strong> ' + escHtml(e.message || String(e));
          consoleEl.appendChild(el);
        }
      })();
    </script>
  </body></html>`;
}

// ─── JSX/TSX Preview — transpile with Babel standalone + render React ───
function jsxTsxPreview(code: string, type: 'jsx' | 'tsx'): string {
  const compMatch = code.match(/(?:export\s+)?(?:default\s+)?(?:function|const)\s+([A-Za-z_]\w*)/);
  const compName = compMatch?.[1] || 'App';

  const renderCall = compName
    ? `root.render(React.createElement(${compName}));`
    : '';

  return `<!DOCTYPE html><html><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <script crossorigin src="https://unpkg.com/react@18/umd/react.development.js"></script>
    <script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.development.js"></script>
    <script crossorigin src="https://unpkg.com/@babel/standalone/babel.min.js"></script>
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      body { background: #1a1a1a; color: #e4e4e7; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; padding: 20px; }
      .error-banner { background: rgba(239,68,68,0.1); border: 1px solid rgba(239,68,68,0.2); border-radius: 8px; padding: 12px 16px; color: #f87171; font-size: 13px; margin-bottom: 16px; }
      #root { min-height: 200px; }
    </style>
  </head><body>
    <div id="root"></div>
    <script>
      (function() {
        var rootEl = document.getElementById('root');
        var code = ${JSON.stringify(code)};
        try {
          var transformed = Babel.transform(code, {
            presets: [['react', { runtime: 'automatic' }], ${type === 'tsx' ? "'typescript'" : ''}].filter(Boolean),
            filename: 'Component.${type}',
          }).code;
          var execCode = transformed + ';\\nvar root = ReactDOM.createRoot(document.getElementById("root"));\\n${renderCall}';
          new Function(execCode)();
        } catch (e) {
          rootEl.innerHTML = '<div class="error-banner"><strong>Rendering Error:</strong> ' + escHtml(e.message) + '</div>';
        }
        function escHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
      })();
    </script>
  </body></html>`;
}

// ─── Vue Preview ───
function vuePreview(code: string): string {
  return `<!DOCTYPE html><html><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <script crossorigin src="https://unpkg.com/vue@3/dist/vue.global.prod.js"></script>
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      body { background: #1a1a1a; color: #e4e4e7; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; padding: 20px; }
      .error-banner { background: rgba(239,68,68,0.1); border: 1px solid rgba(239,68,68,0.2); border-radius: 8px; padding: 12px 16px; color: #f87171; font-size: 13px; }
      #app { min-height: 100px; }
    </style>
  </head><body>
    <div id="app"></div>
    <script>
      (function() {
        var code = ${JSON.stringify(code)};
        try {
          if (typeof Vue !== 'undefined') {
            var app = Vue.createApp({
              template: '<div id="app-root">' + code + '</div>'
            });
            app.mount('#app');
          } else {
            document.getElementById('app').innerHTML = '<div class="error-banner">Vue not loaded</div>';
          }
        } catch (e) {
          document.getElementById('app').innerHTML = '<div class="error-banner"><strong>Vue Error:</strong> ' + escHtml(e.message) + '</div>';
        }
        function escHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
      })();
    </script>
  </body></html>`;
}

// ─── Svelte Preview — parse template/style and render static HTML ───
function sveltePreview(code: string): string {
  const templateMatch = code.match(/<template>([\s\S]*?)<\/template>/);
  const styleMatch = code.match(/<style[^>]*>([\s\S]*?)<\/style>/);
  const hasScript = /<script[^>]*>/.test(code);

  const template = templateMatch
    ? templateMatch[1]
    : code
        .replace(/<script[^>]*>[\s\S]*?<\/script>/g, '')
        .replace(/<style[^>]*>[\s\S]*?<\/style>/g, '')
        .trim();

  const style = styleMatch ? styleMatch[1] : '';

  return `<!DOCTYPE html><html><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      body { background: #1a1a1a; color: #e4e4e7; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; padding: 20px; }
      .svelte-header { padding: 10px 16px; background: #212121; border-bottom: 1px solid rgba(255,255,255,0.08); font-size: 11px; color: #6b6b6b; display: flex; gap: 8px; align-items: center; margin: -20px -20px 16px -20px; }
      .svelte-header .badge { padding: 2px 6px; border-radius: 3px; background: rgba(255,62,0,0.2); color: #ff3e00; font-size: 10px; font-weight: 600; }
      .svelte-note { background: rgba(255,62,0,0.08); border: 1px solid rgba(255,62,0,0.15); border-radius: 8px; padding: 10px 14px; margin-bottom: 16px; font-size: 11px; color: #a8a8a8; }
      ${style}
    </style>
  </head><body>
    <div class="svelte-header"><span class="badge">SVELTE</span> Component Preview</div>
    <div class="svelte-note">Static template rendering${hasScript ? ' — reactivity requires Svelte compiler' : ''}</div>
    <div id="svelte-target">${template}</div>
  </body></html>`;
}

// ─── JSON — collapsible tree view ───
function jsonTreePreview(code: string): string {
  let parsed: unknown;
  try { parsed = JSON.parse(code); } catch { return jsonRawPreview(code); }

  const treeHtml = renderJsonTree(parsed, 0);

  return `<!DOCTYPE html><html><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      ${BASE_STYLES}
      body { padding: 0; }
      .json-tree { font-family: 'SF Mono', 'Cascadia Code', monospace; font-size: 12px; line-height: 1.7; padding: 16px; }
      .json-entry { padding-left: 18px; }
      .json-key { color: #7ec8e3; }
      .json-string { color: #a8e6cf; }
      .json-number { color: #ffd54f; }
      .json-boolean { color: #64b5f6; }
      .json-null { color: #f48fb1; }
      .json-bracket { color: #ce93d8; }
      .json-collapse { cursor: pointer; user-select: none; display: inline-flex; align-items: center; justify-content: center; width: 14px; height: 14px; margin-right: 2px; color: #6b6b6b; font-size: 10px; border-radius: 3px; }
      .json-collapse:hover { background: rgba(255,255,255,0.08); }
      .json-collapsed > .json-children { display: none; }
      .json-collapsed > .json-entry-line::after { content: '…'; color: #6b6b6b; font-size: 11px; }
      .json-entry-line { display: flex; align-items: baseline; cursor: pointer; border-radius: 3px; padding: 0 4px; }
      .json-entry-line:hover { background: rgba(255,255,255,0.04); }
      .json-comma { color: #6b6b6b; }
      .json-colon { color: #6b6b6b; margin: 0 3px; }
      .json-header { padding: 10px 16px; background: #212121; border-bottom: 1px solid rgba(255,255,255,0.08); font-size: 11px; color: #6b6b6b; display: flex; gap: 8px; align-items: center; }
      .json-header .badge { padding: 2px 6px; border-radius: 3px; background: rgba(217,119,6,0.2); color: #d97706; font-size: 10px; font-weight: 600; }
      .size-info { margin-left: auto; font-size: 10px; }
    </style>
  </head><body>
    <div class="json-header"><span class="badge">JSON</span> Collapsible Tree View <span class="size-info">${formatSize(code.length)}</span></div>
    <div class="json-tree">${treeHtml}</div>
    <script>
      document.querySelectorAll('.json-collapse').forEach(function(btn) {
        btn.addEventListener('click', function(e) {
          e.stopPropagation();
          var entry = this.closest('.json-entry');
          if (entry) entry.classList.toggle('json-collapsed');
        });
      });
    </script>
  </body></html>`;
}

function renderJsonTree(value: unknown, depth: number): string {
  if (value === null) return '<span class="json-null">null</span>';
  if (typeof value === 'string') return '<span class="json-string">' + escapeHtml(JSON.stringify(value)) + '</span>';
  if (typeof value === 'number') return '<span class="json-number">' + value + '</span>';
  if (typeof value === 'boolean') return '<span class="json-boolean">' + value + '</span>';

  if (Array.isArray(value)) {
    if (value.length === 0) return '<span class="json-bracket">[</span><span class="json-bracket">]</span>';
    const items = value.map((item, i) => {
      const comma = i < value.length - 1 ? '<span class="json-comma">,</span>' : '';
      return '<div class="json-entry-line">' + renderJsonTree(item, depth + 1) + comma + '</div>';
    }).join('');
    return `<span class="json-collapse" data-collapsed="false">▼</span><span class="json-bracket">[</span><span style="color:#6b6b6b;font-size:11px">${value.length} items</span><span class="json-bracket">]</span><div class="json-children" style="padding-left:18px">${items}</div>`;
  }

  if (typeof value === 'object') {
    const keys = Object.keys(value as Record<string, unknown>);
    if (keys.length === 0) return '<span class="json-bracket">{</span><span class="json-bracket">}</span>';
    const items = keys.map((key, i) => {
      const comma = i < keys.length - 1 ? '<span class="json-comma">,</span>' : '';
      const val = renderJsonTree((value as Record<string, unknown>)[key], depth + 1);
      return '<div class="json-entry-line"><span class="json-key">"' + escapeHtml(key) + '"</span><span class="json-colon">:</span> ' + val + comma + '</div>';
    }).join('');
    return `<span class="json-collapse" data-collapsed="false">▼</span><span class="json-bracket">{</span><span style="color:#6b6b6b;font-size:11px">${keys.length} keys</span><span class="json-bracket">}</span><div class="json-children" style="padding-left:18px">${items}</div>`;
  }

  return escapeHtml(String(value));
}

function jsonRawPreview(code: string): string {
  return wrapHtml(`<div style="background:rgba(239,68,68,0.1);border:1px solid rgba(239,68,68,0.2);border-radius:8px;padding:12px 16px;color:#f87171;font-size:12px"><strong>Invalid JSON:</strong> Showing raw text instead</div><pre style="margin-top:12px;font-family:monospace;font-size:12px;line-height:1.6;background:#212121;padding:16px;border-radius:8px;border:1px solid rgba(255,255,255,0.08);overflow:auto;white-space:pre-wrap">${escapeHtml(code)}</pre>`);
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

// ─── XML — collapsible tree view ───
function xmlTreePreview(code: string): string {
  const formatted = formatXml(code);
  return `<!DOCTYPE html><html><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      ${BASE_STYLES}
      body { padding: 0; }
      .xml-tree { font-family: 'SF Mono', 'Cascadia Code', monospace; font-size: 12px; line-height: 1.7; padding: 16px; }
      .xml-tag { color: #7ec8e3; }
      .xml-attr { color: #ce93d8; }
      .xml-value { color: #a8e6cf; }
      .xml-text { color: #e4e4e7; }
      .xml-header { padding: 10px 16px; background: #212121; border-bottom: 1px solid rgba(255,255,255,0.08); font-size: 11px; color: #6b6b6b; display: flex; gap: 8px; align-items: center; }
      .xml-header .badge { padding: 2px 6px; border-radius: 3px; background: rgba(217,119,6,0.2); color: #d97706; font-size: 10px; font-weight: 600; }
      .xml-pretty { white-space: pre; overflow: auto; }
    </style>
  </head><body>
    <div class="xml-header"><span class="badge">XML</span> Color-coded View</div>
    <div class="xml-tree xml-pretty">${syntaxHighlightXml(formatted)}</div>
  </body></html>`;
}

function formatXml(xml: string): string {
  let formatted = '';
  let indent = '';
  xml.split(/>\s*</).forEach(function(node) {
    if (node.match(/^\/\w/)) indent = indent.substring(2);
    formatted += indent + '<' + node + '>\n';
    if (node.match(/^<?\w[^>]*\/>/)) {}
    else if (node.match(/^<\w/) && !node.match(/^<\/\w/)) indent += '  ';
  });
  return formatted.substring(1, formatted.length - 2);
}

function syntaxHighlightXml(xml: string): string {
  return escapeHtml(xml)
    .replace(/&lt;(\/?\w+)/g, '<span class="xml-tag">&lt;$1</span>')
    .replace(/(\w+)=/g, '<span class="xml-attr">$1</span>=')
    .replace(/"([^"]*)"/g, '<span class="xml-value">"$1"</span>');
}

// ─── YAML Preview ───
function yamlPreview(code: string): string {
  return `<!DOCTYPE html><html><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      ${BASE_STYLES}
      body { padding: 0; }
      .yaml-view { font-family: 'SF Mono', 'Cascadia Code', monospace; font-size: 12px; line-height: 1.7; padding: 16px; white-space: pre; overflow: auto; }
      .yaml-key { color: #7ec8e3; }
      .yaml-value { color: #a8e6cf; }
      .yaml-number { color: #ffd54f; }
      .yaml-bool { color: #64b5f6; }
      .yaml-comment { color: #6b6b6b; }
      .yaml-header { padding: 10px 16px; background: #212121; border-bottom: 1px solid rgba(255,255,255,0.08); font-size: 11px; color: #6b6b6b; display: flex; gap: 8px; align-items: center; }
      .yaml-header .badge { padding: 2px 6px; border-radius: 3px; background: rgba(217,119,6,0.2); color: #d97706; font-size: 10px; font-weight: 600; }
    </style>
  </head><body>
    <div class="yaml-header"><span class="badge">YAML</span> Color-coded View</div>
    <div class="yaml-view">${syntaxHighlightYaml(escapeHtml(code))}</div>
  </body></html>`;
}

function syntaxHighlightYaml(html: string): string {
  return html
    .replace(/^(#.*)$/gm, '<span class="yaml-comment">$1</span>')
    .replace(/^(\s*[\w.-]+)(:)/gm, '<span class="yaml-key">$1</span><span class="yaml-comment">$2</span>')
    .replace(/:\s+(\d+\.?\d*)/g, ': <span class="yaml-number">$1</span>')
    .replace(/:\s+(true|false|yes|no|on|off)/gi, ': <span class="yaml-bool">$1</span>')
    .replace(/:\s+("([^"]*)"|'([^']*)')/g, ': <span class="yaml-value">$1</span>')
    .replace(/:\s+([^\n<>]+)/g, ': <span class="yaml-value">$1</span>');
}

// ─── CSV — Interactive sortable table ───
function csvTablePreview(code: string): string {
  const rows = code.split('\n').filter(r => r.trim());
  if (rows.length === 0) return wrapHtml('<p style="color:#6b6b6b">Empty CSV</p>');

  const headers = parseCsvRow(rows[0]);
  const data = rows.slice(1).map(r => parseCsvRow(r));

  let tableHeaders = headers.map((h, i) =>
    `<th data-col="${i}" onclick="sortTable(${i})">${escapeHtml(h)} <span class="sort-icon">⇅</span></th>`
  ).join('');

  let tableRows = data.map(row =>
    '<tr>' + headers.map((_, i) => `<td>${escapeHtml(row[i] || '')}</td>`).join('') + '</tr>'
  ).join('');

  return `<!DOCTYPE html><html><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      body { background: #1a1a1a; color: #e4e4e7; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; }
      .csv-header { padding: 10px 16px; background: #212121; border-bottom: 1px solid rgba(255,255,255,0.08); font-size: 11px; color: #6b6b6b; display: flex; gap: 8px; align-items: center; }
      .csv-header .badge { padding: 2px 6px; border-radius: 3px; background: rgba(217,119,6,0.2); color: #d97706; font-size: 10px; font-weight: 600; }
      .csv-header .info { margin-left: auto; font-size: 10px; }
      .table-wrap { overflow: auto; max-height: calc(100vh - 40px); }
      table { border-collapse: collapse; width: 100%; font-size: 12px; }
      th { background: #2a2a2a; color: #a8a8a8; padding: 8px 12px; text-align: left; font-weight: 600; cursor: pointer; white-space: nowrap; position: sticky; top: 0; border-bottom: 1px solid rgba(255,255,255,0.08); user-select: none; }
      th:hover { background: #333; }
      th .sort-icon { font-size: 10px; margin-left: 4px; color: #6b6b6b; }
      th.sorted .sort-icon { color: #d97706; }
      td { padding: 6px 12px; border-bottom: 1px solid rgba(255,255,255,0.04); }
      tr:nth-child(even) td { background: rgba(255,255,255,0.02); }
      tr:hover td { background: rgba(217,119,6,0.06); }
    </style>
  </head><body>
    <div class="csv-header"><span class="badge">CSV</span> Sortable Table <span class="info">${data.length} rows × ${headers.length} cols</span></div>
    <div class="table-wrap"><table id="csv-table">
      <thead><tr>${tableHeaders}</tr></thead>
      <tbody>${tableRows}</tbody>
    </table></div>
    <script>
      var sortDir = {};
      function sortTable(col) {
        var table = document.getElementById('csv-table');
        var tbody = table.querySelector('tbody');
        var rows = Array.from(tbody.querySelectorAll('tr'));
        var dir = sortDir[col] = (sortDir[col] === 'asc' ? 'desc' : 'asc');
        rows.sort(function(a, b) {
          var va = a.cells[col].textContent.trim();
          var vb = b.cells[col].textContent.trim();
          var na = parseFloat(va), nb = parseFloat(vb);
          if (!isNaN(na) && !isNaN(nb)) return dir === 'asc' ? na - nb : nb - na;
          return dir === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
        });
        rows.forEach(function(r) { tbody.appendChild(r); });
        table.querySelectorAll('th').forEach(function(th) { th.classList.remove('sorted'); });
        table.querySelectorAll('th')[col].classList.add('sorted');
      }
    </script>
  </body></html>`;
}

function parseCsvRow(row: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < row.length; i++) {
    const ch = row[i];
    if (ch === '"') {
      if (inQuotes && row[i + 1] === '"') { current += '"'; i++; }
      else inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

// ─── TOML Preview ───
function tomlPreview(code: string): string {
  return wrapHtml(`<div class="toml-view"><div style="display:flex;gap:8px;align-items:center;margin-bottom:12px;padding:8px 0;border-bottom:1px solid rgba(255,255,255,0.08)"><span style="padding:2px 6px;border-radius:3px;background:rgba(217,119,6,0.2);color:#d97706;font-size:10px;font-weight:600">TOML</span><span style="font-size:11px;color:#6b6b6b">Key-Value View</span></div><pre style="font-family:monospace;font-size:12px;line-height:1.7;white-space:pre-wrap">${syntaxHighlightToml(escapeHtml(code))}</pre></div>`);
}

function syntaxHighlightToml(html: string): string {
  return html
    .replace(/^(#.*)$/gm, '<span style="color:#6b6b6b">$1</span>')
    .replace(/^(\[.*\])$/gm, '<span style="color:#ce93d8;font-weight:600">$1</span>')
    .replace(/^(\s*[\w.-]+)(\s*=)/gm, '<span style="color:#7ec8e3">$1</span>$2');
}

// ─── Markdown — use marked.js for proper rendering ───
function markdownPreview(code: string): string {
  const renderedHtml = marked.parse(code) as string;

  return `<!DOCTYPE html><html><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      body { background: #1a1a1a; color: #e4e4e7; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; line-height: 1.7; }
      .md-header { padding: 10px 16px; background: #212121; border-bottom: 1px solid rgba(255,255,255,0.08); font-size: 11px; color: #6b6b6b; display: flex; gap: 8px; align-items: center; }
      .md-header .badge { padding: 2px 6px; border-radius: 3px; background: rgba(217,119,6,0.2); color: #d97706; font-size: 10px; font-weight: 600; }
      .md-body { max-width: 800px; margin: 0 auto; padding: 24px; }
      .md-body h1 { font-size: 28px; font-weight: 800; margin: 24px 0 12px; letter-spacing: -0.5px; border-bottom: 1px solid rgba(255,255,255,0.08); padding-bottom: 8px; color: #e4e4e7; }
      .md-body h2 { font-size: 22px; font-weight: 700; margin: 20px 0 10px; color: #e4e4e7; }
      .md-body h3 { font-size: 18px; font-weight: 600; margin: 16px 0 8px; color: #e4e4e7; }
      .md-body h4 { font-size: 15px; font-weight: 600; margin: 14px 0 6px; color: #a8a8a8; }
      .md-body p { margin: 10px 0; color: #d4d4d8; }
      .md-body a { color: #d97706; text-decoration: underline; }
      .md-body strong { font-weight: 700; color: #e4e4e7; }
      .md-body code { font-family: 'SF Mono', 'Cascadia Code', monospace; font-size: 12px; background: #2a2a2a; padding: 2px 6px; border-radius: 4px; color: #a78bfa; }
      .md-body pre { background: #212121; border: 1px solid rgba(255,255,255,0.08); border-radius: 8px; overflow: auto; margin: 14px 0; }
      .md-body pre code { display: block; padding: 16px; background: transparent; color: #e4e4e7; font-size: 12px; line-height: 1.6; white-space: pre-wrap; word-break: break-word; }
      .md-body blockquote { border-left: 3px solid #d97706; padding: 8px 16px; margin: 12px 0; color: #a8a8a8; background: rgba(255,255,255,0.02); border-radius: 0 6px 6px 0; }
      .md-body blockquote p { margin: 4px 0; }
      .md-body ul, .md-body ol { margin: 10px 0; padding-left: 24px; }
      .md-body li { margin: 4px 0; color: #d4d4d8; }
      .md-body img { max-width: 100%; border-radius: 8px; margin: 12px 0; display: block; }
      .md-body hr { border: none; border-top: 1px solid rgba(255,255,255,0.08); margin: 20px 0; }
      .md-body table { border-collapse: collapse; margin: 12px 0; width: 100%; font-size: 13px; }
      .md-body th, .md-body td { border: 1px solid rgba(255,255,255,0.1); padding: 8px 12px; text-align: left; }
      .md-body th { background: #2a2a2a; font-weight: 600; }
      .md-body tr:nth-child(even) td { background: rgba(255,255,255,0.02); }
      .md-body input[type="checkbox"] { margin-right: 6px; }
      .md-body del { color: #6b6b6b; }
    </style>
  </head><body>
    <div class="md-header"><span class="badge">MD</span> Rendered Markdown</div>
    <div class="md-body">${renderedHtml}</div>
  </body></html>`;
}

// ─── Text Preview ───
function textPreview(code: string): string {
  return `<!DOCTYPE html><html><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      body { background: #1a1a1a; color: #e4e4e7; font-family: 'SF Mono', 'Cascadia Code', monospace; font-size: 13px; line-height: 1.7; padding: 20px; white-space: pre-wrap; word-wrap: break-word; }
      .header { padding: 8px 16px; background: #212121; border-bottom: 1px solid rgba(255,255,255,0.08); font-size: 11px; color: #6b6b6b; display: flex; gap: 8px; align-items: center; margin: -20px -20px 16px -20px; position: sticky; top: -20px; }
      .header .badge { padding: 2px 6px; border-radius: 3px; background: rgba(217,119,6,0.2); color: #d97706; font-size: 10px; font-weight: 600; }
    </style>
  </head><body><div class="header"><span class="badge">TXT</span> Plain Text</div>${escapeHtml(code)}</body></html>`;
}

// ─── PDF Preview — embed with viewer controls ───
function pdfPreview(code: string): string {
  if (code.startsWith('data:') || code.startsWith('http://') || code.startsWith('https://')) {
    const pdfSrc = escapeHtml(code);
    return `<!DOCTYPE html><html><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { background: #1a1a1a; color: #e4e4e7; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; display: flex; flex-direction: column; height: 100vh; }
        .pdf-header { padding: 8px 16px; background: #212121; border-bottom: 1px solid rgba(255,255,255,0.08); font-size: 11px; color: #6b6b6b; display: flex; gap: 8px; align-items: center; flex-shrink: 0; }
        .pdf-header .badge { padding: 2px 6px; border-radius: 3px; background: rgba(217,119,6,0.2); color: #d97706; font-size: 10px; font-weight: 600; }
        .pdf-header .nav { margin-left: auto; display: flex; gap: 4px; align-items: center; }
        .pdf-header .nav button { padding: 4px 10px; border-radius: 4px; background: #2a2a2a; border: 1px solid rgba(255,255,255,0.08); color: #a8a8a8; font-size: 11px; cursor: pointer; transition: all 0.12s; }
        .pdf-header .nav button:hover { background: #333; color: #e4e4e7; }
        .pdf-viewer { flex: 1; overflow: hidden; background: #525659; }
        .pdf-viewer object, .pdf-viewer embed { width: 100%; height: 100%; border: none; }
      </style>
    </head><body>
      <div class="pdf-header">
        <span class="badge">PDF</span>
        <span>Document Viewer</span>
        <div class="nav">
          <button onclick="window.print()" title="Print">🖨 Print</button>
          <a href="${pdfSrc}" download style="text-decoration:none"><button title="Download">⬇ Download</button></a>
        </div>
      </div>
      <div class="pdf-viewer">
        <object data="${pdfSrc}" type="application/pdf" width="100%" height="100%">
          <embed src="${pdfSrc}" type="application/pdf" />
          <p style="padding:40px;text-align:center;color:#a8a8a8">PDF viewer not available. <a href="${pdfSrc}" download style="color:#d97706">Download the file</a>.</p>
        </object>
      </div>
    </body></html>`;
  }
  return wrapHtml(`<div style="text-align:center;padding:60px 20px"><div style="background:rgba(217,119,6,0.1);border:1px solid rgba(217,119,6,0.2);border-radius:12px;padding:32px;display:inline-block;max-width:400px"><h3 style="color:#d97706;font-size:16px;margin-bottom:8px">📄 PDF Document</h3><p style="color:#a8a8a8;font-size:13px;line-height:1.6">PDF binary data cannot be previewed inline.<br>Download the file to view it.</p></div></div>`);
}

// ─── DOCX Preview — use mammoth.js for HTML conversion ───
function docxPreview(code: string): string {
  if (code.startsWith('data:') || code.startsWith('http://') || code.startsWith('https://')) {
    const docxSrc = escapeHtml(code);
    return `<!DOCTYPE html><html><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <script src="https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.8.0/mammoth.browser.min.js"></script>
      <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { background: #1a1a1a; color: #e4e4e7; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; display: flex; flex-direction: column; height: 100vh; }
        .docx-header { padding: 8px 16px; background: #212121; border-bottom: 1px solid rgba(255,255,255,0.08); font-size: 11px; color: #6b6b6b; display: flex; gap: 8px; align-items: center; flex-shrink: 0; }
        .docx-header .badge { padding: 2px 6px; border-radius: 3px; background: rgba(37,99,235,0.2); color: #3b82f6; font-size: 10px; font-weight: 600; }
        .docx-body { flex: 1; overflow: auto; padding: 24px; max-width: 800px; margin: 0 auto; width: 100%; }
        .docx-body h1 { font-size: 24px; font-weight: 700; margin: 16px 0 8px; }
        .docx-body h2 { font-size: 20px; font-weight: 600; margin: 14px 0 6px; }
        .docx-body h3 { font-size: 16px; font-weight: 600; margin: 12px 0 6px; }
        .docx-body p { margin: 8px 0; line-height: 1.7; }
        .docx-body ul, .docx-body ol { margin: 8px 0; padding-left: 24px; }
        .docx-body li { margin: 3px 0; }
        .docx-body table { border-collapse: collapse; margin: 12px 0; width: 100%; font-size: 13px; }
        .docx-body th, .docx-body td { border: 1px solid rgba(255,255,255,0.1); padding: 6px 10px; text-align: left; }
        .docx-body th { background: #2a2a2a; font-weight: 600; }
        .docx-loading { display: flex; align-items: center; justify-content: center; height: 100%; color: #6b6b6b; font-size: 13px; }
        .docx-error { background: rgba(239,68,68,0.1); border: 1px solid rgba(239,68,68,0.2); border-radius: 8px; padding: 16px; color: #f87171; margin: 20px; }
      </style>
    </head><body>
      <div class="docx-header">
        <span class="badge">DOCX</span>
        <span>Document Viewer</span>
        <a href="${docxSrc}" download style="margin-left:auto;text-decoration:none"><button style="padding:4px 10px;border-radius:4px;background:#2a2a2a;border:1px solid rgba(255,255,255,0.08);color:#a8a8a8;font-size:11px;cursor:pointer">⬇ Download</button></a>
      </div>
      <div class="docx-body" id="docx-content"><div class="docx-loading">Loading document…</div></div>
      <script>
        (function() {
          var content = document.getElementById('docx-content');
          if (typeof mammoth === 'undefined') {
            content.innerHTML = '<div class="docx-error"><strong>Mammoth.js failed to load.</strong> <a href="${docxSrc}" download style="color:#d97706">Download the file</a> to view it.</div>';
            return;
          }
          fetch('${docxSrc}')
            .then(function(r) { return r.arrayBuffer(); })
            .then(function(buf) { return mammoth.convertToHtml({ arrayBuffer: buf }); })
            .then(function(result) {
              if (result.value && result.value.trim()) {
                content.innerHTML = result.value;
              } else {
                content.innerHTML = '<div style="text-align:center;padding:40px;color:#6b6b6b">Document appears to be empty</div>';
              }
            })
            .catch(function(err) {
              content.innerHTML = '<div class="docx-error"><strong>Failed to load document:</strong> ' + err.message + '</div>';
            });
        })();
      </script>
    </body></html>`;
  }
  return wrapHtml(`<div style="text-align:center;padding:60px 20px"><div style="background:rgba(37,99,235,0.1);border:1px solid rgba(37,99,235,0.2);border-radius:12px;padding:32px;display:inline-block;max-width:400px"><h3 style="color:#3b82f6;font-size:16px;margin-bottom:8px">📝 DOCX Document</h3><p style="color:#a8a8a8;font-size:13px;line-height:1.6">Download the file to open in Microsoft Word, Google Docs,<br>or use the Code tab to view extracted text.</p></div></div>`);
}

// ─── Image Preview with dimensions ───
function imagePreview(code: string, ext: string): string {
  const src = (code.startsWith('data:') || code.startsWith('http://') || code.startsWith('https://'))
    ? escapeHtml(code)
    : '';

  if (src) {
    return `<!DOCTYPE html><html><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { background: #1a1a1a; display: flex; align-items: center; justify-content: center; min-height: 100vh; flex-direction: column; padding: 20px; }
        .img-wrap { background: repeating-conic-gradient(#2a2a2a 0% 25%, transparent 0% 50%) 50% / 20px 20px; border-radius: 8px; overflow: hidden; display: inline-flex; max-width: 100%; }
        img { max-width: 100%; max-height: 80vh; object-fit: contain; display: block; }
        .info { margin-top: 12px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #6b6b6b; font-size: 12px; text-align: center; }
        .info .ext { padding: 2px 6px; border-radius: 3px; background: rgba(217,119,6,0.2); color: #d97706; font-size: 10px; font-weight: 600; margin-right: 6px; }
        .header { position: fixed; top: 0; left: 0; right: 0; padding: 8px 16px; background: #212121; border-bottom: 1px solid rgba(255,255,255,0.08); font-size: 11px; color: #6b6b6b; display: flex; gap: 8px; align-items: center; z-index: 10; }
        .header .badge { padding: 2px 6px; border-radius: 3px; background: rgba(217,119,6,0.2); color: #d97706; font-size: 10px; font-weight: 600; }
        body { padding-top: 44px; }
      </style>
    </head><body>
      <div class="header"><span class="badge">${ext.toUpperCase()}</span> Image Preview</div>
      <div class="img-wrap"><img src="${src}" onload="this.parentElement.nextElementSibling.querySelector('.dims').textContent = this.naturalWidth + ' × ' + this.naturalHeight + ' px'" onerror="this.parentElement.innerHTML='<div style=\\'padding:40px;color:#ef4444\\\\'>Failed to load image</div>'" /></div>
      <div class="info"><span class="ext">${ext.toUpperCase()}</span> <span class="dims">Loading dimensions…</span></div>
    </body></html>`;
  }

  return wrapHtml(`<div style="text-align:center;padding:40px"><div style="background:rgba(217,119,6,0.1);border:1px solid rgba(217,119,6,0.2);border-radius:8px;padding:20px;display:inline-block"><h3 style="color:#d97706;font-size:14px;margin-bottom:6px">${ext.toUpperCase()} Image</h3><p style="color:#a8a8a8;font-size:12px">Image data stored in Puter FS.<br>Open in Code tab or download to view.</p></div></div>`);
}

// ─── SVG Preview ───
function svgPreview(code: string): string {
  return `<!DOCTYPE html><html><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      body { background: #1a1a1a; display: flex; align-items: center; justify-content: center; min-height: 100vh; flex-direction: column; padding: 20px; }
      .svg-wrap { background: repeating-conic-gradient(#2a2a2a 0% 25%, transparent 0% 50%) 50% / 20px 20px; border-radius: 8px; padding: 20px; display: inline-flex; max-width: 100%; }
      .svg-wrap svg { max-width: 100%; max-height: 70vh; }
      .info { margin-top: 12px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #6b6b6b; font-size: 12px; text-align: center; }
      .info .badge { padding: 2px 6px; border-radius: 3px; background: rgba(217,119,6,0.2); color: #d97706; font-size: 10px; font-weight: 600; margin-right: 6px; }
      .header { position: fixed; top: 0; left: 0; right: 0; padding: 8px 16px; background: #212121; border-bottom: 1px solid rgba(255,255,255,0.08); font-size: 11px; color: #6b6b6b; display: flex; gap: 8px; align-items: center; z-index: 10; }
      .header .badge { padding: 2px 6px; border-radius: 3px; background: rgba(217,119,6,0.2); color: #d97706; font-size: 10px; font-weight: 600; }
      body { padding-top: 44px; }
    </style>
  </head><body>
    <div class="header"><span class="badge">SVG</span> Vector Preview</div>
    <div class="svg-wrap">${code}</div>
    <div class="info"><span class="badge">SVG</span> Scalable Vector Graphic</div>
  </body></html>`;
}

// ─── Audio Player ───
function audioPreview(code: string, ext: string): string {
  const src = (code.startsWith('data:') || code.startsWith('http://') || code.startsWith('https://'))
    ? escapeHtml(code)
    : null;

  if (!src) {
    return wrapHtml(`<div style="text-align:center;padding:40px"><div style="background:rgba(34,197,94,0.1);border:1px solid rgba(34,197,94,0.2);border-radius:8px;padding:20px;display:inline-block"><h3 style="color:#22c55e;font-size:14px;margin-bottom:6px">${ext.toUpperCase()} Audio</h3><p style="color:#a8a8a8;font-size:12px">Download the file to play.</p></div></div>`);
  }

  return `<!DOCTYPE html><html><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      body { background: #1a1a1a; color: #e4e4e7; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 100vh; padding: 20px; }
      .player-wrap { background: #212121; border: 1px solid rgba(255,255,255,0.08); border-radius: 12px; padding: 32px; text-align: center; max-width: 360px; width: 100%; }
      .icon { width: 48px; height: 48px; margin: 0 auto 12px; background: rgba(34,197,94,0.15); border-radius: 50%; display: flex; align-items: center; justify-content: center; }
      .icon svg { width: 24px; height: 24px; fill: #22c55e; }
      .ext-badge { padding: 2px 8px; border-radius: 4px; background: rgba(34,197,94,0.15); color: #22c55e; font-size: 11px; font-weight: 600; display: inline-block; margin-bottom: 16px; }
      audio { width: 100%; margin-top: 8px; }
      .info { margin-top: 12px; font-size: 11px; color: #6b6b6b; }
    </style>
  </head><body>
    <div class="player-wrap">
      <div class="icon"><svg viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 14.5v-9l6 4.5-6 4.5z"/></svg></div>
      <div class="ext-badge">${ext.toUpperCase()}</div>
      <audio controls src="${src}">Your browser does not support the audio element.</audio>
      <div class="info">Audio Player</div>
    </div>
  </body></html>`;
}

// ─── Video Player ───
function videoPreview(code: string, ext: string): string {
  const src = (code.startsWith('data:') || code.startsWith('http://') || code.startsWith('https://'))
    ? escapeHtml(code)
    : null;

  if (!src) {
    return wrapHtml(`<div style="text-align:center;padding:40px"><div style="background:rgba(59,130,246,0.1);border:1px solid rgba(59,130,246,0.2);border-radius:8px;padding:20px;display:inline-block"><h3 style="color:#3b82f6;font-size:14px;margin-bottom:6px">${ext.toUpperCase()} Video</h3><p style="color:#a8a8a8;font-size:12px">Download the file to play.</p></div></div>`);
  }

  return `<!DOCTYPE html><html><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      body { background: #1a1a1a; color: #e4e4e7; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 100vh; padding: 20px; }
      .player-wrap { background: #111; border: 1px solid rgba(255,255,255,0.08); border-radius: 12px; overflow: hidden; max-width: 640px; width: 100%; }
      video { width: 100%; display: block; }
      .info-bar { padding: 10px 16px; background: #212121; font-size: 11px; color: #6b6b6b; display: flex; gap: 8px; align-items: center; }
      .info-bar .badge { padding: 2px 6px; border-radius: 3px; background: rgba(59,130,246,0.2); color: #3b82f6; font-size: 10px; font-weight: 600; }
    </style>
  </head><body>
    <div class="player-wrap">
      <video controls src="${src}">Your browser does not support the video element.</video>
      <div class="info-bar"><span class="badge">${ext.toUpperCase()}</span> Video Player</div>
    </div>
  </body></html>`;
}

// ─── ENV Preview (mask sensitive values) ───
function envPreview(code: string): string {
  const lines = code.split('\n').filter(l => l.trim());
  const rendered = lines.map(line => {
    const eqIdx = line.indexOf('=');
    if (eqIdx < 0) return `<div style="padding:4px 0;color:#6b6b6b">${escapeHtml(line)}</div>`;
    const key = line.substring(0, eqIdx);
    let value = line.substring(eqIdx + 1);
    const isSensitive = /key|secret|password|token|passwd|credential|api_key/i.test(key);
    if (isSensitive) value = '•••••••• (masked)';
    return `<div style="display:flex;align-items:baseline;gap:8px;padding:3px 0;border-bottom:1px solid rgba(255,255,255,0.03)"><span style="color:#7ec8e3;font-weight:600;white-space:nowrap">${escapeHtml(key)}</span><span style="color:#6b6b6b">=</span><span style="color:${isSensitive ? '#ef4444' : '#a8e6cf'};word-break:break-all">${escapeHtml(value)}</span></div>`;
  }).join('');

  return wrapHtml(`<div style="font-family:monospace;font-size:12px;line-height:1.6;padding:16px"><div style="display:flex;gap:8px;align-items:center;margin-bottom:12px;padding-bottom:8px;border-bottom:1px solid rgba(255,255,255,0.08)"><span style="padding:2px 6px;border-radius:3px;background:rgba(217,119,6,0.2);color:#d97706;font-size:10px;font-weight:600">ENV</span><span style="font-size:11px;color:#6b6b6b">Sensitive values masked</span><span style="margin-left:auto;font-size:10px;color:#6b6b6b">${lines.filter(l => l.includes('=')).length} vars</span></div>${rendered}</div>`);
}

// ─── INI Preview ───
function iniPreview(code: string): string {
  return wrapHtml(`<div style="font-family:monospace;font-size:12px;line-height:1.6;padding:16px"><div style="display:flex;gap:8px;align-items:center;margin-bottom:12px;padding-bottom:8px;border-bottom:1px solid rgba(255,255,255,0.08)"><span style="padding:2px 6px;border-radius:3px;background:rgba(217,119,6,0.2);color:#d97706;font-size:10px;font-weight:600">INI</span><span style="font-size:11px;color:#6b6b6b">Key-Value View</span></div><pre style="white-space:pre-wrap">${syntaxHighlightIni(escapeHtml(code))}</pre></div>`);
}

function syntaxHighlightIni(html: string): string {
  return html
    .replace(/^(;.*)$/gm, '<span style="color:#6b6b6b">$1</span>')
    .replace(/^(\[.*\])$/gm, '<span style="color:#ce93d8;font-weight:600">$1</span>')
    .replace(/^(\s*[\w.-]+)(\s*[=:])/gm, '<span style="color:#7ec8e3">$1</span>$2');
}

// ─── Code Syntax Highlighted Preview ───
function codeHighlightPreview(code: string, language: string): string {
  const hljsLang = mapLanguageForHljs(language);
  const langLabel = (language || 'CODE').toUpperCase();

  let highlightedCode: string;
  try {
    if (hljs.getLanguage(hljsLang)) {
      highlightedCode = hljs.highlight(code, { language: hljsLang }).value;
    } else {
      highlightedCode = hljs.highlightAuto(code).value;
    }
  } catch {
    highlightedCode = escapeHtml(code);
  }

  return `<!DOCTYPE html><html><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      body { background: #1a1a1a; }
      .code-header { padding: 8px 16px; background: #212121; border-bottom: 1px solid rgba(255,255,255,0.08); font-size: 11px; color: #6b6b6b; display: flex; gap: 8px; align-items: center; }
      .code-header .badge { padding: 2px 6px; border-radius: 3px; background: rgba(217,119,6,0.2); color: #d97706; font-size: 10px; font-weight: 600; }
      pre { margin: 0; padding: 16px; overflow: auto; max-height: calc(100vh - 36px); }
      code { font-family: 'SF Mono', 'Cascadia Code', monospace; font-size: 12px; line-height: 1.7; display: block; white-space: pre; }
      /* Atom One Dark theme */
      .hljs { color: #abb2bf; }
      .hljs-comment, .hljs-quote { color: #5c6370; font-style: italic; }
      .hljs-keyword, .hljs-selector-tag { color: #c678dd; }
      .hljs-string, .hljs-addition { color: #98c379; }
      .hljs-number { color: #d19a66; }
      .hljs-built_in, .hljs-type { color: #e5c07b; }
      .hljs-function .hljs-title { color: #61afef; }
      .hljs-attr { color: #d19a66; }
      .hljs-variable { color: #e06c75; }
      .hljs-params { color: #e06c75; }
      .hljs-meta { color: #61afef; }
      .hljs-literal { color: #56b6c2; }
      .hljs-regexp { color: #98c379; }
      .hljs-symbol { color: #61afef; }
      .hljs-bullet { color: #98c379; }
      .hljs-section { color: #e06c75; font-weight: bold; }
      .hljs-doctag { color: #c678dd; }
      .hljs-name { color: #e06c75; }
      .hljs-selector-class { color: #e5c07b; }
      .hljs-selector-id { color: #61afef; }
      .hljs-emphasis { font-style: italic; }
      .hljs-strong { font-weight: bold; }
    </style>
  </head><body>
    <div class="code-header"><span class="badge">${escapeHtml(langLabel)}</span> Syntax Highlighted</div>
    <pre><code class="hljs">${highlightedCode}</code></pre>
  </body></html>`;
}

// ─── Mermaid Diagram Preview ───
function mermaidPreview(code: string): string {
  const diagramId = 'mermaid-diagram-' + Math.random().toString(36).slice(2, 8);
  const escapedCode = escapeHtml(code);

  return `<!DOCTYPE html><html><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <script src="https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js"></script>
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      body { background: #1a1a1a; color: #e4e4e7; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; display: flex; flex-direction: column; min-height: 100vh; }
      .mermaid-header { padding: 8px 16px; background: #212121; border-bottom: 1px solid rgba(255,255,255,0.08); font-size: 11px; color: #6b6b6b; display: flex; gap: 8px; align-items: center; flex-shrink: 0; }
      .mermaid-header .badge { padding: 2px 6px; border-radius: 3px; background: rgba(16,185,129,0.2); color: #10b981; font-size: 10px; font-weight: 600; }
      .mermaid-body { flex: 1; display: flex; align-items: center; justify-content: center; padding: 24px; overflow: auto; }
      #${diagramId} { max-width: 100%; }
      .mermaid-error { background: rgba(239,68,68,0.1); border: 1px solid rgba(239,68,68,0.2); border-radius: 8px; padding: 12px 16px; color: #f87171; font-size: 12px; max-width: 500px; text-align: center; }
      .mermaid-loading { color: #6b6b6b; font-size: 13px; text-align: center; padding: 40px; }
    </style>
  </head><body>
    <div class="mermaid-header"><span class="badge">MERMAID</span> <span>Diagram</span></div>
    <div class="mermaid-body">
      <div class="mermaid-loading" id="loading">Rendering diagram…</div>
      <div class="mermaid" id="${diagramId}" style="display:none">${escapedCode}</div>
    </div>
    <script>
      (function() {
        var loading = document.getElementById('loading');
        var diagram = document.getElementById('${diagramId}');
        if (typeof mermaid === 'undefined') {
          loading.innerHTML = '<div class="mermaid-error"><strong>Failed to load Mermaid library.</strong></div>';
          return;
        }
        mermaid.initialize({
          startOnLoad: false,
          theme: 'dark',
          themeVariables: {
            background: '#1a1a1a',
            primaryColor: '#10b981',
            secondaryColor: '#3b82f6',
            tertiaryColor: '#8b5cf6',
            primaryTextColor: '#e4e4e7',
            secondaryTextColor: '#a8a8a8',
            lineColor: '#6b6b6b',
            fontSize: '14px',
          },
          flowchart: { useMaxWidth: true, htmlLabels: true },
          sequence: { showSequenceNumbers: true },
        });
        try {
          mermaid.run({ nodes: [diagram] }).then(function() {
            loading.style.display = 'none';
            diagram.style.display = 'block';
          }).catch(function(err) {
            loading.innerHTML = '<div class="mermaid-error"><strong>Failed to render diagram:</strong> ' + escapeHtml(err.message || err) + '</div>';
          });
        } catch (e) {
          loading.innerHTML = '<div class="mermaid-error"><strong>Diagram Error:</strong> ' + escapeHtml(e.message || e) + '</div>';
        }
        function escapeHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
      })();
    </script>
  </body></html>`;
}

// ─── Chart.js Interactive Chart Preview ───
function chartPreview(code: string): string {
  const chartId = 'chart-' + Math.random().toString(36).slice(2, 8);
  const escapedCode = escapeHtml(code);
  const trimmedCode = code.trim();

  return `<!DOCTYPE html><html><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <script src="https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/chartjs-plugin-datalabels@2/dist/chartjs-plugin-datalabels.min.js"></script>
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      body { background: #1a1a1a; color: #e4e4e7; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; display: flex; flex-direction: column; min-height: 100vh; }
      .chart-header { padding: 8px 16px; background: #212121; border-bottom: 1px solid rgba(255,255,255,0.08); font-size: 11px; color: #6b6b6b; display: flex; gap: 8px; align-items: center; flex-shrink: 0; }
      .chart-header .badge { padding: 2px 6px; border-radius: 3px; background: rgba(236,72,153,0.2); color: #ec4899; font-size: 10px; font-weight: 600; }
      .chart-body { flex: 1; display: flex; align-items: center; justify-content: center; padding: 24px; }
      .chart-wrap { width: 100%; max-width: 700px; margin: 0 auto; position: relative; }
      .chart-error { background: rgba(239,68,68,0.1); border: 1px solid rgba(239,68,68,0.2); border-radius: 8px; padding: 12px 16px; color: #f87171; font-size: 12px; max-width: 500px; text-align: center; }
      .chart-loading { color: #6b6b6b; font-size: 13px; text-align: center; padding: 40px; }
      .chart-footer { padding: 8px 16px; border-top: 1px solid rgba(255,255,255,0.04); font-size: 10px; color: #6b6b6b; text-align: center; flex-shrink: 0; }
    </style>
  </head><body>
    <div class="chart-header"><span class="badge">CHART</span> <span>Interactive Chart</span> <span style="margin-left:auto;font-size:10px">Chart.js</span></div>
    <div class="chart-body">
      <div class="chart-wrap">
        <div class="chart-loading" id="loading">Rendering chart…</div>
        <canvas id="${chartId}" style="display:none"></canvas>
      </div>
    </div>
    <div class="chart-footer">Click legend items to toggle visibility · Interactive</div>
    <script>
      (function() {
        var loading = document.getElementById('loading');
        var canvas = document.getElementById('${chartId}');
        if (typeof Chart === 'undefined') {
          loading.innerHTML = '<div class="chart-error"><strong>Chart.js failed to load.</strong></div>';
          return;
        }
        try {
          var config = ${trimmedCode || 'null'};
          if (!config || typeof config !== 'object') {
            throw new Error('Chart config must be a valid JSON object');
          }
          // Apply dark theme defaults
          config.options = config.options || {};
          config.options.responsive = true;
          config.options.maintainAspectRatio = true;
          config.options.plugins = config.options.plugins || {};
          config.options.plugins.legend = config.options.plugins.legend || {};
          config.options.plugins.legend.labels = config.options.plugins.legend.labels || {};
          config.options.plugins.legend.labels.color = '#a8a8a8';
          config.options.plugins.title = config.options.plugins.title || {};
          config.options.plugins.title.color = '#e4e4e7';
          config.options.color = '#a8a8a8';
          // Apply dark grid lines
          config.options.scales = config.options.scales || {};
          if (config.options.scales.x) {
            config.options.scales.x.grid = config.options.scales.x.grid || {};
            config.options.scales.x.grid.color = 'rgba(255,255,255,0.06)';
            config.options.scales.x.ticks = config.options.scales.x.ticks || {};
            config.options.scales.x.ticks.color = '#6b6b6b';
          }
          if (config.options.scales.y) {
            config.options.scales.y.grid = config.options.scales.y.grid || {};
            config.options.scales.y.grid.color = 'rgba(255,255,255,0.06)';
            config.options.scales.y.ticks = config.options.scales.y.ticks || {};
            config.options.scales.y.ticks.color = '#6b6b6b';
          }
          loading.style.display = 'none';
          canvas.style.display = 'block';
          new Chart(canvas, config);
        } catch (e) {
          loading.innerHTML = '<div class="chart-error"><strong>Chart Error:</strong> ' + escapeHtml(e.message || e) + '</div>';
        }
        function escapeHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
      })();
    </script>
  </body></html>`;
}

// ─── GLTF/GLB/OBJ 3D Preview — use Three.js ───
function gltfPreview(code: string, ext: string): string {
  if (code.startsWith('data:') || code.startsWith('http://') || code.startsWith('https://')) {
    const modelSrc = escapeHtml(code);
    const isObj = ext === 'obj';
    const loaderScript = isObj
      ? `<script src="https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/OBJLoader.js"></script>`
      : `<script src="https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js"></script>`;
    const loadCall = isObj
      ? `new THREE.OBJLoader().load('${modelSrc}', onSuccess, undefined, onError);`
      : `new THREE.GLTFLoader().load('${modelSrc}', onSuccess, undefined, onError);`;

    return `<!DOCTYPE html><html><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>
      <script src="https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js"></script>
      ${loaderScript}
      <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { background: #1a1a1a; overflow: hidden; }
        canvas { display: block; }
        .model-header { position: fixed; top: 0; left: 0; right: 0; padding: 8px 16px; background: rgba(33,33,33,0.9); backdrop-filter: blur(8px); border-bottom: 1px solid rgba(255,255,255,0.08); font-size: 11px; color: #6b6b6b; display: flex; gap: 8px; align-items: center; z-index: 10; }
        .model-header .badge { padding: 2px 6px; border-radius: 3px; background: rgba(129,140,248,0.2); color: #818cf8; font-size: 10px; font-weight: 600; }
        .model-loading { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; color: #6b6b6b; font-size: 13px; z-index: 5; background: #1a1a1a; }
        .model-error { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; z-index: 5; background: #1a1a1a; }
        .model-error div { background: rgba(239,68,68,0.1); border: 1px solid rgba(239,68,68,0.2); border-radius: 8px; padding: 20px; text-align: center; color: #f87171; font-size: 13px; max-width: 400px; }
      </style>
    </head><body>
      <div class="model-header"><span class="badge">3D</span> <span>${ext.toUpperCase()} Viewer</span> <span style="margin-left:auto;font-size:10px">Drag to rotate · Scroll to zoom</span></div>
      <div class="model-loading" id="loading">Loading 3D model…</div>
      <div class="model-error" id="error" style="display:none"><div><strong>Failed to load 3D model</strong></div></div>
      <script>
        (function() {
          var scene = new THREE.Scene();
          scene.background = new THREE.Color(0x1a1a1a);
          var camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 1000);
          var renderer = new THREE.WebGLRenderer({ antialias: true });
          renderer.setSize(window.innerWidth, window.innerHeight);
          renderer.setPixelRatio(window.devicePixelRatio);
          renderer.toneMapping = THREE.ACESFilmicToneMapping;
          renderer.toneMappingExposure = 1.2;
          document.body.appendChild(renderer.domElement);

          var controls = new THREE.OrbitControls(camera, renderer.domElement);
          controls.enableDamping = true;
          controls.dampingFactor = 0.05;

          var ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
          scene.add(ambientLight);
          var dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
          dirLight.position.set(5, 10, 7.5);
          scene.add(dirLight);
          var hemiLight = new THREE.HemisphereLight(0xddeeff, 0x0f0e0d, 0.4);
          scene.add(hemiLight);
          var grid = new THREE.GridHelper(10, 20, 0x444444, 0x2a2a2a);
          scene.add(grid);

          function onSuccess(gltfOrObj) {
            var obj = gltfOrObj.scene || gltfOrObj;
            var box = new THREE.Box3().setFromObject(obj);
            var center = box.getCenter(new THREE.Vector3());
            var size = box.getSize(new THREE.Vector3());
            var maxDim = Math.max(size.x, size.y, size.z);
            var scale = 3 / maxDim;
            obj.scale.setScalar(scale);
            obj.position.sub(center.multiplyScalar(scale));
            scene.add(obj);
            camera.position.set(4, 3, 4);
            camera.lookAt(0, 0, 0);
            controls.update();
            document.getElementById('loading').style.display = 'none';
          }

          function onError(err) {
            document.getElementById('loading').style.display = 'none';
            var errEl = document.getElementById('error');
            errEl.style.display = 'flex';
            errEl.querySelector('div').innerHTML = '<strong>Failed to load 3D model</strong><br><span style="font-size:11px;color:#a8a8a8">' + (err.message || err) + '</span>';
          }

          ${loadCall}

          function animate() {
            requestAnimationFrame(animate);
            controls.update();
            renderer.render(scene, camera);
          }
          animate();

          window.addEventListener('resize', function() {
            camera.aspect = window.innerWidth / window.innerHeight;
            camera.updateProjectionMatrix();
            renderer.setSize(window.innerWidth, window.innerHeight);
          });
        })();
      </script>
    </body></html>`;
  }
  return wrapHtml(`<div style="text-align:center;padding:60px 20px"><div style="background:rgba(129,140,248,0.1);border:1px solid rgba(129,140,248,0.2);border-radius:12px;padding:32px;display:inline-block;max-width:400px"><h3 style="color:#818cf8;font-size:16px;margin-bottom:8px">🎲 3D Model</h3><p style="color:#a8a8a8;font-size:13px;line-height:1.6">3D model data. Download to view in a 3D viewer.</p></div></div>`);
}

// ─── Unknown file type fallback ───
function unknownPreview(filename: string, code: string): string {
  const ext = getExt(filename);
  const size = formatSize(code.length);
  return `<!DOCTYPE html><html><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      ${BASE_STYLES}
      body { display: flex; align-items: center; justify-content: center; min-height: 100vh; }
      .fallback { text-align: center; max-width: 360px; }
      .file-icon { width: 64px; height: 64px; margin: 0 auto 16px; background: #212121; border: 1px solid rgba(255,255,255,0.08); border-radius: 12px; display: flex; align-items: center; justify-content: center; font-size: 24px; color: #6b6b6b; }
      .ext-badge { padding: 2px 8px; border-radius: 4px; background: rgba(217,119,6,0.15); color: #d97706; font-size: 12px; font-weight: 600; display: inline-block; margin-bottom: 8px; text-transform: uppercase; }
      h3 { font-size: 16px; font-weight: 700; margin-bottom: 4px; }
      .filename { color: #a8a8a8; font-size: 13px; margin-bottom: 4px; word-break: break-all; }
      .size { color: #6b6b6b; font-size: 11px; margin-bottom: 16px; }
      p { color: #6b6b6b; font-size: 12px; line-height: 1.6; }
      .actions { margin-top: 16px; }
      .actions a { display: inline-block; padding: 8px 16px; background: #d97706; color: white; border-radius: 6px; text-decoration: none; font-size: 12px; font-weight: 600; }
    </style>
  </head><body>
    <div class="fallback">
      <div class="file-icon">${ext ? ext.toUpperCase() : '?'}</div>
      <div class="ext-badge">${ext ? ext.toUpperCase() : 'UNKNOWN'}</div>
      <h3>Preview Not Available</h3>
      <div class="filename">${escapeHtml(filename)}</div>
      <div class="size">${size}</div>
      <p>This file type doesn't support live preview.<br>Switch to the <strong>Code</strong> tab to view the source,<br>or download the file.</p>
      <div class="actions"><a href="#" onclick="parent.postMessage('download','*')">Download File</a></div>
    </div>
  </body></html>`;
}

// ─── Language mapping for highlight.js ───
export function mapLanguageForHljs(language: string): string {
  const lang = (language || '').toLowerCase();
  const map: Record<string, string> = {
    py: 'python', python: 'python',
    js: 'javascript', javascript: 'javascript',
    ts: 'typescript', typescript: 'typescript',
    jsx: 'jsx', tsx: 'tsx',
    json: 'json', xml: 'xml',
    html: 'html', htm: 'html',
    css: 'css', scss: 'scss', less: 'less',
    java: 'java', c: 'c', cpp: 'cpp', h: 'c',
    cs: 'csharp', csharp: 'csharp',
    go: 'go', golang: 'go',
    rs: 'rust', rust: 'rust',
    php: 'php', rb: 'ruby', ruby: 'ruby',
    swift: 'swift', kt: 'kotlin', kotlin: 'kotlin',
    r: 'r',
    sh: 'bash', bash: 'bash', zsh: 'bash',
    ps1: 'powershell', powershell: 'powershell',
    sql: 'sql', graphql: 'graphql',
    dart: 'dart', lua: 'lua',
    pl: 'perl', perl: 'perl', scala: 'scala',
    yaml: 'yaml', yml: 'yaml',
    toml: 'toml', ini: 'ini',
    md: 'markdown', markdown: 'markdown',
    dockerfile: 'dockerfile', makefile: 'makefile',
    obj: 'plaintext',
  };
  return map[lang] || lang;
}

// ─── Code highlighting for the Code tab ───
export function highlightCodeForTab(code: string, language: string): string {
  if (!code) return '';
  const hljsLang = mapLanguageForHljs(language);
  try {
    if (hljs.getLanguage(hljsLang)) {
      return hljs.highlight(code, { language: hljsLang }).value;
    }
    return hljs.highlightAuto(code).value;
  } catch {
    return escapeHtml(code);
  }
}
