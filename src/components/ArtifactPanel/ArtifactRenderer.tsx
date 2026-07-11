import type { ArtifactType } from '@/types/artifact';
import { HtmlRenderer } from './renderers/HtmlRenderer';
import { MarkdownRenderer } from './renderers/MarkdownRenderer';
import { ReactRenderer } from './renderers/ReactRenderer';
import { SvgRenderer } from './renderers/SvgRenderer';
import { CodeRenderer } from './renderers/CodeRenderer';

interface ArtifactRendererProps {
  type: ArtifactType;
  content: string;
  language?: string;
  /** Reload key for re-rendering previews (HTML/React) */
  reloadKey?: number;
  /** Filename to display in file cards */
  title?: string;
  /** Called when the user clicks Download on a file card */
  onDownloadFile?: () => void;
}

export function ArtifactRenderer({ type, content, language, reloadKey = 0, title, onDownloadFile }: ArtifactRendererProps) {
  switch (type) {
    case 'file': {
      const icon = language === 'pdf' || language === 'docx' ? '📄' :
                   language === 'xlsx' || language === 'csv' ? '📊' :
                   language === 'pptx' ? '📽️' : '📁';
      return (
        <div className="flex flex-col items-center justify-center h-full p-8">
          <span className="text-5xl mb-4">{icon}</span>
          <span className="text-sm font-medium text-text mb-1">{title || 'Untitled'}</span>
          <span className="text-[11px] text-text3 uppercase mb-6">{language || 'file'}</span>
          {onDownloadFile && (
            <button
              onClick={onDownloadFile}
              className="px-5 py-2 rounded-lg bg-accent text-white text-sm font-medium hover:bg-accent/90 transition-colors active:scale-[0.97]"
            >
              Download
            </button>
          )}
        </div>
      );
    }

    case 'image':
      return <img src={content.startsWith('data:') ? content : 'data:image/png;base64,' + content} alt="Generated image" className="w-full h-full object-contain" />;

    case 'html':
      return <HtmlRenderer content={content} reloadKey={reloadKey} />;

    case 'react':
      return <ReactRenderer content={content} reloadKey={reloadKey} />;

    case 'markdown':
      return <MarkdownRenderer content={content} />;

    case 'svg':
      return <SvgRenderer content={content} />;

    case 'json':
    case 'csv':
    case 'code':
    default:
      return <CodeRenderer content={content} language={language} />;
  }
}
