/**
 * VisualizationDashboard.tsx — Data Visualization Dashboard
 *
 * Interactive dashboard for rendering charts from puter.fs / puter.kv data.
 * Features:
 *   - Chart type selector (bar, line, pie, doughnut, radar, polarArea, scatter)
 *   - Data source input (direct JSON, kv://key, or fs://path)
 *   - Live chart preview with Chart.js
 *   - "Open in Puter Window" to float the chart as an OS window
 *   - Dark theme to match the app UI
 */

import { useState, useRef, useCallback, useEffect } from 'react';
import { renderChart, loadChartJs, fetchChartData, destroyChart, type ChartConfig, type ChartType, type DatasetConfig } from '@/services/visualizationService';
import { createWindow, isUIWindowingAvailable } from '@/services/uiService';

// ─── Styles ───

const CHART_TYPES: Array<{ id: ChartType; label: string; icon: string }> = [
  { id: 'bar', label: 'Bar', icon: '📊' },
  { id: 'line', label: 'Line', icon: '📈' },
  { id: 'pie', label: 'Pie', icon: '🥧' },
  { id: 'doughnut', label: 'Doughnut', icon: '🍩' },
  { id: 'radar', label: 'Radar', icon: '📡' },
  { id: 'polarArea', label: 'Polar', icon: '🎯' },
  { id: 'scatter', label: 'Scatter', icon: '✨' },
];

const DEFAULT_CHART_DATA = `{
  "labels": ["Jan", "Feb", "Mar", "Apr", "May", "Jun"],
  "datasets": [
    { "label": "Revenue", "data": [1200, 1900, 1500, 2100, 1800, 2400] },
    { "label": "Costs", "data": [800, 950, 900, 1100, 1050, 1200] }
  ]
}`;

// ─── Component ───

export function VisualizationDashboard() {
  const [chartType, setChartType] = useState<ChartType>('bar');
  const [chartTitle, setChartTitle] = useState('');
  const [chartLabels, setChartLabels] = useState('');
  const [chartDatasets, setChartDatasets] = useState('');
  const [dataSource, setDataSource] = useState('');
  const [dataSourceType, setDataSourceType] = useState<'manual' | 'kv' | 'fs'>('manual');
  const [status, setStatus] = useState<'idle' | 'loading' | 'rendered' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [chartInfo, setChartInfo] = useState<string | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const chartInstanceRef = useRef<any>(null);

  // Initialize Chart.js on mount
  useEffect(() => {
    loadChartJs().catch(() => {
      setError('Failed to load Chart.js from CDN. Check your internet connection.');
    });
  }, []);

  // Cleanup chart on unmount
  useEffect(() => {
    return () => {
      if (chartInstanceRef.current) {
        destroyChart(chartInstanceRef.current);
      }
    };
  }, []);

  const handleRenderChart = useCallback(async () => {
    setStatus('loading');
    setError(null);
    setDataUrl(null);
    setChartInfo(null);

    if (chartInstanceRef.current) {
      destroyChart(chartInstanceRef.current);
      chartInstanceRef.current = null;
    }

    try {
      let labels: string[] = [];
      let datasets: DatasetConfig[] = [];

      if (dataSourceType === 'manual') {
        // Parse from text inputs
        const labelsStr = chartLabels.trim();
        const datasetsStr = chartDatasets.trim();

        if (!labelsStr || !datasetsStr) {
          setStatus('error');
          setError('Please provide both labels (JSON array) and datasets (JSON array).');
          return;
        }

        try {
          labels = JSON.parse(labelsStr);
          if (!Array.isArray(labels)) throw new Error('labels must be an array');
        } catch (e: any) {
          setStatus('error');
          setError(`Invalid labels JSON: ${e?.message}`);
          return;
        }

        try {
          const parsed = JSON.parse(datasetsStr);
          if (!Array.isArray(parsed)) throw new Error('datasets must be an array');
          datasets = parsed.map((d: any) => ({
            label: d.label || 'Dataset',
            data: Array.isArray(d.data) ? d.data.map(Number) : [],
          }));
        } catch (e: any) {
          setStatus('error');
          setError(`Invalid datasets JSON: ${e?.message}`);
          return;
        }
      } else {
        // Fetch from Puter KV or FS
        const source = dataSourceType === 'kv' ? 'kv' : 'fs';
        if (!dataSource.trim()) {
          setStatus('error');
          setError(`Enter a ${dataSourceType === 'kv' ? 'KV key' : 'FS path'}.`);
          return;
        }
        const data = await fetchChartData({ source, path: dataSource.trim() });
        if (!data) {
          setStatus('error');
          setError(`Could not fetch data from ${source}:${dataSource}. Check that the key/path exists and contains valid chart data.`);
          return;
        }
        labels = data.labels;
        datasets = data.datasets;
      }

      if (labels.length === 0) {
        setStatus('error');
        setError('Labels array is empty.');
        return;
      }
      if (datasets.length === 0 || datasets.some((d) => d.data.length === 0)) {
        setStatus('error');
        setError('Datasets are empty. Provide at least one dataset with data values.');
        return;
      }

      // Render the chart
      const container = canvasRef.current;
      if (!container) return;

      // Clear previous content
      container.innerHTML = '';

      const result = await renderChart(
        {
          type: chartType,
          title: chartTitle || undefined,
          labels,
          datasets,
          responsive: true,
          maintainAspectRatio: false,
          showLegend: true,
        },
        container,
      );

      chartInstanceRef.current = result.chart;
      setDataUrl(result.dataUrl);

      // Build info summary
      const totalValues = datasets.reduce((sum, ds) => sum + ds.data.reduce((a, b) => a + b, 0), 0);
      const avg = labels.length > 0 ? (totalValues / labels.length).toFixed(1) : '0';

      setChartInfo([
        `Chart: ${chartType} · ${labels.length} categories · ${datasets.length} dataset(s)`,
        `Total: ${totalValues} · Avg: ${avg}`,
      ].join('\n'));
      setStatus('rendered');
    } catch (err: any) {
      setStatus('error');
      setError(err?.message || 'Failed to render chart');
    }
  }, [chartType, chartTitle, chartLabels, chartDatasets, dataSource, dataSourceType]);

  const handleOpenInWindow = useCallback(async () => {
    if (!dataUrl) return;

    try {
      const html = `<div style="padding:24px;text-align:center;display:flex;flex-direction:column;align-items:center;justify-content:center;height:calc(100vh - 48px);">
        ${chartTitle ? `<h2 style="margin-bottom:16px;color:#e2e8f0;font-size:20px;">${chartTitle}</h2>` : ''}
        <img src="${dataUrl}" style="max-width:95%;max-height:85vh;border-radius:8px;object-fit:contain;" />
      </div>`;

      await createWindow({
        title: chartTitle || 'Chart',
        html,
        width: 900,
        height: 600,
        icon: getChartIcon(chartType),
      });
    } catch (err: any) {
      setError(`Failed to open window: ${err?.message}`);
    }
  }, [dataUrl, chartTitle, chartType]);

  const handleLoadSample = useCallback(() => {
    setChartLabels('["Jan", "Feb", "Mar", "Apr", "May", "Jun"]');
    setChartDatasets('[{"label": "Revenue", "data": [1200, 1900, 1500, 2100, 1800, 2400]}, {"label": "Costs", "data": [800, 950, 900, 1100, 1050, 1200]}]');
    setChartTitle('Monthly Performance');
    setChartType('bar');
    setDataSourceType('manual');
    setStatus('idle');
    setError(null);
    setDataUrl(null);
    setChartInfo(null);
  }, []);

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-bg-2">
        <div>
          <h2 className="text-[16px] font-bold text-text">Data Visualization Dashboard</h2>
          <p className="text-[12px] text-text3">Render charts from JSON data arrays or Puter KV/FS sources using Chart.js</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleLoadSample}
            className="px-3 py-1.5 rounded-[8px] text-[11px] font-medium border border-border bg-bg-3 text-text2 hover:bg-bg-4 transition-colors"
          >
            Load Sample
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-6">
        <div className="grid grid-cols-1 xl:grid-cols-[1fr_1.2fr] gap-6 max-w-[1400px] mx-auto">
          {/* ── Controls Panel ── */}
          <div className="space-y-4">
            {/* Chart Type Selector */}
            <div className="rounded-[12px] border border-border bg-bg-3 p-4">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-text3 mb-3 block">Chart Type</label>
              <div className="grid grid-cols-4 gap-1.5">
                {CHART_TYPES.map((ct) => (
                  <button
                    key={ct.id}
                    onClick={() => setChartType(ct.id)}
                    className={`flex flex-col items-center gap-1 px-2 py-2 rounded-[8px] text-[11px] font-medium transition-all ${
                      chartType === ct.id
                        ? 'bg-accent text-white shadow-sm'
                        : 'bg-bg-4 text-text3 hover:bg-bg-4/70 hover:text-text2'
                    }`}
                  >
                    <span className="text-[16px]">{ct.icon}</span>
                    <span>{ct.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Chart Title */}
            <div className="rounded-[12px] border border-border bg-bg-3 p-4">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-text3 mb-2 block">Chart Title (optional)</label>
              <input
                value={chartTitle}
                onChange={(e) => setChartTitle(e.target.value)}
                placeholder="e.g., Monthly Performance"
                className="w-full bg-bg-4 border border-border/50 rounded-[8px] px-3 py-2 text-[12px] text-text outline-none placeholder:text-text3/50 focus:border-accent/50 transition-colors"
              />
            </div>

            {/* Data Source Selector */}
            <div className="rounded-[12px] border border-border bg-bg-3 p-4">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-text3 mb-3 block">Data Source</label>
              <div className="flex items-center gap-2 mb-3">
                {([
                  { id: 'manual' as const, label: 'Manual JSON' },
                  { id: 'kv' as const, label: 'Puter KV' },
                  { id: 'fs' as const, label: 'Puter FS' },
                ]).map((src) => (
                  <button
                    key={src.id}
                    onClick={() => setDataSourceType(src.id)}
                    className={`px-3 py-1.5 rounded-[6px] text-[11px] font-medium transition-all ${
                      dataSourceType === src.id
                        ? 'bg-accent text-white'
                        : 'bg-bg-4 text-text3 hover:bg-bg-4/70 hover:text-text2'
                    }`}
                  >
                    {src.label}
                  </button>
                ))}
              </div>

              {dataSourceType === 'manual' ? (
                <div className="space-y-2.5">
                  <div>
                    <label className="text-[10px] text-text3 mb-1 block">Labels (JSON array)</label>
                    <textarea
                      value={chartLabels}
                      onChange={(e) => setChartLabels(e.target.value)}
                      placeholder='["Jan", "Feb", "Mar", ...]'
                      rows={2}
                      className="w-full bg-bg-4 border border-border/50 rounded-[8px] px-3 py-2 text-[12px] font-mono text-text outline-none placeholder:text-text3/50 focus:border-accent/50 transition-colors resize-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-text3 mb-1 block">Datasets (JSON array)</label>
                    <textarea
                      value={chartDatasets}
                      onChange={(e) => setChartDatasets(e.target.value)}
                      placeholder='[{"label": "Series", "data": [10, 20, 30]}]'
                      rows={4}
                      className="w-full bg-bg-4 border border-border/50 rounded-[8px] px-3 py-2 text-[12px] font-mono text-text outline-none placeholder:text-text3/50 focus:border-accent/50 transition-colors resize-none"
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label className="text-[10px] text-text3 mb-1 block">
                    {dataSourceType === 'kv' ? 'KV Key' : 'FS Path'}
                  </label>
                  <input
                    value={dataSource}
                    onChange={(e) => setDataSource(e.target.value)}
                    placeholder={dataSourceType === 'kv' ? 'my_chart_data' : '/users/uid/chart_data.json'}
                    className="w-full bg-bg-4 border border-border/50 rounded-[8px] px-3 py-2 text-[12px] font-mono text-text outline-none placeholder:text-text3/50 focus:border-accent/50 transition-colors"
                  />
                  <p className="text-[10px] text-text3/60 mt-1">
                    Data must be JSON format: {'{'} labels: [...], datasets: [...] {'}'} or array of {'{'} label, value {'}'}
                  </p>
                </div>
              )}
            </div>

            {/* Render Button */}
            <button
              onClick={handleRenderChart}
              disabled={status === 'loading'}
              className="w-full py-2.5 rounded-[10px] text-[13px] font-semibold bg-accent text-white hover:bg-accent2 disabled:opacity-50 disabled:cursor-not-allowed transition-all active:scale-[0.98] flex items-center justify-center gap-2"
            >
              {status === 'loading' ? (
                <>
                  <svg className="animate-spin" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                    <path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48l2.83-2.83" />
                  </svg>
                  Rendering...
                </>
              ) : (
                <>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="m3 13.125 3.75 3.75M21 7.125l-3.75 3.75m-10.5 0L3 13.125l3.75 3.75m4.5-10.5-3.75 3.75 3.75 3.75" />
                  </svg>
                  Render Chart
                </>
              )}
            </button>
          </div>

          {/* ── Preview Panel ── */}
          <div className="space-y-4">
            <div
              ref={canvasRef}
              className="rounded-[12px] border border-border bg-bg-3 flex items-center justify-center min-h-[300px] relative overflow-hidden"
              style={{ minHeight: '350px' }}
            >
              {status === 'idle' && (
                <div className="flex flex-col items-center gap-2 text-text3/60">
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125 3.375 13m0 0L7.5 17.25m0 0L3 13.125m4.5 4.125 2.626-2.624M13.5 9l2.626-2.624m0 0L9 9l3.75-3.75m3.376 0L21 8.625m-3.374-3.375L15 6.75M3 13.125 6.75 10.5" />
                  </svg>
                  <span className="text-[12px]">Configure your chart and click "Render Chart"</span>
                  <button onClick={handleLoadSample} className="text-[11px] text-accent hover:text-accent2 underline">
                    Or load sample data to get started
                  </button>
                </div>
              )}
              {status === 'loading' && (
                <div className="flex flex-col items-center gap-2 text-text3/60">
                  <svg className="animate-spin" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}>
                    <path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48l2.83-2.83" />
                  </svg>
                  <span className="text-[12px]">Rendering chart...</span>
                </div>
              )}
              {status === 'error' && (
                <div className="flex flex-col items-center gap-2 px-6 text-center">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z" />
                  </svg>
                  <span className="text-[12px] text-danger">{error || 'Failed to render'}</span>
                  <button onClick={() => setStatus('idle')} className="text-[11px] text-accent hover:underline">
                    Clear and try again
                  </button>
                </div>
              )}
            </div>

            {/* Chart Info & Actions */}
            {status === 'rendered' && chartInfo && (
              <div className="rounded-[12px] border border-border bg-bg-3 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-[12px] text-text2 font-medium">Chart Rendered</div>
                    <pre className="text-[10px] text-text3/70 font-mono mt-0.5">{chartInfo}</pre>
                  </div>
                  <div className="flex items-center gap-2">
                    {isUIWindowingAvailable() && (
                      <button
                        onClick={handleOpenInWindow}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-[11px] font-medium border border-border bg-bg-4 text-text2 hover:bg-bg-4/70 hover:text-text transition-colors"
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M3 8.25V18a2.25 2.25 0 0 0 2.25 2.25h13.5A2.25 2.25 0 0 0 21 18V8.25m-18 0V6a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 6v2.25m-18 0h18" />
                        </svg>
                        Open in Window
                      </button>
                    )}
                    {dataUrl && (
                      <a
                        href={dataUrl}
                        download={`chart-${chartType}.png`}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-[11px] font-medium bg-accent text-white hover:bg-accent2 transition-colors"
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
                        </svg>
                        Download PNG
                      </a>
                    )}
                  </div>
                </div>

                {/* Copy Data URL */}
                {dataUrl && (
                  <div className="flex items-center gap-2">
                    <input
                      readOnly
                      value={dataUrl.slice(0, 80) + '...'}
                      className="flex-1 bg-bg-4 border border-border/50 rounded-[6px] px-2.5 py-1.5 text-[10px] font-mono text-text3 outline-none"
                    />
                    <button
                      onClick={() => navigator.clipboard.writeText(dataUrl)}
                      className="px-2.5 py-1.5 rounded-[6px] text-[10px] font-medium bg-bg-4 text-text3 hover:text-text border border-border/50 transition-colors"
                    >
                      Copy URL
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Quick Reference */}
            <div className="rounded-[12px] border border-border bg-bg-3 p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-text3 mb-2">Quick Reference</div>
              <div className="text-[10px] text-text3/70 space-y-1 leading-relaxed">
                <p><span className="text-text2 font-medium">Charts:</span> Bar, Line, Pie, Doughnut, Radar, Polar Area, Scatter</p>
                <p><span className="text-text2 font-medium">Enter data</span> as JSON arrays or pull from Puter KV/FS</p>
                <p><span className="text-text2 font-medium">KV format:</span> <code className="text-accent font-mono">kv:my_key</code></p>
                <p><span className="text-text2 font-medium">FS format:</span> <code className="text-accent font-mono">fs:/path/to/data.json</code></p>
                <p><span className="text-text2 font-medium">AI tools:</span> Ask the AI to "create a chart" or "open a window"</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Helper ───

function getChartIcon(type: ChartType): string {
  const icons: Record<ChartType, string> = {
    bar: '📊',
    line: '📈',
    pie: '🥧',
    doughnut: '🍩',
    radar: '📡',
    polarArea: '🎯',
    scatter: '✨',
  };
  return icons[type] || '📊';
}
