import JSZip from 'jszip';
import mammoth from 'mammoth';
import { ParseProgress } from '../../types/quiz';
import {
  ExtractedDocument,
  isDistinctTextColor,
  normalizeHexColor,
  ParsedLine,
  StyledSpan,
} from './types';

interface StyleProps {
  isBold?: boolean;
  isUnderline?: boolean;
  isHighlighted?: boolean;
  colorHex?: string;
}

function parseBoolAttr(el: Element | null): boolean | undefined {
  if (!el) return undefined;
  const val = el.getAttribute('w:val') ?? el.getAttribute('val');
  if (val === '0' || val === 'false' || val === 'off' || val === 'none') return false;
  return true;
}

function getDirectChild(parent: Element, localName: string): Element | null {
  for (let i = 0; i < parent.childNodes.length; i++) {
    const node = parent.childNodes[i];
    if (node.nodeType === 1 && (node as Element).localName === localName) {
      return node as Element;
    }
  }
  return null;
}

function getDirectChildren(parent: Element, localName: string): Element[] {
  const result: Element[] = [];
  for (let i = 0; i < parent.childNodes.length; i++) {
    const node = parent.childNodes[i];
    if (node.nodeType === 1 && (node as Element).localName === localName) {
      result.push(node as Element);
    }
  }
  return result;
}

function extractRunProps(rPr: Element | null): StyleProps {
  if (!rPr) return {};
  const props: StyleProps = {};

  const bEl = getDirectChild(rPr, 'b');
  if (bEl) props.isBold = parseBoolAttr(bEl);

  const uEl = getDirectChild(rPr, 'u');
  if (uEl) {
    const uVal = uEl.getAttribute('w:val') ?? uEl.getAttribute('val');
    props.isUnderline = uVal !== 'none' && uVal !== '0' && uVal !== 'false';
  }

  const hlEl = getDirectChild(rPr, 'highlight');
  if (hlEl) {
    const hlVal = (hlEl.getAttribute('w:val') ?? hlEl.getAttribute('val') ?? '').toLowerCase();
    if (hlVal && hlVal !== 'none' && hlVal !== 'white') {
      props.isHighlighted = true;
    }
  }

  const shdEl = getDirectChild(rPr, 'shd');
  if (shdEl) {
    const fill = (shdEl.getAttribute('w:fill') ?? shdEl.getAttribute('fill') ?? '').toLowerCase();
    if (fill && fill !== 'auto' && fill !== 'none' && fill !== 'ffffff' && fill !== 'f8fafc') {
      props.isHighlighted = true;
    }
  }

  const colorEl = getDirectChild(rPr, 'color');
  if (colorEl) {
    const hex = normalizeHexColor(colorEl.getAttribute('w:val') ?? colorEl.getAttribute('val'));
    if (hex && isDistinctTextColor(hex)) {
      props.colorHex = hex;
    }
  }

  return props;
}

function parseStylesMap(stylesXml: string | null): Map<string, StyleProps> {
  const map = new Map<string, StyleProps>();
  if (!stylesXml) return map;

  const parser = new DOMParser();
  const doc = parser.parseFromString(stylesXml, 'application/xml');
  const styleEls = doc.getElementsByTagName('*');

  for (let i = 0; i < styleEls.length; i++) {
    const el = styleEls[i];
    if (el.localName !== 'style') continue;
    const styleId = el.getAttribute('w:styleId') ?? el.getAttribute('styleId');
    if (!styleId) continue;
    const rPr = getDirectChild(el, 'rPr');
    if (rPr) {
      map.set(styleId, extractRunProps(rPr));
    }
  }
  return map;
}

interface NumberingLevel {
  numFmt: string; // 'upperLetter', 'lowerLetter', 'decimal', 'bullet'
  lvlText: string; // '%1.' or '%1)'
  start: number;
}

function parseNumberingMap(
  numberingXml: string | null
): Map<string, Map<number, NumberingLevel>> {
  const numToLevels = new Map<string, Map<number, NumberingLevel>>();
  if (!numberingXml) return numToLevels;

  const parser = new DOMParser();
  const doc = parser.parseFromString(numberingXml, 'application/xml');

  const abstractMap = new Map<string, Map<number, NumberingLevel>>();
  const allEls = doc.getElementsByTagName('*');

  for (let i = 0; i < allEls.length; i++) {
    const el = allEls[i];
    if (el.localName === 'abstractNum') {
      const absId = el.getAttribute('w:abstractNumId') ?? el.getAttribute('abstractNumId');
      if (!absId) continue;
      const lvlMap = new Map<number, NumberingLevel>();
      const lvls = getDirectChildren(el, 'lvl');
      for (const lvl of lvls) {
        const ilvl = parseInt(lvl.getAttribute('w:ilvl') ?? lvl.getAttribute('ilvl') ?? '0', 10);
        const numFmtEl = getDirectChild(lvl, 'numFmt');
        const lvlTextEl = getDirectChild(lvl, 'lvlText');
        const startEl = getDirectChild(lvl, 'start');
        lvlMap.set(ilvl, {
          numFmt: numFmtEl?.getAttribute('w:val') ?? numFmtEl?.getAttribute('val') ?? 'decimal',
          lvlText: lvlTextEl?.getAttribute('w:val') ?? lvlTextEl?.getAttribute('val') ?? '%1.',
          start: parseInt(startEl?.getAttribute('w:val') ?? startEl?.getAttribute('val') ?? '1', 10),
        });
      }
      abstractMap.set(absId, lvlMap);
    }
  }

  for (let i = 0; i < allEls.length; i++) {
    const el = allEls[i];
    if (el.localName === 'num') {
      const numId = el.getAttribute('w:numId') ?? el.getAttribute('numId');
      const absRef = getDirectChild(el, 'abstractNumId');
      const absId = absRef?.getAttribute('w:val') ?? absRef?.getAttribute('val');
      if (numId && absId && abstractMap.has(absId)) {
        numToLevels.set(numId, abstractMap.get(absId)!);
      }
    }
  }

  return numToLevels;
}

function formatListNumber(counter: number, fmt: string, lvlText: string): string {
  let token = String(counter);
  if (fmt === 'upperLetter') {
    token = String.fromCharCode(64 + ((counter - 1) % 26) + 1);
  } else if (fmt === 'lowerLetter') {
    token = String.fromCharCode(96 + ((counter - 1) % 26) + 1);
  } else if (fmt === 'bullet') {
    return '';
  }

  const formatted = lvlText.replace(/%\d+/g, token);
  return formatted ? `${formatted} ` : `${token}. `;
}

function extractParagraph(
  pEl: Element,
  stylesMap: Map<string, StyleProps>,
  numberingMap: Map<string, Map<number, NumberingLevel>>,
  listCounters: Map<string, number>
): ParsedLine[] {
  const pPr = getDirectChild(pEl, 'pPr');
  let pStyleProps: StyleProps = {};
  let listPrefix = '';

  if (pPr) {
    const pStyleEl = getDirectChild(pPr, 'pStyle');
    const pStyleId = pStyleEl?.getAttribute('w:val') ?? pStyleEl?.getAttribute('val');
    if (pStyleId && stylesMap.has(pStyleId)) {
      pStyleProps = { ...stylesMap.get(pStyleId) };
    }
    const pShd = getDirectChild(pPr, 'shd');
    if (pShd) {
      const fill = (pShd.getAttribute('w:fill') ?? pShd.getAttribute('fill') ?? '').toLowerCase();
      if (fill && fill !== 'auto' && fill !== 'none' && fill !== 'ffffff') {
        pStyleProps.isHighlighted = true;
      }
    }

    // Automatic Word list numbering (e.g. A. B. C. D. or 1. 2. 3.)
    const numPr = getDirectChild(pPr, 'numPr');
    if (numPr) {
      const ilvlEl = getDirectChild(numPr, 'ilvl');
      const numIdEl = getDirectChild(numPr, 'numId');
      const ilvl = parseInt(ilvlEl?.getAttribute('w:val') ?? ilvlEl?.getAttribute('val') ?? '0', 10);
      const numId = numIdEl?.getAttribute('w:val') ?? numIdEl?.getAttribute('val');
      if (numId && numId !== '0' && numberingMap.has(numId)) {
        const levelDef = numberingMap.get(numId)!.get(ilvl);
        if (levelDef) {
          const counterKey = `${numId}:${ilvl}`;
          const nextVal = listCounters.has(counterKey)
            ? listCounters.get(counterKey)! + 1
            : levelDef.start;
          listCounters.set(counterKey, nextVal);

          // Reset deeper levels
          for (const key of Array.from(listCounters.keys())) {
            const [kNum, kLvl] = key.split(':');
            if (kNum === numId && parseInt(kLvl, 10) > ilvl) {
              listCounters.delete(key);
            }
          }

          listPrefix = formatListNumber(nextVal, levelDef.numFmt, levelDef.lvlText);
        }
      }
    }
  }

  // A paragraph may contain manual line breaks (<w:br/>), split into separate ParsedLines
  const linesSpans: StyledSpan[][] = [[]];

  const processRunsContainer = (container: Element) => {
    for (let i = 0; i < container.childNodes.length; i++) {
      const node = container.childNodes[i];
      if (node.nodeType !== 1) continue;
      const el = node as Element;

      if (el.localName === 'hyperlink' || el.localName === 'ins' || el.localName === 'smartTag') {
        processRunsContainer(el);
        continue;
      }

      if (el.localName !== 'r') continue;

      const rPr = getDirectChild(el, 'rPr');
      let mergedProps: StyleProps = { ...pStyleProps };
      if (rPr) {
        const rStyleEl = getDirectChild(rPr, 'rStyle');
        const rStyleId = rStyleEl?.getAttribute('w:val') ?? rStyleEl?.getAttribute('val');
        if (rStyleId && stylesMap.has(rStyleId)) {
          mergedProps = { ...mergedProps, ...stylesMap.get(rStyleId) };
        }
        const directProps = extractRunProps(rPr);
        mergedProps = {
          isBold: directProps.isBold !== undefined ? directProps.isBold : mergedProps.isBold,
          isUnderline:
            directProps.isUnderline !== undefined
              ? directProps.isUnderline
              : mergedProps.isUnderline,
          isHighlighted: directProps.isHighlighted || mergedProps.isHighlighted,
          colorHex: directProps.colorHex || mergedProps.colorHex,
        };
      }

      for (let j = 0; j < el.childNodes.length; j++) {
        const child = el.childNodes[j];
        if (child.nodeType !== 1) continue;
        const cEl = child as Element;
        if (cEl.localName === 't') {
          const text = cEl.textContent || '';
          if (text) {
            linesSpans[linesSpans.length - 1].push({
              text,
              isBold: mergedProps.isBold,
              isUnderline: mergedProps.isUnderline,
              isHighlighted: mergedProps.isHighlighted,
              colorHex: mergedProps.colorHex,
            });
          }
        } else if (cEl.localName === 'tab') {
          linesSpans[linesSpans.length - 1].push({ text: '    ' });
        } else if (cEl.localName === 'br' || cEl.localName === 'cr') {
          linesSpans.push([]);
        }
      }
    }
  };

  processRunsContainer(pEl);

  const results: ParsedLine[] = [];
  for (let idx = 0; idx < linesSpans.length; idx++) {
    const spans = linesSpans[idx];
    const fullText = spans.map((s) => s.text).join('');
    if (!fullText.trim()) continue;

    if (idx === 0 && listPrefix) {
      // Only prepend listPrefix if text does not already start with an explicit label like "A." or "Câu 1"
      if (!/^(?:[A-Da-d][\.\)]|Câu\s*\d+|\d+[\.\)])/.test(fullText.trim())) {
        spans.unshift({
          text: listPrefix,
          isBold: spans[0]?.isBold,
          isUnderline: spans[0]?.isUnderline,
          isHighlighted: spans[0]?.isHighlighted,
          colorHex: spans[0]?.colorHex,
        });
      }
    }

    results.push({
      text: spans.map((s) => s.text).join('').trim(),
      spans,
      pageNumber: 1,
    });
  }

  return results;
}

export async function extractDocxDocument(
  file: File,
  onProgress?: (p: ParseProgress) => void
): Promise<ExtractedDocument> {
  onProgress?.({ stage: 'Đang giải nén file Word (.docx)...', percent: 15 });
  const arrayBuffer = await file.arrayBuffer();

  try {
    const zip = await JSZip.loadAsync(arrayBuffer);
    const docFile = zip.file('word/document.xml');
    if (!docFile) {
      throw new Error('Không tìm thấy word/document.xml trong file .docx');
    }

    onProgress?.({ stage: 'Đang phân tích định dạng chữ & màu sắc...', percent: 45 });
    const [docXml, stylesXml, numberingXml] = await Promise.all([
      docFile.async('string'),
      zip.file('word/styles.xml')?.async('string') ?? Promise.resolve(null),
      zip.file('word/numbering.xml')?.async('string') ?? Promise.resolve(null),
    ]);

    const stylesMap = parseStylesMap(stylesXml);
    const numberingMap = parseNumberingMap(numberingXml);
    const listCounters = new Map<string, number>();

    const parser = new DOMParser();
    const doc = parser.parseFromString(docXml, 'application/xml');
    const body = doc.getElementsByTagName('*');
    let bodyEl: Element | null = null;
    for (let i = 0; i < body.length; i++) {
      if (body[i].localName === 'body') {
        bodyEl = body[i];
        break;
      }
    }

    if (!bodyEl) {
      throw new Error('Không tìm thấy nội dung body trong file Word');
    }

    const lines: ParsedLine[] = [];

    for (let i = 0; i < bodyEl.childNodes.length; i++) {
      const node = bodyEl.childNodes[i];
      if (node.nodeType !== 1) continue;
      const el = node as Element;

      if (el.localName === 'p') {
        const pLines = extractParagraph(el, stylesMap, numberingMap, listCounters);
        lines.push(...pLines);
      } else if (el.localName === 'tbl') {
        // Extract table rows — very useful for answer key tables and tabular questions
        const rows = getDirectChildren(el, 'tr');
        for (const row of rows) {
          const cells = getDirectChildren(row, 'tc');
          const rowCellTexts: string[] = [];
          const rowSpans: StyledSpan[] = [];

          for (const cell of cells) {
            const cellParagraphs = getDirectChildren(cell, 'p');
            const cellLines: ParsedLine[] = [];
            for (const cp of cellParagraphs) {
              cellLines.push(...extractParagraph(cp, stylesMap, numberingMap, listCounters));
            }
            const cellCombined = cellLines.map((l) => l.text).join(' ').trim();
            if (cellCombined) {
              rowCellTexts.push(cellCombined);
              if (rowSpans.length > 0) rowSpans.push({ text: '  ' });
              for (const cl of cellLines) {
                rowSpans.push(...cl.spans);
                rowSpans.push({ text: ' ' });
              }
            }
          }

          if (rowCellTexts.length > 0) {
            lines.push({
              text: rowCellTexts.join('  '),
              spans: rowSpans,
              pageNumber: 1,
            });
          }
        }
      }
    }

    onProgress?.({ stage: 'Hoàn tất trích xuất Word', percent: 75 });
    return {
      pages: [lines],
      totalPages: 1,
      isLikelyScanned: false,
    };
  } catch (err) {
    console.warn('JSZip XML parse failed, falling back to mammoth.js:', err);
    onProgress?.({ stage: 'Đang dùng mammoth.js để đọc file Word...', percent: 55 });
    const htmlResult = await mammoth.convertToHtml({ arrayBuffer });
    const parser = new DOMParser();
    const htmlDoc = parser.parseFromString(htmlResult.value, 'text/html');
    const lines: ParsedLine[] = [];

    const walkBlock = (block: Element) => {
      const spans: StyledSpan[] = [];
      const walkInline = (node: Node, bold: boolean, underline: boolean) => {
        if (node.nodeType === 3) {
          const txt = node.textContent || '';
          if (txt) spans.push({ text: txt, isBold: bold, isUnderline: underline });
        } else if (node.nodeType === 1) {
          const el = node as Element;
          const tag = el.tagName.toLowerCase();
          const nextBold = bold || tag === 'strong' || tag === 'b';
          const nextUnderline = underline || tag === 'u';
          el.childNodes.forEach((c) => walkInline(c, nextBold, nextUnderline));
        }
      };
      walkInline(block, false, false);
      const text = spans.map((s) => s.text).join('').trim();
      if (text) {
        lines.push({ text, spans, pageNumber: 1 });
      }
    };

    htmlDoc.body.querySelectorAll('p, li, tr').forEach(walkBlock);
    return { pages: [lines], totalPages: 1, isLikelyScanned: false };
  }
}
