/**
 * tools/index.ts — Tool System Barrel Exports
 *
 * Central exports for the tool registry foundation.
 */

// Base class & types
export { RetraiTool } from './Tool';
export type { ToolSchema, ToolResult, ToolContext } from './Tool';

// Registry
export { ToolRegistry, toolRegistry } from './registry';

// Built-in tools
export { MemoryReadTool, MemorySaveTool } from './builtin/memoryTools';

// UI / Visualization tools
export { CreateWindowTool, CreateChartTool } from './builtin/uiTools';

// Read URL tool
export { ReadUrlTool } from './builtin/readUrl';

// Web research tool
export { ResearcherWebTool } from './builtin/researcherWeb';

// Latest news tool
export { LatestNewsTool } from './builtin/latestNews';


// Puter image generation tool
export { ImageGenerationTool } from './builtin/imageGenTool';

// Additional file tools
export { FileEditTool } from './builtin/fileEdit';
export { FileGlobTool, CodeSearchTool } from './builtin/fileSearch';
export { FilePickerTool } from './builtin/filePicker';

// Document extraction tools
export { DocxReaderTool } from './builtin/docxReaderTool';
export { PdfReaderTool } from './builtin/pdfReaderTool';
export { ZipExtractorTool } from './builtin/zipExtractorTool';

// Code execution tools
export { CodeExecutionTool } from './builtin/codeExecution';
export { ToolInstallerTool } from './builtin/toolInstallerTool';

// Puter file tools
export { FileReadTool } from './builtin/fileReadTool';
export { FileWriteTool } from './builtin/fileWriteTool';
export { FileListTool } from './builtin/fileListTool';
export { FileMkdirTool } from './builtin/fileMkdirTool';
export { FileRenameTool } from './builtin/fileRenameTool';
export { FileCopyTool } from './builtin/fileCopyTool';
export { FileStatTool } from './builtin/fileStatTool';
export { FileMoveTool } from './builtin/fileMoveTool';
export { FileDeleteTool } from './builtin/fileDeleteTool';
export { FileGetReadUrlTool } from './builtin/fileGetReadUrlTool';
export { FileUploadTool } from './builtin/fileUploadTool';
export { FileZipTool } from './builtin/fileZip';
export { FileUnzipTool } from './builtin/fileUnzipTool';
export { DownloadZipTool } from './builtin/downloadZip';
export { GenerateCsvTool } from './builtin/generateCsv';
export { GenerateXlsxTool } from './builtin/generateXlsx';
export { GeneratePdfTool } from './builtin/generatePdf';
export { GenerateDocxTool } from './builtin/generateDocx';
export { GeneratePptxTool } from './builtin/generatePptx';

// Puter OCR tool
export { OcrTool } from './builtin/ocrTool';

// Speech-to-Text tool
export { SpeechToTextTool } from './builtin/speechToTextTool';

// CORS-free HTTP Fetch tool
export { NetFetchTool } from './builtin/netFetchTool';

// Puter network tools
export { WhoisLookupTool } from './builtin/whoisTool';
export { DnsLookupTool } from './builtin/dnsTool';
export { WorkerExecTool } from './builtin/workerExecTool';

// Puter Worker Management tools
export { WorkersCreateTool, WorkersListTool, WorkersGetTool, WorkersDeleteTool } from './builtin/workerMgmtTools';

// Puter Peer Connection tools
export { PeerServeTool, PeerConnectTool, PeerEnsureTurnRelaysTool } from './builtin/peerTools';

// Puter KV Store tool
export { KvTool } from './builtin/kvTool';

// Puter Text-to-Speech tool
export { TextToSpeechTool } from './builtin/textToSpeechTool';

// Puter Permissions tool
export { PermsRequestTool } from './builtin/permsTools';

// Puter Utility tools
export { PuterPrintTool, RandNameTool, GetAppIdTool, EnvGetTool } from './builtin/utilsTools';

// Puter app info tools
export { AppInfoTool } from './builtin/appInfoTools';

// Puter AI tools — additional
export { ListModelsTool, GenerateVideoTool, VoiceModifyTool } from './builtin/aiTools';

// Puter Auth tools
export { AuthSignInTool, AuthSignOutTool, AuthUserInfoTool } from './builtin/authTools';

// Puter Apps CRUD tools
export { AppsCreateTool, AppsListTool, AppsDeleteTool, AppsUpdateTool } from './builtin/appsCrudTools';

// Puter UI tools — window management
export { UiSetWindowTitleTool, UiSetWindowSizeTool, UiSetWindowPositionTool } from './builtin/uiWindowTools';

// Puter UI tools — picker dialogs
export { UiOpenFilePickerTool, UiSaveFilePickerTool, UiDirectoryPickerTool, UiColorPickerTool, UiFontPickerTool } from './builtin/uiPickerTools';

// Puter UI tools — desktop system integration
export { UiSetMenubarTool, UiShowSpinnerTool, UiHideSpinnerTool, UiSocialShareTool, UiGetLanguageTool, UiExitTool, UiAuthenticateTool } from './builtin/uiDesktopTools';

// Puter UI tools — event handlers
export { UiOnWindowCloseTool, UiOnItemsOpenedTool, UiLaunchedWithItemsTool } from './builtin/uiEventTools';

/**
 * Convenience function: register all built-in tools at once.
 * Call during app boot.
 * Only registers Puter-powered tools.
 */
export async function registerBuiltinTools(): Promise<void> {
  const { toolRegistry } = await import('./registry');
  const { MemoryReadTool, MemorySaveTool } = await import('./builtin/memoryTools');
  const { ImageGenerationTool } = await import('./builtin/imageGenTool');
  const { FileEditTool } = await import('./builtin/fileEdit');
  const { FileGlobTool, CodeSearchTool } = await import('./builtin/fileSearch');
  const { FilePickerTool } = await import('./builtin/filePicker');
  const { DocxReaderTool } = await import('./builtin/docxReaderTool');
  const { PdfReaderTool } = await import('./builtin/pdfReaderTool');
  const { ZipExtractorTool } = await import('./builtin/zipExtractorTool');
  const { CodeExecutionTool } = await import('./builtin/codeExecution');
  const { ToolInstallerTool } = await import('./builtin/toolInstallerTool');
  const { HostingTool } = await import('./builtin/hostingTool');
  const { UiAlertTool, UiNotifyTool, UiPromptTool } = await import('./builtin/uiNotificationTools');
  const { UiLaunchAppTool, UiPostMessageTool, UiCloseAppTool, UiGetParentAppTool, UiReadMessagesTool, UiListAppsTool } = await import('./builtin/appConnectionTools');
  const { UiSetWindowTitleTool, UiSetWindowSizeTool, UiSetWindowPositionTool } = await import('./builtin/uiWindowTools');
  const { UiOpenFilePickerTool, UiSaveFilePickerTool, UiDirectoryPickerTool, UiColorPickerTool, UiFontPickerTool } = await import('./builtin/uiPickerTools');
  const { UiSetMenubarTool, UiShowSpinnerTool, UiHideSpinnerTool, UiSocialShareTool, UiGetLanguageTool, UiExitTool, UiAuthenticateTool } = await import('./builtin/uiDesktopTools');
  const { UiOnWindowCloseTool, UiOnItemsOpenedTool, UiLaunchedWithItemsTool } = await import('./builtin/uiEventTools');
  const { PermsRequestTool } = await import('./builtin/permsTools');
  const { PuterPrintTool, RandNameTool, GetAppIdTool, EnvGetTool } = await import('./builtin/utilsTools');
  const { AppInfoTool } = await import('./builtin/appInfoTools');
  const { ListModelsTool, GenerateVideoTool, VoiceModifyTool } = await import('./builtin/aiTools');
  const { AuthSignInTool, AuthSignOutTool, AuthUserInfoTool } = await import('./builtin/authTools');
  const { AppsCreateTool, AppsListTool, AppsDeleteTool, AppsUpdateTool } = await import('./builtin/appsCrudTools');
  const { OcrTool } = await import('./builtin/ocrTool');
  const { SpeechToTextTool } = await import('./builtin/speechToTextTool');
  const { NetFetchTool } = await import('./builtin/netFetchTool');
  const { WhoisLookupTool } = await import('./builtin/whoisTool');
  const { DnsLookupTool } = await import('./builtin/dnsTool');
  const { KvTool } = await import('./builtin/kvTool');
  const { TextToSpeechTool } = await import('./builtin/textToSpeechTool');
  const { WorkerExecTool } = await import('./builtin/workerExecTool');
  const { WorkersCreateTool, WorkersListTool, WorkersGetTool, WorkersDeleteTool } = await import('./builtin/workerMgmtTools');
  const { PeerServeTool, PeerConnectTool, PeerEnsureTurnRelaysTool } = await import('./builtin/peerTools');
  const { ReadUrlTool } = await import('./builtin/readUrl');
  const { CreateWindowTool, CreateChartTool } = await import('./builtin/uiTools');
  const { ResearcherWebTool } = await import('./builtin/researcherWeb');
  const { LatestNewsTool } = await import('./builtin/latestNews');
  const { FileReadTool } = await import('./builtin/fileReadTool');
  const { FileWriteTool } = await import('./builtin/fileWriteTool');
  const { FileListTool } = await import('./builtin/fileListTool');
  const { FileMkdirTool } = await import('./builtin/fileMkdirTool');
  const { FileRenameTool } = await import('./builtin/fileRenameTool');
  const { FileCopyTool } = await import('./builtin/fileCopyTool');
  const { FileStatTool } = await import('./builtin/fileStatTool');
  const { FileMoveTool } = await import('./builtin/fileMoveTool');
  const { FileDeleteTool } = await import('./builtin/fileDeleteTool');
  const { FileGetReadUrlTool } = await import('./builtin/fileGetReadUrlTool');
  const { FileUploadTool } = await import('./builtin/fileUploadTool');
  const { FileZipTool } = await import('./builtin/fileZip');
  const { FileUnzipTool } = await import('./builtin/fileUnzipTool');
  const { DownloadZipTool } = await import('./builtin/downloadZip');
  const { GenerateCsvTool } = await import('./builtin/generateCsv');
  const { GenerateXlsxTool } = await import('./builtin/generateXlsx');
  const { GeneratePdfTool } = await import('./builtin/generatePdf');
  const { GenerateDocxTool } = await import('./builtin/generateDocx');
  const { GeneratePptxTool } = await import('./builtin/generatePptx');
  const { BashTool } = await import('./builtin/bashTool');

  toolRegistry.register(new MemoryReadTool());
  toolRegistry.register(new MemorySaveTool());
  toolRegistry.register(new ImageGenerationTool());
  toolRegistry.register(new OcrTool());
  toolRegistry.register(new SpeechToTextTool());
  toolRegistry.register(new NetFetchTool());
  toolRegistry.register(new WhoisLookupTool());
  toolRegistry.register(new DnsLookupTool());
  toolRegistry.register(new FileEditTool());
  toolRegistry.register(new FileGlobTool());
  toolRegistry.register(new CodeSearchTool());
  toolRegistry.register(new FilePickerTool());
  toolRegistry.register(new DocxReaderTool());
  toolRegistry.register(new PdfReaderTool());
  toolRegistry.register(new ZipExtractorTool());
  toolRegistry.register(new CodeExecutionTool());
  toolRegistry.register(new ToolInstallerTool());
  toolRegistry.register(new HostingTool());
  toolRegistry.register(new UiAlertTool());
  toolRegistry.register(new UiNotifyTool());
  toolRegistry.register(new UiPromptTool());
  toolRegistry.register(new UiLaunchAppTool());
  toolRegistry.register(new UiPostMessageTool());
  toolRegistry.register(new UiCloseAppTool());
  toolRegistry.register(new UiGetParentAppTool());
  toolRegistry.register(new UiReadMessagesTool());
  toolRegistry.register(new UiListAppsTool());
  toolRegistry.register(new UiSetWindowTitleTool());
  toolRegistry.register(new UiSetWindowSizeTool());
  toolRegistry.register(new UiSetWindowPositionTool());
  toolRegistry.register(new UiOpenFilePickerTool());
  toolRegistry.register(new UiSaveFilePickerTool());
  toolRegistry.register(new UiDirectoryPickerTool());
  toolRegistry.register(new UiColorPickerTool());
  toolRegistry.register(new UiFontPickerTool());
  toolRegistry.register(new UiSetMenubarTool());
  toolRegistry.register(new UiShowSpinnerTool());
  toolRegistry.register(new UiHideSpinnerTool());
  toolRegistry.register(new UiSocialShareTool());
  toolRegistry.register(new UiGetLanguageTool());
  toolRegistry.register(new UiExitTool());
  toolRegistry.register(new UiAuthenticateTool());
  toolRegistry.register(new UiOnWindowCloseTool());
  toolRegistry.register(new UiOnItemsOpenedTool());
  toolRegistry.register(new UiLaunchedWithItemsTool());
  toolRegistry.register(new PermsRequestTool());
  toolRegistry.register(new PuterPrintTool());
  toolRegistry.register(new RandNameTool());
  toolRegistry.register(new GetAppIdTool());
  toolRegistry.register(new EnvGetTool());
  toolRegistry.register(new AppInfoTool());
  toolRegistry.register(new ListModelsTool());
  toolRegistry.register(new GenerateVideoTool());
  toolRegistry.register(new VoiceModifyTool());
  toolRegistry.register(new AuthSignInTool());
  toolRegistry.register(new AuthSignOutTool());
  toolRegistry.register(new AuthUserInfoTool());
  toolRegistry.register(new AppsCreateTool());
  toolRegistry.register(new AppsListTool());
  toolRegistry.register(new AppsDeleteTool());
  toolRegistry.register(new AppsUpdateTool());
  toolRegistry.register(new WorkersCreateTool());
  toolRegistry.register(new WorkersListTool());
  toolRegistry.register(new WorkersGetTool());
  toolRegistry.register(new WorkersDeleteTool());
  toolRegistry.register(new PeerServeTool());
  toolRegistry.register(new PeerConnectTool());
  toolRegistry.register(new PeerEnsureTurnRelaysTool());
  toolRegistry.register(new KvTool());
  toolRegistry.register(new TextToSpeechTool());
  toolRegistry.register(new WorkerExecTool());
  toolRegistry.register(new ReadUrlTool());
  toolRegistry.register(new CreateWindowTool());
  toolRegistry.register(new CreateChartTool());
  toolRegistry.register(new ResearcherWebTool());
  toolRegistry.register(new LatestNewsTool());
  toolRegistry.register(new FileReadTool());
  toolRegistry.register(new FileWriteTool());
  toolRegistry.register(new FileListTool());
  toolRegistry.register(new FileMkdirTool());
  toolRegistry.register(new FileRenameTool());
  toolRegistry.register(new FileCopyTool());
  toolRegistry.register(new FileStatTool());
  toolRegistry.register(new FileMoveTool());
  toolRegistry.register(new FileDeleteTool());
  toolRegistry.register(new FileGetReadUrlTool());
  toolRegistry.register(new FileUploadTool());
  toolRegistry.register(new FileZipTool());
  toolRegistry.register(new FileUnzipTool());
  toolRegistry.register(new DownloadZipTool());
  toolRegistry.register(new GenerateCsvTool());
  toolRegistry.register(new GenerateXlsxTool());
  toolRegistry.register(new GeneratePdfTool());
  toolRegistry.register(new GenerateDocxTool());
  toolRegistry.register(new GeneratePptxTool());
  toolRegistry.register(new BashTool());

  console.debug(`[ToolRegistry] Registered ${toolRegistry.count} built-in Puter tool(s)`);
}
