/**
 * builtin/uiTools.ts — Puter UI & Visualization Tools
 *
 * AI-accessible tools for:
 *   1. create_window: Creates Puter OS windows (puter.ui.createWindow)
 *   2. create_chart: Renders data visualizations via dynamic Chart.js
 *
 * These tools are registered in the global tool registry so the AI
 * can call them programmatically during chat sessions.
 */

import { RetraiTool, type ToolSchema, type ToolResult, type ToolContext } from '../Tool';
import { createWindow, isUIWindowingAvailable } from '@/services/uiService';
import { renderChart, fetchChartData, destroyChart, type ChartConfig, type DatasetConfig, type ChartType } from '@/services/visualizationService';

// ─── Tool 1: create_window — Puter OS Windowing ───

const CREATE_WINDOW_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    title: {
      type: 'string',
      description: 'Window title bar text (default: "Retrai Window")',
    },
    html: {
      type: 'string',
      description: 'HTML content to render inside the window. Can include inline CSS in <style> tags and JS in <script> tags.',
    },
    url: {
      type: 'string',
      description: 'URL to load inside the window (alternative to html). If provided, html is ignored.',
    },
    width: {
      type: 'string',
      description: 'Window width in pixels (default: 800)',
    },
    height: {
      type: 'string',
      description: 'Window height in pixels (default: 600)',
    },
    icon: {
      type: 'string',
      description: 'Window icon emoji or URL (e.g., "📊", "🎨")',
    },
  },
  required: [],
};

export class CreateWindowTool extends RetraiTool {
  readonly name = 'create_window';
  readonly description = 'Create a Puter OS window with HTML content, URL, or custom layout. Produces a draggable, resizable OS-style window container inside the Puter cloud workspace. Use this when the user wants a visual output, dashboard, rendered page, or preview.';
  readonly schema = CREATE_WINDOW_SCHEMA;
  readonly category = 'visualization';
  readonly requiresConfirmation = false;

  async execute(input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    if (!isUIWindowingAvailable()) {
      return {
        success: false,
        output: '',
        error: 'puter.ui.createWindow is not available. This feature requires the Puter.js v2 SDK and a signed-in Puter account.',
        durationMs: 0,
      };
    }

    try {
      const width = parseInt(String(input.width || '800'), 10);
      const height = parseInt(String(input.height || '600'), 10);

      const handle = await createWindow({
        title: String(input.title || 'Retrai Window'),
        html: String(input.html || ''),
        url: input.url ? String(input.url) : undefined,
        width: isNaN(width) ? 800 : width,
        height: isNaN(height) ? 600 : height,
        icon: input.icon ? String(input.icon) : undefined,
      });

      return {
        success: true,
        output: `Window "${input.title || 'Retrai Window'}" created successfully (${width}x${height}). The window is now open in the Puter workspace. Use the window controls to resize, minimize, or close it.`,
        durationMs: 0,
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Failed to create window: ${err?.message || 'Unknown error'}`,
        durationMs: 0,
      };
    }
  }
}

// ─── Tool 2: create_chart — Data Visualization ───

const CREATE_CHART_SCHEMA: ToolSchema = {
  type: 'object',
  properties: {
    type: {
      type: 'string',
      description: 'Chart type. Options: bar, line, pie, doughnut, radar, polarArea, scatter.',
      enum: ['bar', 'line', 'pie', 'doughnut', 'radar', 'polarArea', 'scatter'],
    },
    title: {
      type: 'string',
      description: 'Chart title displayed above the chart',
    },
    labels: {
      type: 'string',
      description: 'JSON array of label strings for the X-axis / categories. Example: ["Jan", "Feb", "Mar"]',
    },
    datasets: {
      type: 'string',
      description: 'JSON array of dataset objects. Each dataset: { "label": "Series Name", "data": [10, 20, 30] }. Example: [{ "label": "Revenue", "data": [100, 200, 150] }]',
    },
    data_source: {
      type: 'string',
      description: 'Alternative to labels+datasets: pull data from puter.kv or puter.fs. Format: "kv:my_key" or "fs:/path/to/data.json"',
    },
    width: {
      type: 'string',
      description: 'Chart width in pixels (default: 800)',
    },
    height: {
      type: 'string',
      description: 'Chart height in pixels (default: 400)',
    },
    x_label: {
      type: 'string',
      description: 'X-axis label',
    },
    y_label: {
      type: 'string',
      description: 'Y-axis label',
    },
    show_window: {
      type: 'string',
      description: 'Whether to display the chart in a Puter OS window. "true" or "false" (default: "true")',
      enum: ['true', 'false'],
    },
  },
  required: [],
};

export class CreateChartTool extends RetraiTool {
  readonly name = 'create_chart';
  readonly description = 'Render a data visualization chart from JSON data arrays or from puter.kv / puter.fs data sources. Supports bar, line, pie, doughnut, radar, polarArea, and scatter chart types. Uses Chart.js loaded dynamically from CDN. Optionally displays the chart in a Puter OS window.';
  readonly schema = CREATE_CHART_SCHEMA;
  readonly category = 'visualization';
  readonly requiresConfirmation = false;

  async execute(input: Record<string, unknown>, _context: ToolContext): Promise<ToolResult> {
    try {
      const chartType = (String(input.type || 'bar')) as ChartType;
      const validTypes: ChartType[] = ['bar', 'line', 'pie', 'doughnut', 'radar', 'polarArea', 'scatter'];
      if (!validTypes.includes(chartType)) {
        return {
          success: false,
          output: '',
          error: `Invalid chart type "${chartType}". Valid types: ${validTypes.join(', ')}`,
          durationMs: 0,
        };
      }

      const width = parseInt(String(input.width || '800'), 10);
      const height = parseInt(String(input.height || '400'), 10);

      let labels: string[] = [];
      let datasets: DatasetConfig[] = [];
      let dataSourceUrl: string | null = null;

      // Check if data is from a Puter source
      const dataSourceStr = input.data_source ? String(input.data_source) : '';
      if (dataSourceStr) {
        const parts = dataSourceStr.split(':');
        const source = parts[0] as 'kv' | 'fs';
        const path = parts.slice(1).join(':');

        if (source !== 'kv' && source !== 'fs') {
          return {
            success: false,
            output: '',
            error: `Invalid data_source format. Use "kv:key_name" or "fs:/path/to/file.json"`,
            durationMs: 0,
          };
        }

        const data = await fetchChartData({ source, path });
        if (!data) {
          return {
            success: false,
            output: '',
            error: `Could not fetch or parse data from "${dataSourceStr}". Make sure the data exists and is in a supported format (JSON with labels+datasets, array of {label,value} objects, or CSV).`,
            durationMs: 0,
          };
        }
        labels = data.labels;
        datasets = data.datasets;
        dataSourceUrl = dataSourceStr;
      } else {
        // Parse labels and datasets from JSON strings
        const labelsStr = String(input.labels || '[]');
        const datasetsStr = String(input.datasets || '[]');

        try {
          labels = JSON.parse(labelsStr);
          if (!Array.isArray(labels)) {
            throw new Error('labels must be a JSON array');
          }
        } catch (e: any) {
          return {
            success: false,
            output: '',
            error: `Invalid labels JSON: ${e?.message || 'Parse error'}. Example: '["Jan", "Feb", "Mar"]'`,
            durationMs: 0,
          };
        }

        try {
          datasets = JSON.parse(datasetsStr);
          if (!Array.isArray(datasets)) {
            throw new Error('datasets must be a JSON array');
          }
          datasets = datasets.map((d: any) => ({
            label: d.label || 'Dataset',
            data: Array.isArray(d.data) ? d.data.map(Number) : [],
          }));
        } catch (e: any) {
          return {
            success: false,
            output: '',
            error: `Invalid datasets JSON: ${e?.message || 'Parse error'}. Example: '[{"label": "Series", "data": [10, 20, 30]}]'`,
            durationMs: 0,
          };
        }

        if (labels.length === 0 || datasets.length === 0 || datasets.some((d) => d.data.length === 0)) {
          return {
            success: false,
            output: '',
            error: 'Chart data is empty. Provide non-empty labels and datasets arrays.',
            durationMs: 0,
          };
        }

        if (datasets.some((d) => d.data.length !== labels.length)) {
          return {
            success: false,
            output: '',
            error: `Dataset length mismatch. Labels has ${labels.length} items but some datasets have different lengths.`,
            durationMs: 0,
          };
        }
      }

      const chartConfig: ChartConfig = {
        type: chartType,
        title: input.title ? String(input.title) : undefined,
        labels,
        datasets,
        width: isNaN(width) ? 800 : width,
        height: isNaN(height) ? 400 : height,
        xLabel: input.x_label ? String(input.x_label) : undefined,
        yLabel: input.y_label ? String(input.y_label) : undefined,
        showLegend: true,
      };

      // Render the chart
      const result = await renderChart(chartConfig);

      // Optionally display in a Puter OS window
      let windowInfo = '';
      const showWindow = input.show_window !== 'false';
      if (showWindow && isUIWindowingAvailable()) {
        try {
          const chartHtml = `<div style="padding:16px;text-align:center;">
            <h2 style="margin-bottom:12px;color:#e2e8f0;">${input.title || 'Chart'}</h2>
            <img src="${result.dataUrl}" style="max-width:100%;border-radius:8px;" />
          </div>`;

          await createWindow({
            title: String(input.title || 'Chart'),
            html: chartHtml,
            width: (isNaN(width) ? 800 : width) + 40,
            height: (isNaN(height) ? 400 : height) + 80,
            icon: getChartIcon(chartType),
          });

          windowInfo = ' The chart has been displayed in a Puter OS window.';
        } catch {
          windowInfo = ' (window display unavailable — chart rendered as data URL)';
        }
      }

      // Generate a summary of the data for the AI
      const totalValues = datasets.reduce((sum, ds) => sum + ds.data.reduce((a, b) => a + b, 0), 0);
      const avgValues = labels.length > 0 ? totalValues / labels.length : 0;

      const dataSummary = datasets.map((ds) => {
        const min = Math.min(...ds.data);
        const max = Math.max(...ds.data);
        return `  ${ds.label}: min=${min}, max=${max}, avg=${(ds.data.reduce((a, b) => a + b, 0) / ds.data.length).toFixed(1)}`;
      }).join('\n');

      // Clean up the chart instance (we already have the data URL)
      destroyChart(result.chart);

      return {
        success: true,
        output: [
          `Chart created successfully.`,
          `Type: ${chartType}`,
          `Size: ${result.width}x${result.height}`,
          `Data: ${labels.length} categories, ${datasets.length} dataset(s)`,
          `Total: ${totalValues}, Average: ${avgValues.toFixed(1)}`,
          dataSourceUrl ? `Source: ${dataSourceUrl}` : '',
          '',
          'Data summary:',
          dataSummary,
          '',
          `Chart is available as a data URL (${result.dataUrl.length} chars).${windowInfo}`,
          '',
          'You can also reference the data URL in an <img> tag to embed this chart in other views.',
        ].filter(Boolean).join('\n'),
        data: {
          dataUrl: result.dataUrl,
          width: result.width,
          height: result.height,
          type: chartType,
          labels,
          datasetCount: datasets.length,
        },
        durationMs: 0,
      };
    } catch (err: any) {
      return {
        success: false,
        output: '',
        error: `Chart creation failed: ${err?.message || 'Unknown error'}`,
        durationMs: 0,
      };
    }
  }
}

// ─── Helpers ───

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
