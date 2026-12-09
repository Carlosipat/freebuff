/**
 * InputBar.tsx — Full chat input bar with attachment support.
 *
 * Features:
 * - Auto-growing textarea (1–6 rows)
 * - Attachment strip with image/file chips + upload progress
 * - File attach button (paperclip) with badge count
 * - Voice input button
 * - Send/Stop button
 * - Drag-and-drop overlay
 * - Paste from clipboard
 * - Slash command autocomplete dropdown
 * - Model selector dropdown
 */

import { useState, useRef, useCallback, useEffect, type KeyboardEvent, type ChangeEvent } from 'react';
import { useSyncExternalStore } from 'react';
import { getUsageState, subscribeUsage } from '@/services/usageStore';
import type { Attachment } from '@/types/attachment';
import { AttachmentStrip } from './AttachmentStrip';
import { AttachmentButton } from './AttachmentButton';
import { IconSend, IconStop, IconMic, IconModel, IconChevronDown, IconShield } from '@/components/Icons';
import { ModelSelector } from './ModelSelector';
import { QuotaCountdown } from './QuotaCountdown';
import type { ModelEntry } from '@/types/models';

// ─── Slash Skill Type ───
interface SlashSkill {
  id: string;
  command: string;
  name: string;
  description: string;
  category?: string;
  prompt: string;
}

interface InputBarProps {
  // Input state
  input: string;
  onInputChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  isStreaming: boolean;

  // Attachments
  attachments: Attachment[];
  onFilesSelected: (files: FileList) => void;
  onRemoveAttachment: (id: string) => void;
  onRetryAttachment?: (id: string) => void;
  onClearAttachments?: () => void;
  hasUploading: boolean;

  // Voice input
  voiceState: 'idle' | 'listening' | 'error' | 'unsupported';
  voiceInterim: string;
  onVoiceToggle: () => void;

  // Slash commands
  slashSuggestions: SlashSkill[];
  showSlashDropdown: boolean;
  selectedSlashIdx: number;
  onInsertSlashCommand: (skill: SlashSkill) => void;
  onSetSlashIdx: (idx: number) => void;
  onCloseSlashDropdown: () => void;

  // Model selector (legacy)
  selectedModel: string;
  modelNames: Record<string, string>;
  showModelDropdown: boolean;
  onToggleModelDropdown: () => void;
  onSelectModel: (modelId: string) => void;
  models?: Array<{ id: string; label: string; provider: string }>;
  // New grouped model selector (replaces legacy dropdown when provided)
  modelSelectorGroups?: Array<{
    label: string;
    icon: string;
    models: ModelEntry[];
  }>;

  // Drag over state (managed internally + exposed)
  isDragOver?: boolean;
  onDragOver?: (over: boolean) => void;

  // Token usage display
  tokenUsage?: { input: number; output: number } | null;

  // Disabled state
  disabled?: boolean;

  // Callback when a file action (paste/drop) is blocked by quota or session limit
  onBlockedFileAction?: (reason: 'quota_exceeded' | 'session_blocked') => void;

  // Quota / countdown
  quotaCountdown?: {
    hasApiData: boolean;
    creditsUsed: number;
    creditsTotal: number;
    msUntilReset: number;
  } | null;

  // Per-user session message tracking (25 msgs / 3 hrs or 15 hrs heavy)
  sessionTracking?: {
    count: number;
    max: number;
    remaining: number;
    msUntilReset: number;
    isBlocked: boolean;
    heavyMode?: boolean;
    pacingLabel?: string;
  };

  /** Whether incognito mode is active */
  incognitoOn?: boolean;

  /** When uncensored mode is active, the model name shown as locked in the badge */
  modelLockedTo?: string;
  /** Display name for the locked model badge */
  modelLockedName?: string;

  /** Uncensored mode extras */
  /** Proxy bar component rendered inside input bar when uncensored mode is active */
  proxyBar?: React.ReactNode;

  /** Uncensored mode toggle */
  hackingMode: boolean;
  onToggleHacking: () => void;
}

export function InputBar({
  input,
  onInputChange,
  onSend,
  onStop,
  isStreaming,

  attachments,
  onFilesSelected,
  onRemoveAttachment,
  onRetryAttachment,
  onClearAttachments,
  hasUploading,

  voiceState,
  voiceInterim,
  onVoiceToggle,

  slashSuggestions,
  showSlashDropdown,
  selectedSlashIdx,
  onInsertSlashCommand,
  onSetSlashIdx,
  onCloseSlashDropdown,

  selectedModel,
  modelNames,
  showModelDropdown,
  onToggleModelDropdown,
  onSelectModel,
  models: modelsProp = [],
  modelSelectorGroups,

  isDragOver: externalDragOver,
  onDragOver: externalOnDragOver,

  tokenUsage,

  disabled = false,
  onBlockedFileAction,
  quotaCountdown,
  sessionTracking,

  incognitoOn,
  modelLockedTo,
  modelLockedName,
  proxyBar,

  hackingMode,
  onToggleHacking,
}: InputBarProps) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const modelBtnRef = useRef<HTMLDivElement>(null);
  const [internalDragOver, setInternalDragOver] = useState(false);

  const isDragOver = externalDragOver ?? internalDragOver;
  const setDragOver = externalOnDragOver ?? setInternalDragOver;

  // Check if sending should be blocked (including quota exceeded + session limit)
  const quotaExceeded = quotaCountdown ? quotaCountdown.creditsTotal > 0 && quotaCountdown.creditsUsed >= quotaCountdown.creditsTotal : false;
  const usageState = useSyncExternalStore(subscribeUsage, getUsageState, getUsageState);
  const usageExhausted = usageState.allowance > 0 && usageState.remaining <= 0;
  const sessionBlocked = sessionTracking?.isBlocked ?? false;
  const hasUploadingAttachments = attachments.some(a => a.status === 'uploading');
  const hasReadyAttachments = attachments.length > 0 && !hasUploadingAttachments;
  const sendDisabled = (!input.trim() && !hasReadyAttachments) || hasUploadingAttachments || disabled || isStreaming || quotaExceeded || sessionBlocked || usageExhausted;
  const sendLabel = hasUploadingAttachments ? 'Uploading…' : hasReadyAttachments && !input.trim() ? 'Send files' : 'Send';

  const autoResize = useCallback((el: HTMLTextAreaElement) => {
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 160) + 'px';
    el.style.overflowY = el.scrollHeight > 160 ? 'auto' : '';
  }, []);

  // Reset textarea height whenever the input is cleared externally (send, new chat, chat switch)
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    if (input === '') {
      el.value = '';
      el.style.height = 'auto';
      autoResize(el);
    }
  }, [input, autoResize]);

  const handleKeyDown = useCallback((e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Slash command autocomplete navigation
    if (showSlashDropdown && slashSuggestions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        onSetSlashIdx(Math.min(selectedSlashIdx + 1, slashSuggestions.length - 1));
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        onSetSlashIdx(Math.max(selectedSlashIdx - 1, 0));
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        onInsertSlashCommand(slashSuggestions[selectedSlashIdx]);
        return;
      }
      if (e.key === 'Escape') {
        onCloseSlashDropdown();
        return;
      }
    }

    // Enter to send (Ctrl+Enter / Cmd+Enter / Enter alone)
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || !e.shiftKey)) {
      e.preventDefault();
      onSend();
    }
  }, [showSlashDropdown, slashSuggestions, selectedSlashIdx, onSetSlashIdx, onInsertSlashCommand, onCloseSlashDropdown, onSend]);

  const handlePaste = useCallback((e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    setTimeout(() => {
      if (inputRef.current) autoResize(inputRef.current);
    }, 0);
    if (quotaExceeded || sessionBlocked) {
      onBlockedFileAction?.(quotaExceeded ? 'quota_exceeded' : 'session_blocked');
      return;
    }
    const items = e.clipboardData?.items;
    if (!items) return;
    const pastedFiles: File[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      // Accept all pasted file types
      if (item.kind === 'file') {
        const file = item.getAsFile();
        if (file) pastedFiles.push(file);
      }
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      const dt = new DataTransfer();
      pastedFiles.forEach(f => dt.items.add(f));
      onFilesSelected(dt.files);
    }
  }, [onFilesSelected, quotaExceeded, sessionBlocked, onBlockedFileAction]);

  const handleChange = useCallback((e: ChangeEvent<HTMLTextAreaElement>) => {
    onInputChange(e.target.value);
    autoResize(e.target);
  }, [onInputChange, autoResize]);

  // Single renderer for the uncensored badge/chip so it can never be duplicated.
  const renderUncensoredChip = useCallback(() => {
    if (!incognitoOn) return null;
    return (
      <button
        data-uncensored-chip="true"
        className={`flex items-center gap-1 px-2 py-1 rounded-[6px] text-[11px] font-medium border transition-all active:scale-90 ${
          hackingMode
            ? 'bg-[rgba(34,197,94,0.15)] border-[rgba(34,197,94,0.3)] text-[#22c55e] shadow-sm'
            : 'bg-bg-3 border-border text-text2 hover:bg-bg-4 hover:text-text hover:border-accent/40'
        }`}
        onClick={onToggleHacking}
        title={hackingMode ? 'Disable uncensored mode' : 'Enable uncensored mode — AI operates without restrictions'}
      >
        <IconShield className={`w-3.5 h-3.5 ${hackingMode ? 'animate-shieldPulse' : ''}`} />
        <span>{hackingMode ? 'Uncensored' : 'Uncensored'}</span>
      </button>
    );
  }, [incognitoOn, hackingMode, onToggleHacking]);

  return (
    <div id="input-area" className="px-5 pt-2 bg-bg flex-shrink-0 max-sm:px-3 max-sm:pt-1.5" style={{ paddingBottom: 'calc(8px + env(safe-area-inset-bottom))' }}>
      <div
        className={`input-box bg-bg-2 border rounded-[26px] transition-colors focus-within:border-border2 relative ${
          isDragOver
            ? 'border-accent bg-accent-bg/30 shadow-[0_0_0_2px_rgba(var(--accent-rgb),0.2)]'
            : 'border-border2'
        }`}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!sessionBlocked) {
            setDragOver(true);
          }
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDragOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDragOver(false);
          if (quotaExceeded || sessionBlocked) {
            onBlockedFileAction?.(quotaExceeded ? 'quota_exceeded' : 'session_blocked');
            return;
          }
          // Accept all dropped file types
          const items = e.dataTransfer?.files;
          if (!items || items.length === 0) return;
          onFilesSelected(items);
        }}
      >
        {/* Attachment Strip */}
        <AttachmentStrip
          attachments={attachments}
          onRemove={onRemoveAttachment}
          onRetry={onRetryAttachment}
          onClearAll={onClearAttachments}
        />

        {/* Quota exceeded banner — shown inside the input box when blocked */}
      {quotaExceeded && quotaCountdown && (
        <QuotaCountdown
          hasApiData={quotaCountdown.hasApiData}
          creditsUsed={quotaCountdown.creditsUsed}
          creditsTotal={quotaCountdown.creditsTotal}
          initialMsUntilReset={quotaCountdown.msUntilReset}
        />
      )}

      {/* Drag-over overlay — file drop indicator */}
        {isDragOver && (
          <div className={`absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 rounded-[12px] border-2 border-dashed pointer-events-none transition-all duration-200 ${
            quotaExceeded
              ? 'border-danger/60 bg-danger/10'
              : 'border-accent/60 bg-accent-bg/20 backdrop-blur-[2px]'
          }`}>
            {/* File upload icon */}
            <svg
              className={`w-8 h-8 ${quotaExceeded ? 'text-danger' : 'text-accent'}`}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
            </svg>
            <span className={`text-[13px] font-semibold ${quotaExceeded ? 'text-danger' : 'text-accent'}`}>
              {quotaExceeded
                ? 'Monthly quota exceeded'
                : 'Drop files here'}
            </span>
            {!quotaExceeded && (
              <span className="text-[11px] text-text3">
                Images, PDFs, ZIPs, code & more
              </span>
            )}
          </div>
        )}

        {/* Main input row */}
        <div className="px-4 pt-4 pb-1 max-sm:px-3 max-sm:pt-3">
          <textarea
            ref={inputRef}
            id="chat-input"
            rows={1}
            placeholder="Message Retrai…"
            className="w-full resize-none bg-transparent text-[16px] text-text leading-[1.5] max-h-[160px] overflow-y-auto min-h-[30px] placeholder:text-text3"
            value={input}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            disabled={disabled || quotaExceeded || sessionBlocked}
          />
        </div>

        {/* Voice interim text indicator */}
        {voiceState === 'listening' && voiceInterim && (
          <div className="px-3 pb-1.5">
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-[8px] bg-danger/10 border border-danger/20 text-[13px] text-text2">
              <span className="w-2 h-2 rounded-full bg-danger animate-pulse shrink-0" />
              <span className="italic opacity-80">{voiceInterim}</span>
            </div>
          </div>
        )}

        {/* Slash command autocomplete dropdown — positioned as overlay above input */}
        {showSlashDropdown && slashSuggestions.length > 0 && (
          <>
            {/* Backdrop to close on click outside */}
            <div className="fixed inset-0 z-[100]" onClick={onCloseSlashDropdown} />
            <div className="absolute bottom-full left-3 right-3 mb-1.5 bg-bg-2 border border-border2 rounded-[10px] shadow-[0_8px_32px_rgba(0,0,0,0.5)] overflow-hidden z-[101]">
              <div className="max-h-[180px] overflow-y-auto p-1">
                {slashSuggestions.map((skill, idx) => (
                  <div
                    key={skill.id}
                    className={`flex items-center gap-2.5 px-3 py-2 rounded-[7px] cursor-pointer transition-colors ${
                      idx === selectedSlashIdx ? 'bg-accent-bg' : 'hover:bg-bg-3'
                    }`}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onInsertSlashCommand(skill);
                    }}
                    onMouseEnter={() => onSetSlashIdx(idx)}
                  >
                    <span className="text-[13px] font-mono font-semibold text-accent shrink-0">{skill.command}</span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[12px] font-medium truncate">{skill.name}</div>
                      <div className="text-[11px] text-text3 truncate">{skill.description}</div>
                    </div>
                    {skill.category && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-[4px] bg-bg-3 text-text3 font-medium shrink-0">
                        {skill.category}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {/* Bottom bar: attach button + model selector + uncensored mode toggle */}
        <div className="flex flex-wrap items-center gap-2 px-3 pb-3 pt-0.5 max-sm:px-2 max-sm:pb-2 max-sm:gap-1.5">
          {/* Attach button */}
          <AttachmentButton
            count={attachments.length}
            hasUploading={hasUploading}
            onFilesSelected={onFilesSelected}
            disabled={disabled || isStreaming || quotaExceeded || sessionBlocked}
            quotaExceeded={quotaExceeded}
          />

          {/* Model selector — shows uncensored models when uncensored mode is active */}
          <>{modelSelectorGroups ? (
            <ModelSelector
              selectedModel={selectedModel}
              onSelectModel={onSelectModel}
              groups={modelSelectorGroups}
            />
          ) : (
            <div className="relative" ref={modelBtnRef}>
              <button
                className="flex items-center gap-1.5 px-3 py-2 rounded-full text-text2 text-[12px] font-medium bg-bg-3 hover:bg-bg-4 hover:text-text transition-all cursor-pointer"
                onClick={onToggleModelDropdown}
                title="Select model"
              >
                <IconModel />
                <span id="current-model" className="text-[12px]">{modelNames[selectedModel] || selectedModel}</span>
                <IconChevronDown />
              </button>
            </div>
          )}

          {/* Legacy model dropdown (only rendered when modelSelectorGroups is NOT provided) */}
          {!modelSelectorGroups && showModelDropdown && (
            <div className="fixed inset-0 z-[99999]" onClick={onToggleModelDropdown}>
              <div
                className="absolute bg-bg-2 border border-border2 rounded-[12px] p-1 min-w-[240px] shadow-[0_8px_32px_rgba(0,0,0,0.4)]"
                onClick={(e) => e.stopPropagation()}
                style={(() => {
                  const rect = modelBtnRef.current?.getBoundingClientRect();
                  if (!rect) return { top: 0, left: 0 };
                  return {
                    bottom: window.innerHeight - rect.top + 4,
                    left: rect.left,
                  };
                })()}
              >
                {modelsProp.map((model) => (
                <div
                  key={model.id}
                  className={`flex items-center gap-2 px-3 py-2 rounded-[7px] cursor-pointer hover:bg-bg-3 transition-colors ${
                    selectedModel === model.id ? 'bg-accent-bg' : ''
                  }`}
                  onClick={() => onSelectModel(model.id)}
                >
                  <div className="flex-1 min-w-0">
                    <div className="text-[13px] font-medium">{model.label}</div>
                    <div className="text-[10px] text-text3">{model.provider || 'Automatic'}</div>
                  </div>
                  {selectedModel === model.id && (
                    <svg className="text-accent ml-auto shrink-0" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                    </svg>
                  )}
                </div>
              ))}
              </div>
            </div>
          )}</>
          {/* Single uncensored chip (rendered by one function) */}
          {renderUncensoredChip()}

          {/* Voice + send */}
          <div className="ml-auto flex items-center gap-2 shrink-0">
            <button
              className={`w-10 h-10 rounded-full flex items-center justify-center active:scale-[0.94] flex-shrink-0 transition-all ${
                voiceState === 'listening'
                  ? 'bg-danger text-white animate-pulse shadow-[0_0_12px_rgba(239,68,68,0.5)]'
                  : 'text-text2 bg-bg-3 hover:bg-bg-4 hover:text-text'
              }`}
              onClick={onVoiceToggle}
              title={isStreaming ? 'Unavailable while generating' : voiceState === 'listening' ? 'Stop recording' : 'Start voice input'}
              disabled={isStreaming || voiceState === 'unsupported'}
            >
              <IconMic isActive={voiceState === 'listening'} />
            </button>

            {isStreaming ? (
              <button
                className="w-10 h-10 rounded-full bg-danger flex items-center justify-center hover:bg-danger/80 active:scale-[0.94] flex-shrink-0 transition-all group relative"
                onClick={onStop}
                title="Stop generating"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" className="text-white">
                  <rect x="4" y="4" width="16" height="16" rx="2" />
                </svg>
                <span className="absolute -top-8 text-[11px] font-medium text-danger bg-danger/10 px-2 py-1 rounded-[6px] border border-danger/20 opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none shadow-lg">
                  Interrupt
                </span>
              </button>
            ) : (
              <button
                className="w-10 h-10 rounded-full bg-text text-bg flex items-center justify-center hover:opacity-85 active:scale-[0.94] flex-shrink-0 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                onClick={onSend}
                disabled={sendDisabled}
                title={sendLabel}
              >
                {hasUploadingAttachments ? (
                  <svg className="animate-spin" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                    <path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48l2.83-2.83" />
                  </svg>
                ) : (
                  <IconSend />
                )}
              </button>
            )}
          </div>

        {/* Proxy bar removed to avoid duplicate badge */}
        </div>
      </div>

      {/* Footer: disclaimer + token usage + quota countdown */}
      <div className="flex items-center justify-center gap-3 text-[11px] text-text3 mt-0 max-sm:flex-col max-sm:gap-1 max-sm:text-[10px]">
        <span>Retrai can make mistakes. Verify important information.</span>
        {tokenUsage && (
          <>
            <span className="opacity-50">·</span>
            <span className="font-mono text-[10px] bg-bg-3 px-1.5 py-0.5 rounded-[4px]">
              ~{tokenUsage.input.toLocaleString()} in · ~{tokenUsage.output.toLocaleString()} out
            </span>
          </>
        )}

        <span className="opacity-50">·</span>
        <span className="hidden sm:inline">Ctrl+Enter / ⌘Enter to send</span>
      </div>
    </div>
  );
}
