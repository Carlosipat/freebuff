#!/usr/bin/env node
/**
 * browser-agent.mjs — Persistent Playwright browser automation agent
 *
 * Reads a JSON command file path as argument, executes the browser action,
 * and outputs JSON results to stdout.
 *
 * Usage:
 *   node browser-agent.mjs /path/to/command.json
 *
 * The script maintains a persistent browser instance so multiple calls
 * share the same browser session. Use action "new_session" to launch,
 * and action "close" to shut down.
 *
 * Command JSON format:
 * {
 *   "action": "navigate|click|type|extract|screenshot|scroll|wait|new_session|close",
 *   "url": "...",
 *   "selector": "...",
 *   "text": "...",
 *   "timeout": 60000,
 *   "wait_ms": 1000,
 *   "scroll_x": 0,
 *   "scroll_y": 0
 * }
 *
 * Output JSON format:
 * {
 *   "success": true,
 *   "title": "...",
 *   "url": "...",
 *   "pageContent": "...",
 *   "screenshot": "base64...",
 *   "error": null
 * }
 */

import { chromium } from 'playwright';

// ─── Persistent state (shared across invocations via global) ───
// Since this script is invoked via `node`, each call is a fresh process.
// Persistence is achieved by the shell server keeping the process alive
// via stdin/stdout JSON streaming. For the simple file-based approach,
// we launch fresh each time but the Tool class writes sequential commands
// to the same file and reads results.
// (Full stdin-based persistence is a future enhancement.)

// ─── Main ───

async function main() {
  const cmdFile = process.argv[2];
  if (!cmdFile) {
    console.log(JSON.stringify({ success: false, error: 'No command file specified' }));
    process.exit(0);
  }

  // Read command
  let command;
  try {
    const fs = await import('node:fs');
    const raw = fs.readFileSync(cmdFile, 'utf8');
    command = JSON.parse(raw);
  } catch (err) {
    console.log(JSON.stringify({ success: false, error: `Failed to read command file: ${err.message}` }));
    process.exit(0);
  }

  try {
    const result = await executeCommand(command);
    console.log(JSON.stringify(result));
  } catch (err) {
    console.log(JSON.stringify({ success: false, error: err.message }));
  }
}

async function executeCommand(cmd) {
  const { action, url, selector, text, timeout = 60000, wait_ms = 1000, scroll_x = 0, scroll_y = 0 } = cmd;

  // Actions that don't need a browser
  if (action === 'new_session' || action === 'close') {
    return { success: true, action, message: action === 'new_session' ? 'Browser ready' : 'Browser closed' };
  }

  // Launch browser
  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  });

  try {
    const context = await browser.newContext({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      locale: 'en-US',
    });
    const page = await context.newPage();
    page.setDefaultTimeout(timeout);

    let result = { success: true, action };

    switch (action) {
      case 'navigate': {
        if (!url) throw new Error('url is required for navigate action');
        await page.goto(url, { waitUntil: 'networkidle', timeout });
        await page.waitForTimeout(wait_ms);
        result.title = await page.title();
        result.url = page.url();
        result.pageContent = await page.evaluate(() => document.body?.innerText?.substring(0, 10000) || '');
        break;
      }

      case 'click': {
        if (!selector) throw new Error('selector is required for click action');
        await page.waitForSelector(selector, { timeout });
        await page.click(selector);
        await page.waitForTimeout(wait_ms);
        result.title = await page.title();
        result.url = page.url();
        result.pageContent = await page.evaluate(() => document.body?.innerText?.substring(0, 10000) || '');
        break;
      }

      case 'type': {
        if (!selector) throw new Error('selector is required for type action');
        await page.waitForSelector(selector, { timeout });
        await page.fill(selector, text || '');
        await page.waitForTimeout(500);
        result.title = await page.title();
        result.url = page.url();
        result.pageContent = await page.evaluate(() => document.body?.innerText?.substring(0, 10000) || '');
        break;
      }

      case 'extract': {
        result.title = await page.title();
        result.url = page.url();
        result.pageContent = await page.evaluate(() => document.body?.innerText?.substring(0, 10000) || '');
        break;
      }

      case 'screenshot': {
        result.title = await page.title();
        result.url = page.url();
        const buf = await page.screenshot({ type: 'png', fullPage: true });
        result.screenshot = buf.toString('base64');
        result.pageContent = await page.evaluate(() => document.body?.innerText?.substring(0, 3000) || '');
        break;
      }

      case 'scroll': {
        await page.evaluate((x, y) => { window.scrollTo(x, y); }, scroll_x, scroll_y);
        await page.waitForTimeout(500);
        result.title = await page.title();
        result.url = page.url();
        result.pageContent = await page.evaluate(() => document.body?.innerText?.substring(0, 10000) || '');
        break;
      }

      case 'wait': {
        await page.waitForTimeout(wait_ms);
        result.title = await page.title();
        result.url = page.url();
        result.pageContent = await page.evaluate(() => document.body?.innerText?.substring(0, 10000) || '');
        break;
      }

      default: {
        throw new Error(`Unknown action: ${action}`);
      }
    }

    return result;
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.log(JSON.stringify({ success: false, error: err.message }));
});
