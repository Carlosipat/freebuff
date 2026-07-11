/**
 * visualizationService.ts — Data Visualization & Charting
 *
 * Provides chart rendering using dynamically-loaded Chart.js (loaded from CDN).
 * Data is pulled from puter.fs or puter.kv and rendered as interactive charts.
 *
 * Features:
 *   - Dynamic Chart.js loading (no npm dependency)
 *   - Bar, line, pie, doughnut, radar, polarArea, scatter chart types
 *   - Data from puter.fs.read or puter.kv.get
 *   - Captures chart as data URL for Puter FS storage / window display
 */

import { getPuter, isPuterReady } from './puter';

// ─── Types ───

export type ChartType = 'bar' | 'line' | 'pie' | 'doughnut' | 'radar' | 'polarArea' | 'scatter';

export interface DatasetConfig {
  /** Label for this dataset (appears in legend) */
  label: string;
  /** Numeric data values */
  data: number[];
  /** CSS color string (single color or array per data point) */
  backgroundColor?: string | string[];
  /** Border color */
  borderColor?: string | string[];
  /** Border width */
  borderWidth?: number;
}

export interface ChartConfig {
  /** Chart type */
  type: ChartType;
  /** Chart title (optional) */
  title?: string;
  /** Labels for the X-axis / categories */
  labels: string[];
  /** One or more datasets */
  datasets: DatasetConfig[];
  /** Width in pixels (default: 800) */
  width?: number;
  /** Height in pixels (default: 400) */
  height?: number;
  /** Whether to show the legend (default: true) */
  showLegend?: boolean;
  /** X-axis label */
  xLabel?: string;
  /** Y-axis label */
  yLabel?: string;
  /** Whether to use responsive sizing (default: true) */
  responsive?: boolean;
  /** Whether the chart maintains aspect ratio (default: true) */
  maintainAspectRatio?: boolean;
  /** Custom options to pass to Chart.js */
  customOptions?: Record<string, unknown>;
}

export interface RenderResult {
  /** Data URL of the rendered chart (PNG) */
  dataUrl: string;
  /** HTML canvas element that was rendered */
  canvas: HTMLCanvasElement;
  /** Chart.js instance for further manipulation */
  chart: any;
  /** Width used */
  width: number;
  /** Height used */
  height: number;
}

// ─── Chart.js CDN Loading ───

let _chartJsLoaded = false;
let _chartJsLoading: Promise<void> | null = null;

/**
 * Dynamically load Chart.js from CDN.
 * Uses jsdelivr as the primary source with a fallback to unpkg.
 */
export async function loadChartJs(): Promise<void> {
  if (_chartJsLoaded) return;
  if (_chartJsLoading) return _chartJsLoading;

  _chartJsLoading = new Promise<void>((resolve, reject) => {
    const urls = [
      'https://cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/chart.umd.min.js',
      'https://unpkg.com/chart.js@4.4.7/dist/chart.umd.min.js',
    ];

    function tryLoad(index: number) {
      if (index >= urls.length) {
        reject(new Error('Failed to load Chart.js from any CDN source'));
        return;
      }

      const script = document.createElement('script');
      script.src = urls[index];
      script.async = true;
      script.onload = () => {
        _chartJsLoaded = true;
        resolve();
      };
      script.onerror = () => tryLoad(index + 1);
      document.head.appendChild(script);
    }

    tryLoad(0);
  });

  return _chartJsLoading;
}

/**
 * Check if Chart.js is loaded.
 */
export function isChartJsLoaded(): boolean {
  return _chartJsLoaded || typeof (window as any).Chart !== 'undefined';
}

// ─── Data Fetching from Puter FS / KV ───

export interface DataSource {
  /** Source type */
  source: 'fs' | 'kv';
  /** Path (for fs) or key (for kv) */
  path: string;
}

/**
 * Fetch data from puter.fs or puter.kv.
 * Expected format: { labels: string[], datasets: Array<{ label: string, data: number[] }> }
 * or a flat CSV-like format that gets auto-detected.
 */
export async function fetchChartData(source: DataSource): Promise<{ labels: string[]; datasets: DatasetConfig[] } | null> {
  try {
    const puter = getPuter();

    if (source.source === 'kv') {
      const raw = await puter.kv.get(source.path);
      return parseDataPayload(raw);
    }

    if (source.source === 'fs') {
      const file = await puter.fs.read(source.path);
      const text = await file.text();
      const parsed = safeJsonParse(text);
      if (parsed) return parseDataPayload(parsed);
      // Try CSV auto-detection
      return parseCsvData(text);
    }

    return null;
  } catch (err) {
    console.warn('[visualization] Failed to fetch data:', err);
    return null;
  }
}

/**
 * Parse a data payload into chart-compatible format.
 */
function parseDataPayload(payload: any): { labels: string[]; datasets: DatasetConfig[] } | null {
  if (!payload) return null;

  // Direct format: { labels: [...], datasets: [...] }
  if (Array.isArray(payload.labels) && Array.isArray(payload.datasets)) {
    return {
      labels: payload.labels,
      datasets: payload.datasets.map((d: any) => ({
        label: d.label || 'Dataset',
        data: Array.isArray(d.data) ? d.data : [],
        backgroundColor: d.backgroundColor,
        borderColor: d.borderColor,
        borderWidth: d.borderWidth,
      })),
    };
  }

  // Array of { label, value } objects
  if (Array.isArray(payload)) {
    const first = payload[0];
    if (first && typeof first === 'object' && 'label' in first && 'value' in first) {
      return {
        labels: payload.map((item: any) => String(item.label)),
        datasets: [{
          label: 'Values',
          data: payload.map((item: any) => Number(item.value) || 0),
        }],
      };
    }
  }

  // Object with named arrays
  if (typeof payload === 'object' && !Array.isArray(payload)) {
    const keys = Object.keys(payload);
    const firstKey = keys[0];
    if (firstKey && Array.isArray(payload[firstKey])) {
      const datasets: DatasetConfig[] = keys.slice(1).map((key) => ({
        label: key,
        data: Array.isArray(payload[key]) ? payload[key].map(Number) : [],
      }));
      return {
        labels: payload[firstKey].map(String),
        datasets,
      };
    }
  }

  return null;
}

/**
 * Simple CSV parser for chart data.
 * Expects first row as header: label,dataset1,dataset2,...
 * Subsequent rows: value1,value2,value3,...
 */
function parseCsvData(csv: string): { labels: string[]; datasets: DatasetConfig[] } | null {
  const lines = csv.trim().split('\n').filter(Boolean);
  if (lines.length < 2) return null;

  const headers = lines[0].split(',').map((h) => h.trim());
  const dataRows = lines.slice(1).map((line) => line.split(',').map((c) => c.trim()));

  const labels = dataRows.map((row) => row[0]);
  const datasetCount = headers.length - 1;

  const datasets: DatasetConfig[] = [];
  const colors = ['#3b82f6', '#22c55e', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316'];

  for (let i = 0; i < datasetCount; i++) {
    const data = dataRows.map((row) => {
      const val = parseFloat(row[i + 1]);
      return isNaN(val) ? 0 : val;
    });

    datasets.push({
      label: headers[i + 1] || `Series ${i + 1}`,
      data,
      backgroundColor: colors[i % colors.length] + '40', // 25% opacity
      borderColor: colors[i % colors.length],
      borderWidth: 2,
    });
  }

  return { labels, datasets };
}

/**
 * Safe JSON parse that returns null on failure.
 */
function safeJsonParse(text: string): any {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// ─── Chart Rendering ───

/**
 * Render a chart to a canvas and return the result as a data URL.
 * Uses Chart.js loaded dynamically from CDN.
 *
 * @param config - Chart configuration
 * @param container - Optional container element (creates one if not provided)
 * @returns RenderResult with data URL, canvas, and chart instance
 *
 * @example
 *   const { dataUrl, chart } = await renderChart({
 *     type: 'bar',
 *     labels: ['Jan', 'Feb', 'Mar'],
 *     datasets: [{ label: 'Revenue', data: [100, 200, 150] }],
 *   });
 */
export async function renderChart(
  config: ChartConfig,
  container?: HTMLElement,
): Promise<RenderResult> {
  await loadChartJs();

  const Chart = (window as any).Chart;
  if (!Chart) {
    throw new Error('Chart.js failed to load');
  }

  const {
    type,
    title,
    labels,
    datasets,
    width = 800,
    height = 400,
    showLegend = true,
    xLabel,
    yLabel,
    responsive = true,
    maintainAspectRatio = true,
    customOptions,
  } = config;

  // Create canvas
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;

  if (container) {
    container.appendChild(canvas);
  }

  // Prepare dataset colors
  const preparedDatasets = datasets.map((ds, i) => {
    const defaultColors = ['#3b82f6', '#22c55e', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316'];
    const color = defaultColors[i % defaultColors.length];
    return {
      ...ds,
      backgroundColor: ds.backgroundColor || color + '40',
      borderColor: ds.borderColor || color,
      borderWidth: ds.borderWidth ?? 2,
    };
  });

  // Build Chart.js config
  const chartConfig: any = {
    type,
    data: {
      labels,
      datasets: preparedDatasets,
    },
    options: {
      responsive,
      maintainAspectRatio,
      plugins: {
        legend: {
          display: showLegend,
          labels: {
            color: '#e2e8f0',
            font: { size: 12 },
          },
        },
        ...(title ? {
          title: {
            display: true,
            text: title,
            color: '#e2e8f0',
            font: { size: 16, weight: 'bold' },
          },
        } : {}),
      },
      scales: type !== 'pie' && type !== 'doughnut' && type !== 'polarArea' ? {
        x: {
          ...(xLabel ? {
            title: {
              display: true,
              text: xLabel,
              color: '#94a3b8',
              font: { size: 11 },
            },
          } : {}),
          ticks: { color: '#94a3b8' },
          grid: { color: 'rgba(148,163,184,0.1)' },
        },
        y: {
          beginAtZero: true,
          ...(yLabel ? {
            title: {
              display: true,
              text: yLabel,
              color: '#94a3b8',
              font: { size: 11 },
            },
          } : {}),
          ticks: { color: '#94a3b8' },
          grid: { color: 'rgba(148,163,184,0.1)' },
        },
      } : undefined,
      ...(customOptions || {}),
    },
  };

  // Create chart
  const chart = new Chart(canvas.getContext('2d'), chartConfig);

  // Wait for render
  await new Promise((resolve) => setTimeout(resolve, 100));

  // Capture as data URL
  const dataUrl = canvas.toDataURL('image/png');

  return {
    dataUrl,
    canvas,
    chart,
    width,
    height,
  };
}

/**
 * Destroy a chart instance (cleanup).
 */
export function destroyChart(chart: any): void {
  if (chart && typeof chart.destroy === 'function') {
    chart.destroy();
  }
}

/**
 * Get a summary of available chart types for AI/display.
 */
export function getChartTypeSummary(): string {
  return [
    'Available chart types:',
    '  - bar: Vertical bar chart for comparing categories',
    '  - line: Line chart for showing trends over time',
    '  - pie: Pie chart for showing proportions of a whole',
    '  - doughnut: Doughnut chart (pie with a hole in the center)',
    '  - radar: Radar/spider chart for multivariate data',
    '  - polarArea: Polar area chart (like a pie on a polar axis)',
    '  - scatter: Scatter plot for showing relationships between variables',
    '',
    'Data sources:',
    '  - kv: pull from puter.kv (key-value store)',
    '  - fs: pull from puter.fs (file system — JSON or CSV format)',
    '',
    'Data formats supported:',
    '  - { labels: [...], datasets: [{ label, data }] }',
    '  - [{ label, value }, ...] (array of objects)',
    '  - CSV (first row = header, first column = labels, rest = datasets)',
  ].join('\n');
}
