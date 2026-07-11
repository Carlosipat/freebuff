import { useState, useMemo } from 'react';

interface SvgRendererProps {
  content: string;
}

export function SvgRenderer({ content }: SvgRendererProps) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });

  const zoomIn = () => setZoom(z => Math.min(z + 0.25, 5));
  const zoomOut = () => setZoom(z => Math.max(z - 0.25, 0.1));
  const resetZoom = () => { setZoom(1); setPan({ x: 0, y: 0 }); };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button === 0) {
      setIsPanning(true);
      setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isPanning) {
      setPan({ x: e.clientX - panStart.x, y: e.clientY - panStart.y });
    }
  };

  const handleMouseUp = () => {
    setIsPanning(false);
  };

  // Check if the content is a valid SVG
  const isValidSvg = useMemo(() => {
    return /^<svg[\s>]/i.test(content.trim()) && /<\/svg>/i.test(content.trim());
  }, [content]);

  return (
    <div className="relative w-full h-full flex flex-col bg-[#0d0d0d]">
      {/* Zoom controls */}
      <div className="flex items-center justify-between px-3 py-1.5 bg-bg-3 border-b border-border flex-shrink-0">
        <div className="flex items-center gap-1">
          <button
            onClick={zoomOut}
            className="w-7 h-7 rounded-md flex items-center justify-center text-text3 hover:text-text hover:bg-bg-4 transition-colors text-[13px] font-medium"
            title="Zoom out"
          >
            −
          </button>
          <span className="text-[11px] text-text3 font-mono min-w-[48px] text-center tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            onClick={zoomIn}
            className="w-7 h-7 rounded-md flex items-center justify-center text-text3 hover:text-text hover:bg-bg-4 transition-colors text-[13px] font-medium"
            title="Zoom in"
          >
            +
          </button>
          <button
            onClick={resetZoom}
            className="px-2 py-0.5 rounded-md text-[10px] text-text3 hover:text-text hover:bg-bg-4 transition-colors ml-1"
            title="Reset zoom"
          >
            Reset
          </button>
        </div>
        <span className="text-[10px] text-text3/60">Drag to pan · Scroll to zoom</span>
      </div>

      {/* SVG container with checkerboard background */}
      <div
        className="flex-1 overflow-hidden flex items-center justify-center cursor-grab active:cursor-grabbing"
        style={{
          backgroundImage: `
            linear-gradient(45deg, rgba(255,255,255,0.04) 25%, transparent 25%),
            linear-gradient(-45deg, rgba(255,255,255,0.04) 25%, transparent 25%),
            linear-gradient(45deg, transparent 75%, rgba(255,255,255,0.04) 75%),
            linear-gradient(-45deg, transparent 75%, rgba(255,255,255,0.04) 75%)
          `,
          backgroundSize: '20px 20px',
          backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
        }}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onWheel={(e) => {
          e.preventDefault();
          const delta = e.deltaY > 0 ? -0.1 : 0.1;
          setZoom(z => Math.max(0.1, Math.min(z + delta, 5)));
        }}
      >
        {isValidSvg ? (
          <div
            style={{
              transform: `scale(${zoom}) translate(${pan.x / zoom}px, ${pan.y / zoom}px)`,
              transition: isPanning ? 'none' : 'transform 0.15s ease',
            }}
            dangerouslySetInnerHTML={{ __html: content }}
          />
        ) : (
          <div className="text-center p-8">
            <div className="text-[13px] text-text3 mb-2">Invalid SVG content</div>
            <div className="text-[11px] text-text3/60">The content does not contain a valid &lt;svg&gt; element.</div>
          </div>
        )}
      </div>
    </div>
  );
}
