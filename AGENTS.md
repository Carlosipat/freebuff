# AGENTS.md

## Purpose
This file helps AI coding agents understand the `frontend-react` codebase quickly and make safe, effective edits.

## Project type
- Single frontend application built with Vite, React 19, TypeScript, and Tailwind CSS.
- No backend code is present in this workspace; focus is on the browser app and local services.

## Key commands
- `npm install` — install dependencies
- `npm run dev` — start the Vite development server
- `npm run build` — run TypeScript build and Vite production build
- `npm run preview` — preview the built app locally
- `npm run typecheck` — run TypeScript type checking
- `npm run test` — run Vitest tests
- `npm run test:watch` — run Vitest in watch mode

## Important file locations
- `src/main.tsx` — app entrypoint
- `src/App.tsx` — main layout and navigation
- `src/context/AppContext.tsx` — global state, app actions, and boot logic
- `src/features/` — feature pages and view-specific UI
- `src/components/` — shared UI components
- `src/services/` — app services, including auth, chat, storage, tools, and memory
- `src/tools/` — tool interfaces, tool registry, and built-in tool implementations
- `src/tasks/` — task execution framework used by the app
- `src/types/` — shared TypeScript models and domain types
- `vite.config.ts` — Vite config and `@` alias to `/src`

## Conventions
- Uses the `@` import alias for source imports, e.g. `@/services/chatService`.
- State is centralized in `AppContext` and consumed via `useApp()`.
- `chatService.ts` orchestrates chat sessions and tool call parsing, including `<retrai_tool>` tags.
- UI feature modules are under `src/features`, while reusable controls live under `src/components`.
- The app is browser-first, with direct DOM/window usage in some layout code.

## Editing guidance
- Preserve TypeScript types and React hooks conventions.
- Prefer small, incremental changes to UI behaviors and state transitions.
- When adding new features, follow the existing layout of `features/` and `components/`.
- For task or tool changes, inspect `src/tools/Tool.ts`, `src/tools/registry.ts`, and `src/tasks/manager.ts`.

## Notes for agents
- There is no monorepo root documentation or `.github/copilot-instructions.md` in this workspace.
- Agents should not assume server-side or backend APIs beyond the local frontend services present here.
- The app uses local storage / key-value utilities for chat and artifact persistence through `storageService`.
- `public/sw.js` implements a service worker, so avoid conflicting with app offline/static behavior unless explicitly updating PWA functionality.

## Puter.js v2 API Reference

> **Full reference:** See `PUTER_JS_REFERENCE.md` for a comprehensive guide with code examples.

### The 7 Golden Rules

1. **Never call `puter.auth.getToken()`** — Puter auto-handles auth internally.
2. **`puter.fs.read()` returns a Blob** — always call `.text()` or `.arrayBuffer()` on it.
3. **Use `puter.kv.del()` NOT `puter.kv.delete()`** — wrong name throws silently.
4. **Use `puter.kv.list('prefix*')` NOT `puter.kv.keys()`** — `.keys()` does not exist.
5. **Response is `response.message.content`** — NOT `response.text`, `response.content`, or `response.message.text`.
6. **For streaming: `for await (const part of stream)`** — use `part.text` for content, `part.reasoning` for DeepSeek thinking tokens.
7. **Write with `puter.fs.write(path, content, { overwrite: true })`** to update existing files.

### Correct Model Strings

```
deepseek/deepseek-v4-flash      — default (fast, 1M context)
anthropic/claude-haiku-4-5       — incognito mode (200K context, vision)
meta-llama/llama-4-scout         — hacking mode (1M context, free)
```

### Quick Corrections Table

| Wrong Pattern | Correct Pattern |
|---|---|
| `puter.auth.getToken()` | Remove — Puter auto-handles auth |
| `puter.kv.keys()` | `puter.kv.list('prefix*')` |
| `puter.kv.delete('key')` | `puter.kv.del('key')` |
| `const text = await puter.fs.read(path)` | `const blob = await puter.fs.read(path); const text = await blob.text()` |
| `response.text` | `response.message.content` |
| `model: 'DeepSeek v4 Flash'` | `model: 'deepseek/deepseek-v4-flash'` |
| `model: 'claude-haiku'` | `model: 'anthropic/claude-haiku-4-5'` (with provider prefix) |
| `puter.fs.write(path, content)` | `puter.fs.write(path, content, { overwrite: true })` |
| SerpAPI / external search | `puter.ai.chat(prompt, { web_search: true })` — free, no key |
| Render / Express backend | All logic runs in Puter.js frontend — no backend needed |

### Key Service File Patterns

| File | Purpose |
|---|---|
| `src/services/aiService.ts` | Puter AI chat wrapper — `chatStream()`, `chatNonStreaming()`, `webSearchChat()` |
| `src/services/storageService.ts` | KV (`puter.kv.*`) + FS (`puter.fs.*`) storage wrapper |
| `src/services/authService.ts` | Auth wrapper — `signIn()`, `getUser()`, `isSignedIn()` |
| `src/lib/model.registry.ts` | Model registry with IDs, context windows, and pricing |
| `src/services/chatService.ts` | Chat orchestrator — send messages, tool loop, citations, memory
