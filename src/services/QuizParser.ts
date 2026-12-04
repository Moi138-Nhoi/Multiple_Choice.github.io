import {
  AnswerDetectionSource,
  ParseProgress,
  ParseResult,
  QuizDeck,
  QuizOption,
  QuizQuestion,
} from '../types/quiz';
import { generateId } from '../utils/quizHelpers';
import { extractDocxDocument } from './extractors/docxExtractor';
import { extractImageDocument } from './extractors/ocrExtractor';
import { extractPdfDocument } from './extractors/pdfExtractor';
import { ExtractedDocument, ParsedLine, StyledSpan } from './extractors/types';

// Normalize OCR / PDF font lookalikes (Greek, Cyrillic, fullwidth, invisible chars)
const LOOKALIKE_MAP: Record<string, string> = {
  // Greek uppercase lookalikes
  '\u0391': 'A', // Α
  '\u0392': 'B', // Β
  '\u0395': 'E', // Ε
  '\u0396': 'Z', // Ζ
  '\u0397': 'H', // Η
  '\u0399': 'I', // Ι
  '\u039A': 'K', // Κ
  '\u039C': 'M', // Μ
  '\u039D': 'N', // Ν
  '\u039F': 'O', // Ο
  '\u03A1': 'P', // Ρ
  '\u03A4': 'T', // Τ
  '\u03A7': 'X', // Χ
  // Cyrillic lookalikes
  '\u0410': 'A', // А
  '\u0412': 'B', // В
  '\u0421': 'C', // С
  '\u0415': 'E', // Е
  '\u041D': 'H', // Н
  '\u041A': 'K', // К
  '\u041C': 'M', // М
  '\u041E': 'O', // О
  '\u0420': 'P', // Р
  '\u0422': 'T', // Т
  '\u0425': 'X', // Х
  '\u0430': 'a',
  '\u0435': 'e',
  '\u043E': 'o',
  '\u0440': 'p',
  '\u0441': 'c',
  '\u0445': 'x',
  // Fullwidth Latin letters
  '\uFF21': 'A',
  '\uFF22': 'B',
  '\uFF23': 'C',
  '\uFF24': 'D',
  '\uFF25': 'E',
  '\uFF1A': ':',
  '\uFF0E': '.',
  '\uFF09': ')',
  '\uFF08': '(',
};

const LOOKALIKE_REGEX = new RegExp(`[${Object.keys(LOOKALIKE_MAP).join('')}]`, 'g');

export function normalizeText(input: string): string {
  return input
    .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '') // zero-width & soft hyphens
    .replace(/\u00A0/g, ' ') // non-breaking space
    .replace(LOOKALIKE_REGEX, (ch) => LOOKALIKE_MAP[ch] || ch)
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeSpans(spans: StyledSpan[]): StyledSpan[] {
  return spans.map((s) => ({
    ...s,
    text: s.text
      .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '')
      .replace(/\u00A0/g, ' ')
      .replace(LOOKALIKE_REGEX, (ch) => LOOKALIKE_MAP[ch] || ch),
  }));
}

function normalizeForFrequency(line: string): string {
  return normalizeText(line)
    .toLowerCase()
    .replace(/\d+/g, '#')
    .replace(/\s+/g, ' ')
    .trim();
}

const NOISE_LINE_PATTERNS: RegExp[] = [
  /^[-_=*•·\s]{4,}$/, // divider lines like ------***------
  /^(trang|page)\s*\d+(\s*[/\\-]\s*\d+)?$/i, // Trang 12 / Page 12/107
  /^[-–—]?\s*\d{1,4}\s*[-–—]?$/, // standalone page number
  /^\d{1,3}\s*\/\s*\d{1,4}$/, // 12/107
  /\.{5,}\s*\d+\s*$/, // TOC dotted leader: CHƯƠNG 1 ....... 12
  /(https?:\/\/\S+|zalo\.me\/\S+|fb\.com\/\S+|facebook\.com\/\S+|@gmail\.com)/i,
  /^(tài liệu được biên soạn bởi|người biên soạn|liên hệ zalo|link zalo|link gmail|page quiz|zalo quiz)/i,
  /^⚠\s*lưu ý/i,
  /^mục lục$/i,
  /^bộ giáo dục và đào tạo$/i,
  /^[-–—*\s]*hết[-–—*\s]*$/i,
];

// Standalone single-letter alphabetical index markers (A, B, C, Đ, E, ...)
const STANDALONE_ALPHA_MARKER = /^[A-ZĐĂÂÊÔƠƯ]$/;

const INLINE_ANSWER_REGEX =
  /^(?:answer|đáp\s*án(?:\s*đúng)?|đ\.?a\.?|đ\/a|key|chọn|kq|kết\s*quả|=>|->)\s*[:.\-=]?\s*\(?([A-Ha-h])\)?(?:\s*[\.\-\):]\s*(.*))?$/i;

const EXPLANATION_REGEX = /^(?:giải\s*thích|hướng\s*dẫn|lời\s*giải|explanation|note|ghi\s*chú)\s*[:.\-]\s*(.+)$/i;

const CHAPTER_HEADING_REGEX =
  /^(?:chương|phần|bài|chủ\s*đề|module|unit|chapter)\s+([0-9IVXivx]+)(?:\s*[:.\-–—]\s*(.*))?$/i;

const QUESTION_START_EXPLICIT =
  /^(?:câu(?:\s*hỏi)?|question|bài)\s*(\d+)\s*(?:([\(\[][^\)\]]+[\)\]])\s*)?[:.\-)\]]\s*(.*)$/i;

const QUESTION_START_NUMBERED = /^(\d{1,4})\s*[\.\)]\s+(.+)$/;

const OPTION_LINE_START = /^(\*)?\s*\(?([A-Fa-f])\s*[\.\)\:]\s*(.*)$/;

const INLINE_CHAPTER_CODE_REGEX =
  /[\(\[]\s*((?:C|CH|CHUONG|CHƯƠNG)\s*(\d+)(?:[-_A-Za-z0-9]*)?)\s*[\)\]]/i;

const ANSWER_KEY_HEADER_REGEX =
  /^(?:bảng\s*đáp\s*án|đáp\s*án(?:\s*tham\s*khảo|\s*chi\s*tiết|\s*đề\s*cương)?|answer\s*key|key\s*đáp\s*án)\s*:?$/i;

function isNoiseLine(text: string): boolean {
  if (!text) return true;
  if (STANDALONE_ALPHA_MARKER.test(text)) return true;
  return NOISE_LINE_PATTERNS.some((re) => re.test(text));
}

function isProtectedFromHeaderRemoval(text: string): boolean {
  if (INLINE_ANSWER_REGEX.test(text)) return true;
  if (OPTION_LINE_START.test(text)) return true;
  if (QUESTION_START_EXPLICIT.test(text)) return true;
  if (CHAPTER_HEADING_REGEX.test(text)) return true;
  return false;
}

/**
 * Detect and remove repeated headers/footers across multi-page documents,
 * plus noise lines and standalone alphabetical markers.
 */
function cleanAndFlattenDocument(doc: ExtractedDocument): {
  lines: ParsedLine[];
  removedHeadersFooters: number;
} {
  const nonEmptyPages = doc.pages.filter((p) => p.length > 0);
  const repeatedTemplates = new Set<string>();

  if (nonEmptyPages.length >= 3) {
    const pageFreq = new Map<string, number>();
    for (const pageLines of nonEmptyPages) {
      const seenOnThisPage = new Set<string>();
      for (const line of pageLines) {
        const text = normalizeText(line.text);
        if (!text || text.length > 130) continue;
        if (isProtectedFromHeaderRemoval(text)) continue;
        const tpl = normalizeForFrequency(text);
        if (!tpl) continue;
        seenOnThisPage.add(tpl);
      }
      for (const tpl of seenOnThisPage) {
        pageFreq.set(tpl, (pageFreq.get(tpl) || 0) + 1);
      }
    }

    const threshold = Math.max(3, Math.ceil(nonEmptyPages.length * 0.25));
    for (const [tpl, count] of pageFreq.entries()) {
      if (count >= threshold) {
        repeatedTemplates.add(tpl);
      }
    }
  }

  const cleaned: ParsedLine[] = [];
  let removedHeadersFooters = 0;

  for (const pageLines of doc.pages) {
    for (const line of pageLines) {
      const text = normalizeText(line.text);
      if (!text) continue;

      const tpl = normalizeForFrequency(text);
      if (repeatedTemplates.has(tpl)) {
        removedHeadersFooters++;
        continue;
      }

      if (isNoiseLine(text)) {
        removedHeadersFooters++;
        continue;
      }

      cleaned.push({
        ...line,
        text,
        spans: normalizeSpans(line.spans),
      });
    }
  }

  return { lines: cleaned, removedHeadersFooters };
}

/**
 * Scan the tail of the document for an Answer Key section or table:
 * e.g. "1A 2B 3C 4D", "1. A  2. B", "Câu 1: A", "1-A 2-B"
 */
function extractEndAnswerKey(lines: ParsedLine[]): {
  contentLines: ParsedLine[];
  answerMap: Map<number, string>;
} {
  const answerMap = new Map<number, string>();
  if (lines.length === 0) {
    return { contentLines: lines, answerMap };
  }

  // Pair pattern: "Câu 1: A", "1. A", "1A", "1-A", "1: A", "1) A"
  const pairRegex = /(?:câu\s*)?(\d{1,4})\s*[:.\-\)]?\s*([A-Fa-f])\b/gi;

  const isAnswerKeyLine = (text: string): Array<[number, string]> => {
    // Reject normal sentences or options like "A. Something"
    if (/^[A-Fa-f][\.\)]\s+\S{3,}/.test(text)) return [];
    const pairs: Array<[number, string]> = [];
    let match: RegExpExecArray | null;
    pairRegex.lastIndex = 0;
    while ((match = pairRegex.exec(text)) !== null) {
      pairs.push([parseInt(match[1], 10), match[2].toUpperCase()]);
    }
    if (pairs.length === 0) return [];
    // Ensure most of the line consists of answer key tokens
    const stripped = text
      .replace(pairRegex, '')
      .replace(/[\s|,;•\-–—/\\()[\]:]+/g, '')
      .trim();
    if (stripped.length <= 4 && (pairs.length >= 2 || /^câu\s*\d+/i.test(text))) {
      return pairs;
    }
    return [];
  };

  // Strategy A: look for explicit ANSWER KEY header in the last 35% of the document
  const searchStart = Math.floor(lines.length * 0.55);
  let keyStartIndex = -1;

  for (let i = searchStart; i < lines.length; i++) {
    if (ANSWER_KEY_HEADER_REGEX.test(lines[i].text)) {
      keyStartIndex = i;
      break;
    }
  }

  if (keyStartIndex >= 0) {
    let foundAny = false;
    for (let i = keyStartIndex + 1; i < lines.length; i++) {
      const pairs = isAnswerKeyLine(lines[i].text);
      for (const [num, ans] of pairs) {
        answerMap.set(num, ans);
        foundAny = true;
      }
    }
    if (foundAny) {
      return {
        contentLines: lines.slice(0, keyStartIndex),
        answerMap,
      };
    }
  }

  // Strategy B: check trailing contiguous block of answer-key lines without a header
  let trailingStart = lines.length;
  const tempPairs: Array<[number, string]> = [];

  for (let i = lines.length - 1; i >= Math.max(0, lines.length - 120); i--) {
    const pairs = isAnswerKeyLine(lines[i].text);
    if (pairs.length > 0) {
      trailingStart = i;
      tempPairs.push(...pairs);
    } else if (tempPairs.length > 0) {
      break;
    }
  }

  if (tempPairs.length >= 3) {
    for (const [num, ans] of tempPairs) {
      answerMap.set(num, ans);
    }
    return {
      contentLines: lines.slice(0, trailingStart),
      answerMap,
    };
  }

  return { contentLines: lines, answerMap };
}

/**
 * Split a line that contains multiple options inline, e.g.:
 * "A. Độc lập    B. Tự do    C. Hạnh phúc    D. Cả 3"
 */
interface OptionSegment {
  letter: string;
  text: string;
  spans: StyledSpan[];
  hasAsterisk: boolean;
}

function sliceSpansByRange(spans: StyledSpan[], start: number, end: number): StyledSpan[] {
  const result: StyledSpan[] = [];
  let cursor = 0;
  for (const span of spans) {
    const spanStart = cursor;
    const spanEnd = cursor + span.text.length;
    cursor = spanEnd;

    if (spanEnd <= start || spanStart >= end) continue;
    const localStart = Math.max(0, start - spanStart);
    const localEnd = Math.min(span.text.length, end - spanStart);
    const sub = span.text.slice(localStart, localEnd);
    if (sub) {
      result.push({ ...span, text: sub });
    }
  }
  return result;
}

function splitInlineOptions(line: ParsedLine): OptionSegment[] | null {
  // Reconstruct normalized string matching spans length closely
  const fullText = line.spans.map((s) => s.text).join('');
  const trimmedStartOffset = fullText.length - fullText.trimStart().length;
  const trimmed = fullText.trim();

  const firstMatch = OPTION_LINE_START.exec(trimmed);
  if (!firstMatch) return null;

  // Find subsequent inline option markers like "   B. " or "\tC) "
  const markerRegex = /(?:^|\s{2,}|\t)(\*)?\s*\(?([A-Fa-f])\s*[\.\)\:]\s+/g;
  const markers: Array<{
    index: number;
    contentStart: number;
    letter: string;
    hasAsterisk: boolean;
  }> = [];

  let m: RegExpExecArray | null;
  while ((m = markerRegex.exec(trimmed)) !== null) {
    const letter = m[2].toUpperCase();
    // Ensure letters progress sequentially if there are multiple markers on one line
    if (markers.length > 0) {
      const prevCode = markers[markers.length - 1].letter.charCodeAt(0);
      const currCode = letter.charCodeAt(0);
      if (currCode !== prevCode + 1) continue;
    }
    markers.push({
      index: m.index,
      contentStart: m.index + m[0].length,
      letter,
      hasAsterisk: Boolean(m[1]),
    });
  }

  if (markers.length <= 1) {
    const letter = firstMatch[2].toUpperCase();
    const hasAsterisk = Boolean(firstMatch[1]);
    const text = normalizeText(firstMatch[3]);
    return [
      {
        letter,
        text,
        spans: line.spans,
        hasAsterisk,
      },
    ];
  }

  const segments: OptionSegment[] = [];
  for (let i = 0; i < markers.length; i++) {
    const curr = markers[i];
    const nextStart = i + 1 < markers.length ? markers[i + 1].index : trimmed.length;
    const rawSlice = trimmed.slice(curr.contentStart, nextStart);
    const spans = sliceSpansByRange(
      line.spans,
      trimmedStartOffset + curr.index,
      trimmedStartOffset + nextStart
    );
    segments.push({
      letter: curr.letter,
      text: normalizeText(rawSlice),
      spans,
      hasAsterisk: curr.hasAsterisk,
    });
  }

  return segments;
}

interface RawOptionDraft {
  id: string;
  text: string;
  spans: StyledSpan[];
  hasAsterisk: boolean;
}

interface RawQuestionDraft {
  originalNumber?: number;
  questionLines: string[];
  options: RawOptionDraft[];
  inlineAnswer?: string;
  explanation?: string;
  chapter?: string;
}

function computeSpanMetrics(spans: StyledSpan[]) {
  let totalChars = 0;
  let boldChars = 0;
  let underlineChars = 0;
  let highlightChars = 0;
  let colorChars = 0;
  let dominantColor: string | undefined;

  for (const s of spans) {
    const cleanLen = s.text.replace(/\s+/g, '').length;
    if (cleanLen === 0) continue;
    totalChars += cleanLen;
    if (s.isBold) boldChars += cleanLen;
    if (s.isUnderline) underlineChars += cleanLen;
    if (s.isHighlighted) highlightChars += cleanLen;
    if (s.colorHex) {
      colorChars += cleanLen;
      if (!dominantColor) dominantColor = s.colorHex;
    }
  }

  const denom = Math.max(1, totalChars);
  // Also check if the very first non-empty span (the option prefix "A.") is specially styled
  const firstNonEmpty = spans.find((s) => s.text.trim().length > 0);

  return {
    boldRatio: boldChars / denom,
    underlineRatio: underlineChars / denom,
    highlightRatio: highlightChars / denom,
    colorRatio: colorChars / denom,
    dominantColor,
    prefixBold: Boolean(firstNonEmpty?.isBold),
    prefixUnderline: Boolean(firstNonEmpty?.isUnderline),
    prefixHighlighted: Boolean(firstNonEmpty?.isHighlighted),
    prefixColored: Boolean(firstNonEmpty?.colorHex),
  };
}

function detectAnswerByVisualStyle(options: RawOptionDraft[]): {
  optionId: string | null;
  enrichedOptions: QuizOption[];
} {
  const metrics = options.map((o) => ({
    opt: o,
    m: computeSpanMetrics(o.spans),
  }));

  const enrichedOptions: QuizOption[] = metrics.map(({ opt, m }) => ({
    id: opt.id,
    text: opt.text,
    isBold: m.boldRatio >= 0.45 || m.prefixBold,
    isUnderline: m.underlineRatio >= 0.35 || m.prefixUnderline,
    isHighlighted: m.highlightRatio >= 0.25 || m.prefixHighlighted,
    hasDistinctColor: m.colorRatio >= 0.25 || m.prefixColored,
    colorHex: m.dominantColor,
  }));

  if (options.length < 2) {
    return { optionId: null, enrichedOptions };
  }

  // Priority 0: Explicit asterisk marker (*A. or A.*)
  const asteriskOpts = options.filter((o) => o.hasAsterisk || /\*$/.test(o.text));
  if (asteriskOpts.length === 1) {
    return { optionId: asteriskOpts[0].id, enrichedOptions };
  }

  // Priority 1: Highlighted background (yellow/green/etc.)
  const highlighted = metrics.filter(
    ({ m }) => m.highlightRatio >= 0.25 || m.prefixHighlighted
  );
  if (highlighted.length === 1) {
    return { optionId: highlighted[0].opt.id, enrichedOptions };
  }

  // Priority 2: Distinct text color (red/blue/green)
  const colored = metrics.filter(({ m }) => m.colorRatio >= 0.25 || m.prefixColored);
  if (colored.length === 1) {
    return { optionId: colored[0].opt.id, enrichedOptions };
  }

  // Priority 3: Underline
  const underlined = metrics.filter(
    ({ m }) => m.underlineRatio >= 0.25 || m.prefixUnderline
  );
  if (underlined.length === 1) {
    return { optionId: underlined[0].opt.id, enrichedOptions };
  }

  // Priority 4: Bold (relative to other options — only trigger if uniquely bold!)
  const strongBold = metrics.filter(({ m }) => m.boldRatio >= 0.55);
  if (strongBold.length === 1) {
    const othersMaxBold = Math.max(
      ...metrics.filter((x) => x !== strongBold[0]).map((x) => x.m.boldRatio)
    );
    if (strongBold[0].m.boldRatio - othersMaxBold >= 0.3) {
      return { optionId: strongBold[0].opt.id, enrichedOptions };
    }
  }

  // Fallback: uniquely bold option prefix (e.g. **A.** vs B., C., D.)
  const prefixBold = metrics.filter(({ m }) => m.prefixBold);
  if (prefixBold.length === 1) {
    return { optionId: prefixBold[0].opt.id, enrichedOptions };
  }

  return { optionId: null, enrichedOptions };
}

function extractChapterAndCodeFromQuestion(
  questionText: string,
  inheritedChapter?: string
): { cleanQuestion: string; chapter?: string; code?: string } {
  let chapter = inheritedChapter;
  let code: string | undefined;

  const codeMatch = INLINE_CHAPTER_CODE_REGEX.exec(questionText);
  if (codeMatch) {
    code = codeMatch[1].toUpperCase().replace(/\s+/g, '');
    const chNum = codeMatch[2];
    if (chNum) {
      chapter = `Chương ${chNum}`;
    }
  }

  return {
    cleanQuestion: questionText.trim(),
    chapter,
    code,
  };
}

function finalizeDraftQuestion(
  draft: RawQuestionDraft,
  seqIndex: number,
  answerKeyMap: Map<number, string>,
  counters: {
    inline: number;
    style: number;
    table: number;
    missing: number;
  }
): QuizQuestion | null {
  const rawQuestion = draft.questionLines.join(' ').replace(/\s+/g, ' ').trim();
  if (!rawQuestion && draft.options.length === 0) return null;
  // Filter out stray non-question blocks (e.g. cover page text with 0 options)
  if (draft.options.length < 2) return null;

  // Deduplicate options if malformed
  const dedupedRaw: RawOptionDraft[] = [];
  const seenLetters = new Set<string>();
  for (const opt of draft.options) {
    if (!seenLetters.has(opt.id)) {
      seenLetters.add(opt.id);
      dedupedRaw.push({
        ...opt,
        text: opt.text.replace(/\*$/, '').trim(),
      });
    }
  }

  const { optionId: styleDetectedId, enrichedOptions } = detectAnswerByVisualStyle(dedupedRaw);

  let correctOptionId: string | null = null;
  let detectionSource: AnswerDetectionSource = 'none';

  if (draft.inlineAnswer) {
    correctOptionId = draft.inlineAnswer.toUpperCase();
    detectionSource = 'inline-label';
    counters.inline++;
  } else if (styleDetectedId) {
    correctOptionId = styleDetectedId;
    detectionSource = 'visual-style';
    counters.style++;
  } else {
    const lookupNum = draft.originalNumber ?? seqIndex;
    const tableAns = answerKeyMap.get(lookupNum);
    if (tableAns) {
      correctOptionId = tableAns;
      detectionSource = 'answer-table';
      counters.table++;
    } else {
      counters.missing++;
    }
  }

  // Validate that correctOptionId actually exists in options
  if (correctOptionId && !enrichedOptions.some((o) => o.id === correctOptionId)) {
    correctOptionId = null;
    detectionSource = 'none';
    counters.missing++;
  }

  const { cleanQuestion, chapter, code } = extractChapterAndCodeFromQuestion(
    rawQuestion,
    draft.chapter
  );

  const warnings: string[] = [];
  if (!correctOptionId) {
    warnings.push('Chưa xác định được đáp án đúng');
  }
  if (enrichedOptions.length < 2) {
    warnings.push('Có ít hơn 2 phương án trả lời');
  }
  if (cleanQuestion.length < 8) {
    warnings.push('Nội dung câu hỏi quá ngắn, cần kiểm tra lại');
  }
  const normalizedOptTexts = enrichedOptions.map((o) => o.text.toLowerCase().trim());
  if (new Set(normalizedOptTexts).size < normalizedOptTexts.length) {
    warnings.push('Có phương án bị trùng nội dung');
  }

  return {
    id: generateId('q'),
    originalNumber: draft.originalNumber ?? seqIndex,
    question: cleanQuestion,
    options: enrichedOptions,
    correctOptionId,
    chapter,
    code,
    explanation: draft.explanation,
    detectionSource,
    warnings: warnings.length > 0 ? warnings : undefined,
  };
}

export function parseExtractedDocument(
  doc: ExtractedDocument,
  meta: { title: string; fileName: string; fileType: QuizDeck['fileType'] }
): ParseResult {
  const { lines: cleanedLines, removedHeadersFooters } = cleanAndFlattenDocument(doc);
  const { contentLines, answerMap } = extractEndAnswerKey(cleanedLines);

  const drafts: RawQuestionDraft[] = [];
  let current: RawQuestionDraft | null = null;
  let currentChapter: string | undefined;
  let preambleBuffer: string[] = [];

  const flushCurrent = () => {
    if (current && current.options.length >= 2) {
      drafts.push(current);
    }
    current = null;
  };

  for (let i = 0; i < contentLines.length; i++) {
    const line = contentLines[i];
    const text = line.text;

    // 1. Check Chapter / Section heading
    const chMatch = CHAPTER_HEADING_REGEX.exec(text);
    if (chMatch && text.length < 110) {
      // Only treat as chapter heading if we're not mid-options of a question (or if current already has >=2 options)
      if (!current || current.options.length >= 2) {
        flushCurrent();
        preambleBuffer = [];
        currentChapter = `Chương ${chMatch[1].toUpperCase()}`;
        continue;
      }
    }

    // 2. Check Inline Answer line ("ANSWER: A", "Đáp án: B", ...)
    const ansMatch = INLINE_ANSWER_REGEX.exec(text);
    if (ansMatch && current && current.options.length >= 2) {
      current.inlineAnswer = ansMatch[1].toUpperCase();
      if (ansMatch[2] && ansMatch[2].trim().length > 3) {
        current.explanation = ansMatch[2].trim();
      }
      flushCurrent();
      preambleBuffer = [];
      continue;
    }

    // 3. Check Explanation line
    const expMatch = EXPLANATION_REGEX.exec(text);
    if (expMatch) {
      if (current) {
        current.explanation = expMatch[1].trim();
      } else if (drafts.length > 0 && !drafts[drafts.length - 1].explanation) {
        drafts[drafts.length - 1].explanation = expMatch[1].trim();
      }
      continue;
    }

    // 4. Check Explicit Question start ("Câu 1:", "Câu 2 (C2-GK-12):", "Question 2:", ...)
    const explicitQ = QUESTION_START_EXPLICIT.exec(text);
    if (explicitQ) {
      flushCurrent();
      preambleBuffer = [];
      const combinedStem = [explicitQ[2]?.trim(), explicitQ[3]?.trim()].filter(Boolean).join(' ');
      current = {
        originalNumber: parseInt(explicitQ[1], 10),
        questionLines: combinedStem ? [combinedStem] : [],
        options: [],
        chapter: currentChapter,
      };
      continue;
    }

    // 5. Check Option line ("A. ...", "B) ...", or multiple options on one line)
    const optionSegments = splitInlineOptions(line);
    if (optionSegments && optionSegments.length > 0) {
      const firstLetter = optionSegments[0].letter;

      // If starting a new "A." while current already has an "A" AND >= 2 options, start a new question
      if (current && firstLetter === 'A' && current.options.some((o) => o.id === 'A') && current.options.length >= 2) {
        flushCurrent();
      }

      // If we have no active question yet and see "A.", promote recent preambleBuffer lines as an unnumbered question stem!
      if (!current && firstLetter === 'A' && preambleBuffer.length > 0) {
        // Keep up to the last 4 preamble lines as the question stem
        const stemLines = preambleBuffer.slice(-4);
        current = {
          questionLines: stemLines,
          options: [],
          chapter: currentChapter,
        };
        preambleBuffer = [];
      }

      if (current) {
        // Validate option sequence sanity so random lines like "A. Einstein" inside a question stem don't break parsing
        const existingCount = current.options.length;
        const expectedLetter = String.fromCharCode(65 + existingCount);
        const isExpectedOrValid =
          firstLetter === expectedLetter ||
          (existingCount === 0 && firstLetter === 'A') ||
          (existingCount > 0 &&
            firstLetter.charCodeAt(0) > current.options[existingCount - 1].id.charCodeAt(0) &&
            firstLetter.charCodeAt(0) <= 70);

        if (isExpectedOrValid) {
          for (const seg of optionSegments) {
            current.options.push({
              id: seg.letter,
              text: seg.text,
              spans: seg.spans,
              hasAsterisk: seg.hasAsterisk,
            });
          }
          continue;
        }
      }
    }

    // 6. Check Numbered Question start ("1. ...", "2) ...")
    const numberedQ = QUESTION_START_NUMBERED.exec(text);
    if (numberedQ) {
      const num = parseInt(numberedQ[1], 10);
      const rest = numberedQ[2].trim();
      // Start a new numbered question if:
      // - no active question, OR
      // - current question already has >= 2 options (so we finished the previous question!)
      if (!current || current.options.length >= 2) {
        flushCurrent();
        preambleBuffer = [];
        current = {
          originalNumber: num,
          questionLines: [rest],
          options: [],
          chapter: currentChapter,
        };
        continue;
      }
    }

    // 7. Handle continuation or unnumbered new question after options completed
    if (current) {
      if (current.options.length === 0) {
        current.questionLines.push(text);
      } else {
        // Peek ahead: if we already have >= 3 options (e.g., A, B, C, D) and the NEXT line starts with "A.",
        // then THIS line is actually the start of the NEXT unnumbered question!
        const nextLine = contentLines[i + 1];
        const nextIsOptionA = nextLine ? /^(\*)?\s*\(?A\s*[\.\)\:]\s*/i.test(nextLine.text) : false;
        const next2Line = contentLines[i + 2];
        const next2IsOptionA = next2Line ? /^(\*)?\s*\(?A\s*[\.\)\:]\s*/i.test(next2Line.text) : false;

        if (
          current.options.length >= 3 &&
          (nextIsOptionA || (next2IsOptionA && !INLINE_ANSWER_REGEX.test(nextLine?.text || '')))
        ) {
          flushCurrent();
          current = {
            questionLines: [text],
            options: [],
            chapter: currentChapter,
          };
        } else {
          // Multi-line continuation of the last option
          const lastOpt = current.options[current.options.length - 1];
          lastOpt.text = `${lastOpt.text} ${text}`.replace(/\s+/g, ' ').trim();
          lastOpt.spans.push({ text: ' ' }, ...line.spans);
        }
      }
    } else {
      // No active question yet: accumulate into preambleBuffer (for unnumbered questions)
      // Look ahead to check if we're in cover page vs right before "A."
      preambleBuffer.push(text);
      if (preambleBuffer.length > 6) {
        preambleBuffer.shift();
      }
    }
  }

  flushCurrent();

  const counters = { inline: 0, style: 0, table: 0, missing: 0 };
  const questions: QuizQuestion[] = [];

  for (let idx = 0; idx < drafts.length; idx++) {
    const q = finalizeDraftQuestion(drafts[idx], idx + 1, answerMap, counters);
    if (q) questions.push(q);
  }

  return {
    title: meta.title,
    fileName: meta.fileName,
    fileType: meta.fileType,
    questions,
    rawTextPreview: cleanedLines
      .slice(0, 60)
      .map((l) => l.text)
      .join('\n'),
    stats: {
      totalPages: doc.totalPages,
      removedHeadersFooters,
      detectedByInline: counters.inline,
      detectedByStyle: counters.style,
      detectedByTable: counters.table,
      missingAnswers: counters.missing,
    },
  };
}

export function parsePlainText(
  rawText: string,
  title = 'Bộ đề từ văn bản',
  fileName = 'pasted-text.txt'
): ParseResult {
  const lines: ParsedLine[] = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => ({
      text: l,
      spans: [{ text: l }],
      pageNumber: 1,
    }));

  return parseExtractedDocument(
    { pages: [lines], totalPages: 1 },
    { title, fileName, fileType: 'text' }
  );
}

export function parseJsonQuiz(rawJson: string, fileName = 'quiz.json'): ParseResult {
  const parsed = JSON.parse(rawJson);
  const titleFromJson =
    !Array.isArray(parsed) && typeof parsed?.title === 'string'
      ? parsed.title
      : fileName.replace(/\.json$/i, '');

  const rawList: unknown[] = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.questions)
    ? parsed.questions
    : [];

  const questions: QuizQuestion[] = [];
  let missingAnswers = 0;

  rawList.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Record<string, unknown>;
    const qText = String(obj.question ?? obj.text ?? obj.prompt ?? '').trim();
    if (!qText) return;

    const rawOpts = obj.options ?? obj.choices ?? obj.answers;
    const options: QuizOption[] = [];

    if (Array.isArray(rawOpts)) {
      rawOpts.forEach((opt, oIdx) => {
        const letter = String.fromCharCode(65 + oIdx);
        if (typeof opt === 'string') {
          options.push({ id: letter, text: opt.trim() });
        } else if (opt && typeof opt === 'object') {
          const o = opt as Record<string, unknown>;
          options.push({
            id: String(o.id ?? o.label ?? letter).toUpperCase(),
            text: String(o.text ?? o.content ?? o.label ?? '').trim(),
          });
        }
      });
    } else if (rawOpts && typeof rawOpts === 'object') {
      Object.entries(rawOpts as Record<string, unknown>).forEach(([k, v]) => {
        options.push({ id: k.toUpperCase(), text: String(v ?? '').trim() });
      });
    }

    let correctId: string | null = null;
    const rawAns = obj.correctOptionId ?? obj.answer ?? obj.correct ?? obj.correctAnswer ?? obj.key;
    if (typeof rawAns === 'string' && rawAns.trim()) {
      const upper = rawAns.trim().toUpperCase();
      if (options.some((o) => o.id === upper)) {
        correctId = upper;
      } else {
        const byText = options.find((o) => o.text.toLowerCase() === rawAns.trim().toLowerCase());
        if (byText) correctId = byText.id;
      }
    } else if (typeof rawAns === 'number' && options[rawAns]) {
      correctId = options[rawAns].id;
    }

    if (!correctId) missingAnswers++;

    questions.push({
      id: generateId('q'),
      originalNumber: typeof obj.originalNumber === 'number' ? obj.originalNumber : idx + 1,
      question: qText,
      options,
      correctOptionId: correctId,
      chapter: typeof obj.chapter === 'string' ? obj.chapter : undefined,
      code: typeof obj.code === 'string' ? obj.code : undefined,
      explanation: typeof obj.explanation === 'string' ? obj.explanation : undefined,
      detectionSource: correctId ? 'json' : 'none',
      warnings: !correctId ? ['Chưa xác định được đáp án đúng'] : undefined,
    });
  });

  return {
    title: titleFromJson,
    fileName,
    fileType: 'json',
    questions,
    stats: {
      missingAnswers,
    },
  };
}

export interface ParseFileOptions {
  ocrEngine?: 'none' | 'tesseract' | 'gemini';
  geminiApiKey?: string;
  geminiModel?: string;
  pageRange?: { start: number; end: number };
}

export async function parseUploadedFile(
  file: File,
  options: ParseFileOptions = {},
  onProgress?: (p: ParseProgress) => void
): Promise<ParseResult> {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const cleanTitle = file.name.replace(/\.[^.]+$/, '');

  if (ext === 'json') {
    onProgress?.({ stage: 'Đang đọc file JSON...', percent: 40 });
    const text = await file.text();
    const res = parseJsonQuiz(text, file.name);
    onProgress?.({ stage: 'Hoàn tất!', percent: 100 });
    return res;
  }

  if (ext === 'txt' || ext === 'md') {
    onProgress?.({ stage: 'Đang phân tích file văn bản...', percent: 40 });
    const text = await file.text();
    const res = parsePlainText(text, cleanTitle, file.name);
    onProgress?.({ stage: 'Hoàn tất!', percent: 100 });
    return res;
  }

  if (ext === 'docx') {
    const doc = await extractDocxDocument(file, onProgress);
    onProgress?.({ stage: 'Đang chạy Smart Parser lọc câu hỏi & đáp án...', percent: 85 });
    const res = parseExtractedDocument(doc, {
      title: cleanTitle,
      fileName: file.name,
      fileType: 'docx',
    });
    onProgress?.({ stage: 'Hoàn tất!', percent: 100 });
    return res;
  }

  if (ext === 'pdf') {
    const doc = await extractPdfDocument(file, options, onProgress);
    onProgress?.({ stage: 'Đang chạy Smart Parser lọc câu hỏi & đáp án...', percent: 88 });
    const res = parseExtractedDocument(doc, {
      title: cleanTitle,
      fileName: file.name,
      fileType: 'pdf',
    });
    onProgress?.({ stage: 'Hoàn tất!', percent: 100 });
    return res;
  }

  if (['png', 'jpg', 'jpeg', 'webp', 'bmp'].includes(ext)) {
    const doc = await extractImageDocument(
      file,
      {
        useGemini: options.ocrEngine === 'gemini',
        geminiApiKey: options.geminiApiKey,
        geminiModel: options.geminiModel,
      },
      onProgress
    );
    onProgress?.({ stage: 'Đang chạy Smart Parser trích xuất câu hỏi...', percent: 92 });
    const res = parseExtractedDocument(doc, {
      title: cleanTitle,
      fileName: file.name,
      fileType: 'image',
    });
    onProgress?.({ stage: 'Hoàn tất!', percent: 100 });
    return res;
  }

  throw new Error(`Định dạng file .${ext} chưa được hỗ trợ. Vui lòng chọn PDF, Word (.docx), Ảnh hoặc TXT/JSON.`);
}
