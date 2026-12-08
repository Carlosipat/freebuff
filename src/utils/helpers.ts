// ─── ID Generation ───
export function generateId(): string {
  return Date.now().toString(36) + '-' + Math.random().toString(36).substring(2, 8);
}

// ─── Clipboard ───
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    return fallbackCopy(text);
  } catch {
    return fallbackCopy(text);
  }
}

function fallbackCopy(text: string): boolean {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch (e) {
    console.error('Copy failed:', e);
    return false;
  }
}



// ─── Date Formatting ───
export function formatDate(timestamp: number): string {
  const d = new Date(timestamp);
  const now = new Date();
  const diff = now.getTime() - d.getTime();
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));

  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatDateTime(timestamp: number): string {
  return new Date(timestamp).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

// ─── Language Extensions ───
export function getExtension(language: string): string {
  const map: Record<string, string> = {
    javascript: 'js',
    js: 'js',
    typescript: 'ts',
    ts: 'ts',
    python: 'py',
    py: 'py',
    html: 'html',
    css: 'css',
    jsx: 'jsx',
    tsx: 'tsx',
    json: 'json',
    xml: 'xml',
    yaml: 'yaml',
    yml: 'yml',
    markdown: 'md',
    md: 'md',
    bash: 'sh',
    sh: 'sh',
    sql: 'sql',
    rust: 'rs',
    rs: 'rs',
    go: 'go',
    java: 'java',
    cpp: 'cpp',
    c: 'c',
    ruby: 'rb',
    rb: 'rb',
    php: 'php',
    swift: 'swift',
    kotlin: 'kt',
    scala: 'scala',
    dart: 'dart',
    lua: 'lua',
    r: 'R',
    perl: 'pl',
  };
  return map[language.toLowerCase()] || language;
}

// ─── Truncate ───
export function truncate(str: string, len: number): string {
  if (str.length <= len) return str;
  return str.slice(0, len) + '...';
}

// ─── Theme ───
export function applyTheme(theme: 'dark' | 'light' | 'system'): void {
  if (theme === 'system') {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.setAttribute('data-theme', prefersDark ? 'dark' : 'light');
  } else {
    document.documentElement.setAttribute('data-theme', theme);
  }
}

export function applyAccentColor(hex: string): void {
  const root = document.documentElement;
  root.style.setProperty('--accent', hex);
  root.style.setProperty('--accent2', hex);
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  root.style.setProperty('--accent-bg', `rgba(${r},${g},${b},0.12)`);
  root.style.setProperty('--accent-bg2', `rgba(${r},${g},${b},0.2)`);
}

export function getInitials(name: string): string {
  return name.charAt(0).toUpperCase() || '?';
}

/**
 * Auto-rename: Extract a meaningful name from code content + context.
 * Checks for filename comments, class/function names, and first heading.
 */
export function guessFilenameFromCode(code: string, language: string, contextBefore?: string): string {
  // Try to extract filename from context before the code block (headings/titles)
  if (contextBefore) {
    const headingMatch = contextBefore.match(/#+\s*(.+?)[\n\r]/);
    if (headingMatch && headingMatch[1]) {
      const title = headingMatch[1].trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
      if (title.length > 0 && title.length < 60) {
        const extMap: Record<string, string> = {
          javascript: '.js', js: '.js', typescript: '.ts', ts: '.ts',
          python: '.py', py: '.py', html: '.html', css: '.css',
          jsx: '.jsx', tsx: '.tsx', json: '.json', xml: '.xml',
          yaml: '.yml', yml: '.yml', md: '.md', markdown: '.md',
          bash: '.sh', sh: '.sh', sql: '.sql', rust: '.rs',
          rs: '.rs', go: '.go', java: '.java', cpp: '.cpp',
          c: '.c', ruby: '.rb', rb: '.rb', php: '.php',
          swift: '.swift', kotlin: '.kt', scala: '.scala',
          dart: '.dart', lua: '.lua', r: '.R', perl: '.pl',
          dockerfile: '', makefile: '', text: '.txt',
        };
        const ext = extMap[language.toLowerCase()] || '.' + (language || 'txt');
        return title.slice(0, 40) + ext;
      }
    }
  }

  // Try to find a filename comment at the top of code
  const filenameMatch = code.match(
    /\/\/\s*([\w./-]+\.[\w]+)\s*[\n\r]|#\s*([\w./-]+\.[\w]+)\s*[\n\r]|<!--\s*([\w./-]+\.[\w]+)\s*-->|\/\*\s*([\w./-]+\.[\w]+)\s*\*\//i
  );
  if (filenameMatch) {
    return filenameMatch[1] || filenameMatch[2] || filenameMatch[3] || filenameMatch[4];
  }

  // For Python: detect class names or main function
  if (language && language.toLowerCase() === 'python') {
    const classMatch = code.match(/class\s+([A-Za-z_]\w*)\s*[:\n(]/);
    if (classMatch?.[1]) return classMatch[1].toLowerCase() + '.py';
    const mainMatch = code.match(/def\s+main\s*\(/);
    if (mainMatch) return 'main.py';
  }

  // For JavaScript/TypeScript: detect function/class/variable names
  if (['javascript', 'js', 'typescript', 'ts', 'jsx', 'tsx'].includes(language.toLowerCase())) {
    const funcMatch = code.match(/(?:export\s+)?(?:function|class|const|let|var)\s+([A-Za-z_]\w*)/);
    if (funcMatch?.[1]) {
      return funcMatch[1] + '.' + (language === 'typescript' || language === 'ts' ? 'ts' : language === 'jsx' ? 'jsx' : language === 'tsx' ? 'tsx' : 'js');
    }
  }

  // For HTML: detect <title> or first heading
  if (language.toLowerCase() === 'html') {
    const titleMatch = code.match(/<title[^>]*>([^<]+)<\/title>/i);
    if (titleMatch?.[1]) {
      return titleMatch[1].trim().toLowerCase().replace(/\s+/g, '_') + '.html';
    }
  }

  // Map common languages to filenames
  const extMap: Record<string, string> = {
    javascript: 'script.js', js: 'script.js',
    typescript: 'script.ts', ts: 'script.ts',
    python: 'script.py', py: 'script.py',
    html: 'index.html', css: 'styles.css',
    jsx: 'component.jsx', tsx: 'component.tsx',
    json: 'data.json', xml: 'data.xml',
    yaml: 'config.yaml', yml: 'config.yml',
    markdown: 'README.md', md: 'README.md',
    bash: 'script.sh', sh: 'script.sh',
    sql: 'query.sql', rust: 'main.rs',
    rs: 'main.rs', go: 'main.go',
    java: 'Main.java', cpp: 'main.cpp',
    c: 'main.c', ruby: 'script.rb',
    rb: 'script.rb', php: 'index.php',
    swift: 'main.swift', kotlin: 'main.kt',
    scala: 'main.scala', dart: 'main.dart',
    lua: 'script.lua', r: 'script.R',
    perl: 'script.pl', text: 'output.txt',
    dockerfile: 'Dockerfile', makefile: 'Makefile',
  };

  // For Java: extract public class name (javac requires filename = class name)
  if (language && language.toLowerCase() === 'java') {
    const classMatch = code.match(/public\s+class\s+(\w+)/);
    if (classMatch?.[1]) return classMatch[1] + '.java';
  }

  return extMap[language.toLowerCase()] || 'code.' + (language || 'txt');
}

/**
 * Get a human-readable label for a file type based on extension
 */
export function getFileTypeLabel(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase() || '';
  const labels: Record<string, string> = {
    html: 'HTML', css: 'CSS', js: 'JavaScript', ts: 'TypeScript',
    jsx: 'React JSX', tsx: 'React TSX', py: 'Python',
    json: 'JSON', xml: 'XML', md: 'Markdown',
    yaml: 'YAML', yml: 'YAML', sh: 'Shell', bash: 'Bash',
    sql: 'SQL', rs: 'Rust', go: 'Go', java: 'Java',
    cpp: 'C++', c: 'C', rb: 'Ruby', php: 'PHP',
    swift: 'Swift', kt: 'Kotlin', scala: 'Scala',
    dart: 'Dart', lua: 'Lua', r: 'R', perl: 'Perl',
    svg: 'SVG', png: 'Image', jpg: 'Image', jpeg: 'Image',
    webp: 'Image', gif: 'Image', txt: 'Text',
    dockerfile: 'Dockerfile', makefile: 'Makefile',
  };
  return labels[ext] || ext.toUpperCase() || 'File';
}

/**
 * Get a color for a file type badge
 */
export function getFileTypeColor(language: string): string {
  const colors: Record<string, string> = {
    javascript: '#f7df1e', js: '#f7df1e',
    typescript: '#3178c6', ts: '#3178c6',
    python: '#3776ab', py: '#3776ab',
    html: '#e34f26', css: '#1572b6',
    jsx: '#61dafb', tsx: '#3178c6',
    json: '#292929', xml: '#0060ac',
    markdown: '#083fa1', md: '#083fa1',
    bash: '#4eaa25', sh: '#4eaa25',
    sql: '#e38c00', rust: '#dea584',
    rs: '#dea584', go: '#00add8',
    java: '#ed8b00', cpp: '#00599c',
    c: '#a8b9cc', ruby: '#cc342d',
    rb: '#cc342d', php: '#777bb4',
    swift: '#f05138', kotlin: '#7f52ff',
    dart: '#0175c2', r: '#198ce7',
    yaml: '#6c6c6c', yml: '#6c6c6c',
    svg: '#ffb13b', text: '#6b6b6b',
    dockerfile: '#2496ed', makefile: '#6b6b6b',
  };
  return colors[language.toLowerCase()] || '#6b6b6b';
}

export function getUserLocalStorageKey(uid: string | undefined, key: string): string {
  return `retrai_${uid || 'guest'}_${key}`;
}
