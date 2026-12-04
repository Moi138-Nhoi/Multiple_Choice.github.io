import * as pdfjsLib from 'pdfjs-dist';
import type { TextItem } from 'pdfjs-dist/types/src/display/api';
import { ParseProgress } from '../../types/quiz';
import { extractImagesWithGemini, extractImageWithTesseract } from './ocrExtractor';
import {
  ExtractedDocument,
  isDistinctTextColor,
  ParsedLine,
  StyledSpan,
} from './types';

// Configure Vite-compatible worker URL for pdfjs-dist
if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
  ).toString();
}

export interface PdfInspection {
  totalPages: number;
  textPages: number;
  scannedPageNumbers: number[];
  isMostlyScanned: boolean;
}

function rgbToHex(r: number, g: number, b: number): string {
  const scale = r <= 1 && g <= 1 && b <= 1 ? 255 : 1;
  const rr = Math.min(255, Math.max(0, Math.round(r * scale)));
  const gg = Math.min(255, Math.max(0, Math.round(g * scale)));
  const bb = Math.min(255, Math.max(0, Math.round(b * scale)));
  return (
    '#' +
    rr.toString(16).padStart(2, '0') +
    gg.toString(16).padStart(2, '0') +
    bb.toString(16).padStart(2, '0')
  );
}

function cmykToHex(c: number, m: number, y: number, k: number): string {
  const r = 255 * (1 - c) * (1 - k);
  const g = 255 * (1 - m) * (1 - k);
  const b = 255 * (1 - y) * (1 - k);
  return rgbToHex(r, g, b);
}

function isBoldFontName(fontName: string, fontFamily = ''): boolean {
  const combined = `${fontName} ${fontFamily}`.toLowerCase();
  return /(bold|heavy|black|demi|semibold|extrabold|ultrabold|[-,_]b\b|bd\b|bmt\b|ps-b)/.test(
    combined
  );
}

interface HighlightBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface PageVisualMeta {
  textColors: Array<string | undefined>;
  highlightBoxes: HighlightBox[];
}

function parseColorFromArgs(fn: number, args: unknown[], OPS: typeof pdfjsLib.OPS): string | undefined {
  if (fn === OPS.setFillRGBColor) {
    if (typeof args[0] === 'string') {
      return args[0].startsWith('#') ? args[0].toLowerCase() : undefined;
    }
    if (args.length >= 3 && typeof args[0] === 'number') {
      return rgbToHex(args[0] as number, args[1] as number, args[2] as number);
    }
  } else if (fn === OPS.setFillCMYKColor && args.length >= 4) {
    return cmykToHex(
      args[0] as number,
      args[1] as number,
      args[2] as number,
      args[3] as number
    );
  } else if (fn === OPS.setFillGray && typeof args[0] === 'number') {
    const g = args[0] as number;
    return rgbToHex(g, g, g);
  }
  return undefined;
}

async function extractPageVisualMeta(page: pdfjsLib.PDFPageProxy): Promise<PageVisualMeta> {
  const textColors: Array<string | undefined> = [];
  const highlightBoxes: HighlightBox[] = [];

  try {
    const opList = await page.getOperatorList();
    const OPS = pdfjsLib.OPS;

    const colorStack: Array<string | undefined> = ['#000000'];
    let currentColor: string | undefined = '#000000';
    let pendingRect: HighlightBox | null = null;

    for (let i = 0; i < opList.fnArray.length; i++) {
      const fn = opList.fnArray[i];
      const args = opList.argsArray[i] || [];

      if (fn === OPS.save) {
        colorStack.push(currentColor);
      } else if (fn === OPS.restore) {
        if (colorStack.length > 1) {
          currentColor = colorStack.pop();
        }
      } else if (
        fn === OPS.setFillRGBColor ||
        fn === OPS.setFillCMYKColor ||
        fn === OPS.setFillGray
      ) {
        const parsed = parseColorFromArgs(fn, args, OPS);
        if (parsed) currentColor = parsed;
      } else if (fn === OPS.rectangle && args.length >= 4) {
        const [x, y, w, h] = args as number[];
        if (Math.abs(w) > 15 && Math.abs(h) > 6 && Math.abs(h) < 40) {
          pendingRect = {
            x: w >= 0 ? x : x + w,
            y: h >= 0 ? y : y + h,
            w: Math.abs(w),
            h: Math.abs(h),
          };
        }
      } else if (
        (fn === OPS.fill || fn === OPS.eoFill || fn === OPS.fillStroke) &&
        pendingRect
      ) {
        if (currentColor && isDistinctTextColor(currentColor)) {
          highlightBoxes.push(pendingRect);
        }
        pendingRect = null;
      } else if (
        fn === OPS.showText ||
        fn === OPS.showSpacedText ||
        fn === OPS.nextLineShowText ||
        fn === OPS.nextLineSetSpacingShowText
      ) {
        textColors.push(currentColor);
      }
    }
  } catch {
    // Non-fatal: continue with font metadata only
  }

  return { textColors, highlightBoxes };
}

interface PositionedItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  isBold: boolean;
  colorHex?: string;
  isHighlighted: boolean;
}

function extractLinesFromTextContent(
  textContent: Awaited<ReturnType<pdfjsLib.PDFPageProxy['getTextContent']>>,
  visualMeta: PageVisualMeta,
  pageNumber: number
): ParsedLine[] {
  const positioned: PositionedItem[] = [];
  let colorCursor = 0;

  for (const rawItem of textContent.items) {
    if (!('str' in rawItem)) continue;
    const item = rawItem as TextItem;
    const str = item.str;

    const colorHexRaw = visualMeta.textColors[colorCursor];
    if (str.length > 0) {
      colorCursor = Math.min(colorCursor + 1, Math.max(0, visualMeta.textColors.length - 1));
    }

    if (!str) continue;

    const tx = item.transform;
    const x = tx[4];
    const y = tx[5];
    const height = Math.max(8, Math.abs(item.height) || Math.hypot(tx[2], tx[3]) || 11);
    const width = Math.abs(item.width || 0);

    const styleObj = textContent.styles?.[item.fontName];
    const isBold = isBoldFontName(item.fontName || '', styleObj?.fontFamily || '');
    const distinctColor = colorHexRaw && isDistinctTextColor(colorHexRaw) ? colorHexRaw : undefined;

    const isHighlighted = visualMeta.highlightBoxes.some(
      (box) =>
        x + width * 0.3 >= box.x - 2 &&
        x <= box.x + box.w + 2 &&
        y + height * 0.4 >= box.y - 2 &&
        y <= box.y + box.h + 2
    );

    positioned.push({
      str,
      x,
      y,
      width,
      height,
      isBold,
      colorHex: distinctColor,
      isHighlighted,
    });
  }

  if (positioned.length === 0) return [];

  // Sort by Y descending (top of page first), then X ascending
  positioned.sort((a, b) => {
    const tol = Math.max(3, Math.min(a.height, b.height) * 0.45);
    if (Math.abs(a.y - b.y) > tol) {
      return b.y - a.y;
    }
    return a.x - b.x;
  });

  // Group into lines
  const rawLines: PositionedItem[][] = [];
  for (const item of positioned) {
    const lastLine = rawLines[rawLines.length - 1];
    if (!lastLine) {
      rawLines.push([item]);
      continue;
    }
    const refY = lastLine[0].y;
    const tol = Math.max(3.5, Math.min(lastLine[0].height, item.height) * 0.5);
    if (Math.abs(item.y - refY) <= tol) {
      lastLine.push(item);
    } else {
      rawLines.push([item]);
    }
  }

  const parsedLines: ParsedLine[] = [];

  for (const group of rawLines) {
    group.sort((a, b) => a.x - b.x);
    const spans: StyledSpan[] = [];
    let prevEndX: number | null = null;

    for (const item of group) {
      if (prevEndX !== null) {
        const gap = item.x - prevEndX;
        const spaceThreshold = Math.max(1.8, item.height * 0.22);
        const prevText = spans[spans.length - 1]?.text || '';
        if (gap > spaceThreshold && !prevText.endsWith(' ') && !item.str.startsWith(' ')) {
          spans.push({ text: ' ' });
        }
      }

      spans.push({
        text: item.str,
        isBold: item.isBold,
        isHighlighted: item.isHighlighted,
        colorHex: item.colorHex,
      });

      prevEndX = item.x + item.width;
    }

    const text = spans.map((s) => s.text).join('').replace(/\s+/g, ' ').trim();
    if (!text) continue;

    parsedLines.push({
      text,
      spans,
      pageNumber,
      x: group[0].x,
      y: group[0].y,
    });
  }

  return parsedLines;
}

export async function inspectPdfFile(file: File): Promise<PdfInspection> {
  const data = new Uint8Array(await file.arrayBuffer());
  const pdfDoc = await pdfjsLib.getDocument({ data, useSystemFonts: true }).promise;
  const totalPages = pdfDoc.numPages;
  const scannedPageNumbers: number[] = [];
  let textPages = 0;

  // Sample pages cleanly (or all pages if <= 150, very fast with getTextContent)
  for (let p = 1; p <= totalPages; p++) {
    const page = await pdfDoc.getPage(p);
    const tc = await page.getTextContent();
    const charCount = tc.items.reduce(
      (sum, it) => sum + ('str' in it ? (it as TextItem).str.trim().length : 0),
      0
    );
    if (charCount < 20) {
      scannedPageNumbers.push(p);
    } else {
      textPages++;
    }
  }

  await pdfDoc.destroy();

  return {
    totalPages,
    textPages,
    scannedPageNumbers,
    isMostlyScanned: scannedPageNumbers.length > 0 && scannedPageNumbers.length >= totalPages * 0.4,
  };
}

export async function extractPdfDocument(
  file: File,
  options?: {
    ocrEngine?: 'none' | 'tesseract' | 'gemini';
    geminiApiKey?: string;
    geminiModel?: string;
    pageRange?: { start: number; end: number };
  },
  onProgress?: (p: ParseProgress) => void
): Promise<ExtractedDocument> {
  onProgress?.({ stage: 'Đang mở file PDF...', percent: 5 });
  const data = new Uint8Array(await file.arrayBuffer());
  const pdfDoc = await pdfjsLib.getDocument({ data, useSystemFonts: true }).promise;
  const totalPages = pdfDoc.numPages;

  const startPage = Math.max(1, options?.pageRange?.start ?? 1);
  const endPage = Math.min(totalPages, options?.pageRange?.end ?? totalPages);
  const pageCountToRead = endPage - startPage + 1;

  const pages: ParsedLine[][] = [];
  const scannedPages: number[] = [];

  for (let p = startPage; p <= endPage; p++) {
    const idx = p - startPage;
    onProgress?.({
      stage: `Đang đọc trang PDF ${p}/${endPage}...`,
      percent: Math.round(5 + (idx / Math.max(1, pageCountToRead)) * 65),
    });

    const page = await pdfDoc.getPage(p);
    const tc = await page.getTextContent();
    const charCount = tc.items.reduce(
      (sum, it) => sum + ('str' in it ? (it as TextItem).str.trim().length : 0),
      0
    );

    if (charCount < 20) {
      scannedPages.push(p);
      pages.push([]);
      continue;
    }

    const visualMeta = await extractPageVisualMeta(page);
    const lines = extractLinesFromTextContent(tc, visualMeta, p);
    pages.push(lines);
  }

  const isMostlyScanned =
    scannedPages.length > 0 && scannedPages.length >= pageCountToRead * 0.4;

  // If scanned pages exist and an OCR engine was requested, render & OCR them
  const ocrEngine = options?.ocrEngine ?? 'none';
  if (scannedPages.length > 0 && ocrEngine !== 'none') {
    if (ocrEngine === 'gemini' && options?.geminiApiKey?.trim()) {
      const renderedImages: Array<{ pageNum: number; base64: string; mimeType: string }> = [];
      for (let i = 0; i < scannedPages.length; i++) {
        const pageNum = scannedPages[i];
        onProgress?.({
          stage: `Đang kết xuất ảnh trang scan ${pageNum} (${i + 1}/${scannedPages.length})...`,
          percent: Math.round(10 + (i / scannedPages.length) * 35),
        });
        const img = await renderPdfPageToBase64(pdfDoc, pageNum, 1.6);
        renderedImages.push({ pageNum, ...img });
      }

      const ocrDoc = await extractImagesWithGemini(
        renderedImages.map(({ base64, mimeType }) => ({ base64, mimeType })),
        options.geminiApiKey.trim(),
        options.geminiModel || 'gemini-3.5-flash-lite',
        onProgress
      );

      // Merge OCR pages back into pages array
      pages.push(...ocrDoc.pages);
    } else if (ocrEngine === 'tesseract') {
      for (let i = 0; i < scannedPages.length; i++) {
        const pageNum = scannedPages[i];
        const { dataUrl } = await renderPdfPageToDataUrl(pdfDoc, pageNum, 1.8);
        const ocrLines = await extractImageWithTesseract(
          dataUrl,
          onProgress,
          i + 1,
          scannedPages.length
        );
        const localIdx = pageNum - startPage;
        if (localIdx >= 0 && localIdx < pages.length) {
          pages[localIdx] = ocrLines;
        }
      }
    }
  }

  await pdfDoc.destroy();

  return {
    pages,
    totalPages,
    isLikelyScanned: isMostlyScanned,
  };
}

async function renderPdfPageToDataUrl(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
  scale = 1.6
): Promise<{ dataUrl: string; mimeType: string }> {
  const page = await pdfDoc.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Không thể khởi tạo Canvas 2D để kết xuất trang PDF');
  }

  await page.render({ canvas, canvasContext: ctx, viewport }).promise;
  const mimeType = 'image/jpeg';
  const dataUrl = canvas.toDataURL(mimeType, 0.85);
  canvas.width = 0;
  canvas.height = 0;
  return { dataUrl, mimeType };
}

async function renderPdfPageToBase64(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
  scale = 1.6
): Promise<{ base64: string; mimeType: string }> {
  const { dataUrl, mimeType } = await renderPdfPageToDataUrl(pdfDoc, pageNumber, scale);
  const commaIdx = dataUrl.indexOf(',');
  return {
    base64: commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl,
    mimeType,
  };
}
