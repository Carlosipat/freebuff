/**
 * sandboxTemplate.ts — Sandboxed iframe HTML template generator
 *
 * Generates a complete HTML document that loads React, ReactDOM, Babel standalone,
 * and Tailwind CSS from CDN, then executes the compiled JavaScript code.
 *
 * Layer 2 of the 4-Layer Architecture for Interactive Previews.
 */

export function getSandboxTemplate(compiledJsCode: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <script src="https://cdn.tailwindcss.com"></script>
  <script crossorigin src="https://unpkg.com/react@18/umd/react.production.min.js"></script>
  <script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.production.min.js"></script>
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif; }
    .error-banner {
      background: rgba(239,68,68,0.08);
      border: 1px solid rgba(239,68,68,0.2);
      border-radius: 8px;
      padding: 12px 16px;
      margin: 16px;
      color: #ef4444;
      font-family: monospace;
      font-size: 12px;
      white-space: pre-wrap;
    }
  </style>
</head>
<body class="bg-white dark:bg-[#0a0a0a] p-4">
  <div id="root"></div>
  <script>
    (function() {
      var rootEl = document.getElementById('root');
      var { useState, useEffect, useMemo, useRef, useCallback, useReducer } = React;

      try {
        var code = ${JSON.stringify(compiledJsCode)};
        eval(code);

        var RootComponent = typeof exports !== 'undefined' && exports.default
          ? exports.default
          : (function() {
              var candidates = Object.keys(window).filter(function(k) {
                return typeof window[k] === 'function' && /^[A-Z]/.test(k);
              });
              return candidates.length > 0 ? window[candidates[candidates.length - 1]] : null;
            })();

        if (RootComponent) {
          ReactDOM.createRoot(rootEl).render(React.createElement(RootComponent));
        } else {
          rootEl.innerHTML = '<div class="error-banner">No React component found. Export default or use a component named with a capital letter (e.g. App).</div>';
        }
      } catch (error) {
        rootEl.innerHTML = '<div class="error-banner"><strong>Runtime Error:</strong> ' + escapeHtml(error.message) + '</div>';
      }

      function escapeHtml(s) {
        return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
      }
    })();
  </script>
</body>
</html>`;
}

/**
 * Extract code from a markdown code block.
 * Strips ```jsx, ```javascript, ```tsx, ```html, etc. and returns the inner code.
 */
export function extractCodeFromBlock(raw: string): string {
  return raw
    .replace(/^```[\w-]*\s*\n?/gm, '')
    .replace(/\n?```\s*$/g, '')
    .trim();
}

/**
 * Clean up raw AI output that may include markdown fences and extra commentary,
 * and return just the executable code block.
 */
export function extractPreviewCode(rawAiOutput: string): string {
  // Try to find ```jsx, ```tsx, ```javascript, or ```html block
  const blockMatch = rawAiOutput.match(/```(jsx|tsx|javascript|js|ts|html)\s*\n?([\s\S]*?)```/);
  if (blockMatch) {
    return blockMatch[2].trim();
  }
  // Fallback: just strip all fences
  return extractCodeFromBlock(rawAiOutput);
}
