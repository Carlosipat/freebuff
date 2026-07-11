# Puter.js v2 API Reference

> **Purpose:** This document is a reference for AI coding agents working on the Retrai codebase.
> It documents the **correct** Puter.js v2 API patterns used throughout this project.
> All of these patterns have been verified against the actual source code.

---

## The 7 Golden Rules of Puter.js

```js
// LAW 1: Never call puter.auth.getToken() — Puter auto-handles auth.
// LAW 2: puter.fs.read() returns a Blob. Always await blob.text() or blob.arrayBuffer().
// LAW 3: puter.kv.del() NOT puter.kv.delete() — wrong name throws silently.
// LAW 4: puter.kv.list('prefix*') NOT puter.kv.keys() — that method does not exist.
// LAW 5: response from puter.ai.chat() is response.message.content — NOT response.text
// LAW 6: For streaming: iterate `for await (const part of response)` — part.text or part.reasoning
// LAW 7: puter.fs.write(path, content, { overwrite: true }) to update existing files.
```

**Verification:** All 7 laws are followed consistently across the codebase.
Key file: `src/services/storageService.ts`, `src/services/aiService.ts`

---

## Correct Model Strings

Used in `src/lib/model.registry.ts` — these are the **only** model strings used:

```js
const MODELS = {
  deepseek_flash:  'deepseek/deepseek-v4-flash',  // default — fast, 1M context
  claude_haiku:    'anthropic/claude-haiku-4-5',    // incognito mode — 200K context, vision
  llama_scout:     'meta-llama/llama-4-scout',      // hacking mode — 1M context
};
```

> **Note:** Claude Haiku is prefixed with `anthropic/` — the full Puter.js provider prefix.

---

## AI Chat API (`puter.ai.chat`)

**Source file:** `src/services/aiService.ts`

### Basic Chat (Non-Streaming)

```js
const response = await puter.ai.chat(prompt, {
  model: 'deepseek/deepseek-v4-flash',
  max_tokens: 4096,
  temperature: 0.7,
  stream: false,
  reasoning_effort: 'medium',  // none | low | medium | high | xhigh
  web_search: true,            // enables server-side web search
  billed_to: 'user',           // user-pays model
});

const text = response.message.content; // ✅ correct — NOT response.text
```

### Streaming Chat

```js
const stream = await puter.ai.chat(prompt, {
  model: 'deepseek/deepseek-v4-flash',
  stream: true,
});

let fullText = '';
for await (const part of stream) {
  if (part.text)    fullText += part.text;
  if (part.reasoning) console.log('Thinking:', part.reasoning); // DeepSeek reasoning tokens
}
```

### With Tools (Function Calling)

```js
const response = await puter.ai.chat(messages, {
  model: 'deepseek/deepseek-v4-flash',
  tools: toolDefinitions, // OpenAI-format function definitions
});

const toolCalls = response.message.tool_calls || [];
// toolCalls[i].function.name — tool name
// toolCalls[i].function.arguments — JSON string of arguments
```

### Web Search Mode

```js
const response = await puter.ai.chat(prompt, {
  model: 'deepseek/deepseek-v4-flash',
  web_search: true,   // Puter handles search server-side — no API key needed
  latest_news: true,  // also include latest news context
});
```

### System Message Handling

Puter's API only accepts roles `"user"` and `"assistant"`. System messages are converted:

```js
// In src/services/aiService.ts — normalizePuterMessages():
if (m.role === 'system') {
  return {
    role: 'user',
    content: `[System instruction]\n${m.content}`,
  };
}
```

---

## Key-Value Storage API (`puter.kv`)

**Source file:** `src/services/storageService.ts`

```js
// SET
await puter.kv.set('key', JSON.stringify({ data: 'value' }));

// GET — returns a string or null
const raw = await puter.kv.get('key');
const data = raw ? JSON.parse(raw) : null;

// DELETE — use .del() NOT .delete()
await puter.kv.del('key');

// LIST — use .list() NOT .keys()
const keys = await puter.kv.list('prefix:*');              // key names only
const entries = await puter.kv.list('prefix:*', true);     // [{ key, value }]

// EXPIRE — set TTL in seconds
await puter.kv.expire('key', 3600); // expires in 1 hour

// INCR / DECR — atomic counters
await puter.kv.incr('counter', 1);
await puter.kv.decr('counter', 1);
```

---

## File System API (`puter.fs`)

**Source file:** `src/services/storageService.ts`

### Reading Files

```js
// read() returns a Blob — always call .text() or .arrayBuffer()
const blob = await puter.fs.read('path/to/file.txt');
const text = await blob.text();       // ✅ correct
const buffer = await blob.arrayBuffer(); // for binary files
```

### Writing Files

```js
// Write with overwrite option
await puter.fs.write('path/to/file.txt', content, { overwrite: true });

// Write with auto-rename on conflict
await puter.fs.write('path/to/file.txt', content, { dedupeName: true });
```

### Directory Operations

```js
// Create directories
await puter.fs.mkdir('path/to/dir', { recursive: true });

// List directory contents
const items = await puter.fs.readdir('path/to/dir');
// items[i].name, items[i].is_dir, items[i].size, items[i].path

// Delete files/directories
await puter.fs.delete('path/to/file.txt');
await puter.fs.delete('path/to/dir', { recursive: true });

// File metadata
const stat = await puter.fs.stat('path/to/file.txt');
```

### Move / Copy / Rename

```js
await puter.fs.move('old/path', 'new/path', { overwrite: true });
await puter.fs.rename('old.txt', 'new.txt');
await puter.fs.copy('source.txt', 'dest.txt');
await puter.fs.copy('source.txt', 'dest.txt', { overwrite: true });
```

### File Existence Check

```js
// try/catch pattern with fs.stat or fs.read
async function fileExists(path) {
  try {
    await puter.fs.stat(path);
    return true;
  } catch {
    return false;
  }
}
```

---

## Auth API (`puter.auth`)

**Source file:** `src/services/authService.ts`

```js
// Check if signed in (synchronous)
const isSignedIn = puter.auth.isSignedIn();

// Get current user (async)
const user = await puter.auth.getUser();
// user.username, user.uuid, user.email, user.name

// Sign in — MUST be triggered from user action (button click)
await puter.auth.signIn();

// Sign out
await puter.auth.signOut();

// ❌ NEVER DO THIS:
// const token = puter.auth.getToken(); — Puter injects auth automatically
```

---

## Quick Reference: Corrections Table

| Wrong Pattern | Correct Pattern |
|---|---|
| `puter.auth.getToken()` | Remove — Puter auto-handles auth |
| `puter.kv.keys()` | `puter.kv.list('prefix*')` |
| `puter.kv.delete('key')` | `puter.kv.del('key')` |
| `const text = await puter.fs.read(path)` | `const blob = await puter.fs.read(path); const text = await blob.text()` |
| `response.text` | `response.message.content` |
| `model: 'DeepSeek v4 Flash'` | `model: 'deepseek/deepseek-v4-flash'` |
| `model: 'claude-haiku'` | `model: 'anthropic/claude-haiku-4-5'` |
| `model: 'meta-llama/llama-4-scout'` | Already correct |
| `puter.fs.write(path, content)` (overwrite default) | `puter.fs.write(path, content, { overwrite: true })` |
| SerpAPI / external search APIs | `puter.ai.chat(prompt, { web_search: true })` — free, server-side |
| Render backend (Express) | All logic runs in Puter.js frontend — no backend needed |

---

## Key Implementation Files

| File | Purpose | Key Functions |
|---|---|---|
| `src/services/aiService.ts` | Puter AI chat wrapper | `chatStream()`, `chatNonStreaming()`, `webSearchChat()` |
| `src/services/storageService.ts` | KV + FS storage wrapper | `kvGet`, `kvSet`, `kvDel`, `kvList`, `fsReadText`, `fsWrite`, `fsDelete`, `fsReaddir` |
| `src/services/authService.ts` | Authentication wrapper | `signIn()`, `signOut()`, `getUser()`, `isSignedIn()` |
| `src/lib/model.registry.ts` | Model registry | `MODEL_REGISTRY`, `getModel()`, `getModelName()` |
| `src/services/chatService.ts` | Chat orchestrator | `sendMessage()`, `createSession()`, `loadSession()` |
| `src/services/thoughtService.ts` | Extended thinking | `injectExtendedThinkingPrompt()`, `capBudgetForModel()` |
| `src/services/adaptiveThinkingService.ts` | Adaptive thinking | `assessTaskComplexity()`, `generateAdaptivePrompt()` |
| `src/services/structuredOutputService.ts` | Structured outputs | `validateStructuredOutput()`, `generateStructuredPrompt()` |
| `src/services/citationService.ts` | Citations | `extractCitations()`, `formatCitationsForDisplay()`, `parseCitationsResponse()` |
| `src/services/memoryService.ts` | Memory system | `saveMemory()`, `loadMemories()`, `autoExtractFacts()` |
| `src/services/bashSimulatorService.ts` | Bash simulator | `executeBashCommand()`, `isDangerousCommand()` |
| `src/services/codeExecutionEngine.ts` | Code execution | `executeCode()` — Pyodide Python + Web Worker JS |
| `src/services/batchProcessingService.ts` | Batch processing | `submitBatch()`, `getBatchResults()` |
| `src/services/embeddingService.ts` | Embeddings | `getEmbedding()`, `semanticSearch()` — Transformers.js |
| `src/services/mcpService.ts` | MCP server integration | `connectMcpServer()`, `executeMcpTool()` |
| `src/services/previewEngine.ts` | HTML preview | `renderPreview()` — sandboxed iframe |
| `src/tools/registry.ts` | Tool registry | `registerBuiltinTools()`, `execute()`, `getToolSystemPrompt()` |
