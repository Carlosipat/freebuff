/**
 * pdfRender.ts — small helpers for rendering PDF pages to images.
 * Used by the attachment thumbnail card and the full-screen file preview.
 */

let workerConfigured = false;

async function getPdfLib() {
  const pdfjs = await import('pdfjs-dist');
  if (!workerConfigured) {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url,
    ).toString();
    workerConfigured = true;
  }
  return pdfjs;
}

export interface LoadedPdf {
  numPages: number;
  page: (pageNumber: number) => Promise<any>;
}

/** Load a PDF document from raw bytes. */
export async function loadPdf(data: ArrayBuffer): Promise<LoadedPdf> {
  const pdfjs = await getPdfLib();
  const doc = await pdfjs.getDocument({ data }).promise;
  return {
    numPages: doc.numPages,
    page: (pageNumber: number) => doc.getPage(pageNumber),
  };
}

/** Render one PDF page to a PNG data URL, scaled to the requested width in px. */
export async function renderPdfPageToDataUrl(
  pdf: LoadedPdf,
  pageNumber: number,
  targetWidth: number,
): Promise<string> {
  const page = await pdf.page(pageNumber);
  const base = page.getViewport({ scale: 1 });
  const scale = Math.max(0.1, targetWidth / base.width);
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  await page.render({ canvasContext: ctx, viewport, canvas }).promise;
  return canvas.toDataURL('image/png');
}

/** Read a File into an ArrayBuffer. */
export async function fileToArrayBuffer(file: File): Promise<ArrayBuffer> {
  return file.arrayBuffer();
}
