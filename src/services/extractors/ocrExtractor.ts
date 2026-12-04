import { createWorker } from 'tesseract.js';
import { ParseProgress } from '../../types/quiz';
import { DEFAULT_GEMINI_MODEL } from '../StorageService';
import { ExtractedDocument, ParsedLine } from './types';

const FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-3-flash-preview',
];

const RETRY_DELAYS_MS = [2000, 5000, 9000];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function fileToBase64(file: Blob): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      resolve({ base64, mimeType: file.type || 'image/png' });
    };
    reader.onerror = () => reject(new Error('Không thể đọc dữ liệu ảnh'));
    reader.readAsDataURL(file);
  });
}

function textToLines(text: string, pageNumber = 1): ParsedLine[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => ({
      text: line,
      spans: [{ text: line }],
      pageNumber,
    }));
}

function normalizeModelId(model?: string): string {
  const clean = (model || DEFAULT_GEMINI_MODEL).trim().replace(/^models\//i, '');
  return clean || DEFAULT_GEMINI_MODEL;
}

function extractTextFromInteractionsResponse(data: Record<string, unknown>): string {
  if (typeof data.output_text === 'string' && data.output_text.trim()) {
    return data.output_text;
  }

  const collected: string[] = [];

  // Format 1: outputs: [{ type: 'text', text: '...' }]
  if (Array.isArray(data.outputs)) {
    for (const out of data.outputs) {
      if (out && typeof out === 'object') {
        const obj = out as Record<string, unknown>;
        if (typeof obj.text === 'string' && obj.type !== 'thought') {
          collected.push(obj.text);
        }
      }
    }
  }

  // Format 2: steps: [{ type: 'model_output', content: [{ type: 'text', text: '...' }] }]
  if (collected.length === 0 && Array.isArray(data.steps)) {
    for (const step of data.steps) {
      if (!step || typeof step !== 'object') continue;
      const stepObj = step as Record<string, unknown>;
      if (stepObj.type === 'thought') continue;
      if (Array.isArray(stepObj.content)) {
        for (const block of stepObj.content) {
          if (block && typeof block === 'object') {
            const b = block as Record<string, unknown>;
            if (typeof b.text === 'string' && b.type !== 'thought') {
              collected.push(b.text);
            }
          }
        }
      } else if (typeof stepObj.text === 'string') {
        collected.push(stepObj.text);
      }
    }
  }

  // Format 3: legacy candidates fallback
  if (collected.length === 0 && Array.isArray(data.candidates)) {
    const first = data.candidates[0] as { content?: { parts?: Array<{ text?: string }> } } | undefined;
    const text = first?.content?.parts?.map((p) => p.text || '').join('\n') || '';
    if (text) collected.push(text);
  }

  return collected.join('\n').trim();
}

async function parseErrorMessage(res: Response): Promise<string> {
  let errMsg = `Lỗi Gemini API (${res.status})`;
  try {
    const errJson = await res.json();
    if (errJson?.error?.message) {
      errMsg = errJson.error.message;
    } else if (typeof errJson?.message === 'string') {
      errMsg = errJson.message;
    }
  } catch {
    // ignore JSON parse errors
  }
  return errMsg;
}

class GeminiApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function isTransientOverloadError(status: number, message: string): boolean {
  if ([429, 500, 502, 503, 504].includes(status)) return true;
  return /(high demand|overloaded|unavailable|temporarily|try again later|rate limit|resource exhausted|quota)/i.test(
    message
  );
}

function isAuthError(status: number, message: string): boolean {
  if (status === 401 || status === 403) return true;
  return /(api key not valid|invalid api key|permission denied|unauthenticated)/i.test(message);
}

/**
 * Single attempt to call Gemini via Interactions API (`POST /v1beta/interactions`),
 * falling back to `:generateContent` ONLY on endpoint/payload incompatibility (not 401/403/429/503).
 */
async function callGeminiSingleAttempt(params: {
  apiKey: string;
  model: string;
  prompt: string;
  images?: Array<{ base64: string; mimeType: string }>;
}): Promise<string> {
  const apiKey = params.apiKey.trim();
  const model = normalizeModelId(params.model);

  const inputParts: Array<Record<string, unknown>> = [{ type: 'text', text: params.prompt }];
  if (params.images && params.images.length > 0) {
    for (const img of params.images) {
      inputParts.push({
        type: 'image',
        data: img.base64,
        mime_type: img.mimeType,
      });
    }
  }

  const interactionsRes = await fetch(
    'https://generativelanguage.googleapis.com/v1beta/interactions',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        model,
        store: false,
        input: inputParts,
        generation_config: {
          temperature: 0.1,
        },
      }),
    }
  );

  if (interactionsRes.ok) {
    const data = (await interactionsRes.json()) as Record<string, unknown>;
    return extractTextFromInteractionsResponse(data);
  }

  const interactionsErr = await parseErrorMessage(interactionsRes);

  // Do not hit legacy endpoint if auth failed or server is overloaded / rate limited
  if (
    isAuthError(interactionsRes.status, interactionsErr) ||
    isTransientOverloadError(interactionsRes.status, interactionsErr)
  ) {
    throw new GeminiApiError(interactionsErr, interactionsRes.status);
  }

  // Fallback to standard generateContent endpoint with x-goog-api-key header
  const legacyParts: Array<Record<string, unknown>> = [{ text: params.prompt }];
  if (params.images && params.images.length > 0) {
    for (const img of params.images) {
      legacyParts.push({
        inline_data: {
          mime_type: img.mimeType,
          data: img.base64,
        },
      });
    }
  }

  const fallbackRes = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        contents: [{ parts: legacyParts }],
        generationConfig: {
          temperature: 0.1,
        },
      }),
    }
  );

  if (!fallbackRes.ok) {
    const fallbackErr = await parseErrorMessage(fallbackRes);
    throw new GeminiApiError(fallbackErr || interactionsErr, fallbackRes.status);
  }

  const fallbackData = (await fallbackRes.json()) as Record<string, unknown>;
  return extractTextFromInteractionsResponse(fallbackData);
}

/**
 * Call Gemini with automatic retry (exponential backoff) on 503/429 high-demand spikes
 * and automatic rotation to backup models if the primary model remains overloaded.
 */
async function callGeminiResilient(params: {
  apiKey: string;
  model: string;
  prompt: string;
  images?: Array<{ base64: string; mimeType: string }>;
  onStatus?: (detail: string) => void;
  allowModelFallback?: boolean;
}): Promise<{ text: string; modelUsed: string }> {
  const primary = normalizeModelId(params.model);
  const candidateModels =
    params.allowModelFallback !== false
      ? Array.from(new Set([primary, ...FALLBACK_MODELS]))
      : [primary];

  let lastError: GeminiApiError | Error | null = null;
  let sawOverload = false;

  for (let mIdx = 0; mIdx < candidateModels.length; mIdx++) {
    const currentModel = candidateModels[mIdx];

    if (mIdx > 0) {
      params.onStatus?.(
        `Model ${candidateModels[mIdx - 1]} đang quá tải, tự động chuyển sang ${currentModel}...`
      );
    }

    // Fewer retries on secondary fallback models to stay snappy
    const maxRetries = mIdx === 0 ? RETRY_DELAYS_MS.length : 1;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const text = await callGeminiSingleAttempt({
          apiKey: params.apiKey,
          model: currentModel,
          prompt: params.prompt,
          images: params.images,
        });
        return { text, modelUsed: currentModel };
      } catch (err) {
        const apiErr =
          err instanceof GeminiApiError
            ? err
            : new GeminiApiError(err instanceof Error ? err.message : String(err), 0);
        lastError = apiErr;

        // Invalid API key -> fail immediately
        if (isAuthError(apiErr.status, apiErr.message)) {
          throw new Error(`API Key không hợp lệ hoặc không có quyền truy cập: ${apiErr.message}`);
        }

        const isOverload = isTransientOverloadError(apiErr.status, apiErr.message);
        if (isOverload) {
          sawOverload = true;
          if (attempt < maxRetries) {
            const delayMs = RETRY_DELAYS_MS[attempt] ?? 5000;
            params.onStatus?.(
              `Máy chủ ${currentModel} đang cao tải tạm thời, tự động thử lại sau ${Math.round(
                delayMs / 1000
              )} giây (lần ${attempt + 1}/${maxRetries})...`
            );
            await sleep(delayMs);
            continue;
          }
          // Exhausted retries for this model -> rotate to next fallback model
          break;
        }

        // Model not found / deprecated -> rotate to next fallback model immediately
        if (apiErr.status === 404 || /no longer available|not found/i.test(apiErr.message)) {
          break;
        }

        // Other non-retryable error
        throw apiErr;
      }
    }
  }

  if (sawOverload) {
    throw new Error(
      `Các máy chủ Gemini (${candidateModels.join(', ')}) hiện đang cao tải tạm thời từ phía Google. Bạn vui lòng đợi 15–30 giây rồi bấm thử lại, hoặc chọn công cụ Tesseract.js OCR (Offline) để đọc ngay không phụ thuộc máy chủ.`
    );
  }

  throw lastError || new Error('Không thể gọi Gemini API.');
}

export async function testGeminiApiKey(
  apiKey: string,
  model = DEFAULT_GEMINI_MODEL
): Promise<{ ok: boolean; message: string; modelUsed: string }> {
  const cleanKey = apiKey.trim();
  const cleanModel = normalizeModelId(model);
  if (!cleanKey) {
    return { ok: false, message: 'Vui lòng nhập API Key trước khi kiểm tra.', modelUsed: cleanModel };
  }

  try {
    const { text, modelUsed } = await callGeminiResilient({
      apiKey: cleanKey,
      model: cleanModel,
      prompt: 'Trả lời ngắn gọn đúng 1 chữ: OK',
      allowModelFallback: true,
    });
    const fallbackNote =
      modelUsed !== cleanModel
        ? ` (Model ${cleanModel} đang cao tải, đã tự chuyển mượt sang ${modelUsed})`
        : '';
    return {
      ok: true,
      message: `Kết nối thành công với ${modelUsed}! (${text.slice(0, 30) || 'OK'})${fallbackNote}`,
      modelUsed,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Không thể kết nối tới Gemini API.',
      modelUsed: cleanModel,
    };
  }
}

export async function extractImageWithTesseract(
  imageSource: Blob | string,
  onProgress?: (p: ParseProgress) => void,
  pageNumber = 1,
  totalPages = 1
): Promise<ParsedLine[]> {
  onProgress?.({
    stage:
      totalPages > 1
        ? `Đang OCR trang ${pageNumber}/${totalPages} bằng Tesseract (Tiếng Việt)...`
        : 'Đang nhận diện văn bản (OCR tiếng Việt)...',
    percent: 15,
    detail: 'Lần đầu tải bộ ngôn ngữ tiếng Việt có thể mất vài giây',
  });

  const worker = await createWorker('vie+eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        const base = ((pageNumber - 1) / totalPages) * 80;
        const step = (m.progress * 80) / totalPages;
        onProgress?.({
          stage:
            totalPages > 1
              ? `OCR trang ${pageNumber}/${totalPages}: ${Math.round(m.progress * 100)}%`
              : `Đang nhận diện chữ viết: ${Math.round(m.progress * 100)}%`,
          percent: Math.min(92, Math.round(10 + base + step)),
        });
      }
    },
  });

  try {
    const {
      data: { text },
    } = await worker.recognize(imageSource);
    return textToLines(text, pageNumber);
  } finally {
    await worker.terminate();
  }
}

export async function extractImagesWithGemini(
  images: Array<{ base64: string; mimeType: string }>,
  apiKey: string,
  model = DEFAULT_GEMINI_MODEL,
  onProgress?: (p: ParseProgress) => void
): Promise<ExtractedDocument> {
  const pages: ParsedLine[][] = [];
  const batchSize = 3; // Process up to 3 page images per Gemini request
  let activeModel = normalizeModelId(model);

  const prompt = [
    'Hãy trích xuất TOÀN BỘ các câu hỏi trắc nghiệm từ hình ảnh này sang văn bản thuần tiếng Việt chuẩn xác.',
    'Yêu cầu bắt buộc:',
    '1. Giữ nguyên nội dung câu hỏi và các phương án A., B., C., D. theo định dạng rõ ràng:',
    'Câu 1: <nội dung câu hỏi>',
    'A. <phương án A>',
    'B. <phương án B>',
    'C. <phương án C>',
    'D. <phương án D>',
    '2. Nếu trong ảnh có đáp án được đánh dấu (in đậm, tô màu khác, highlight vàng/xanh, gạch chân, khoanh tròn, tích V hoặc ghi đáp án bên dưới), hãy ghi thêm một dòng ngay sau câu đó theo đúng định dạng: ANSWER: A (hoặc B/C/D).',
    '3. Bỏ qua số trang, header/footer lặp lại, watermark.',
    '4. Chỉ trả về văn bản câu hỏi, không thêm lời giải thích mở đầu hay kết thúc.',
  ].join('\n');

  for (let i = 0; i < images.length; i += batchSize) {
    const batch = images.slice(i, i + batchSize);
    const pct = Math.round(15 + (i / images.length) * 70);
    const rangeLabel = `${i + 1}–${Math.min(i + batchSize, images.length)}/${images.length}`;

    onProgress?.({
      stage: `Gemini (${activeModel}) đang đọc ảnh ${rangeLabel}...`,
      percent: pct,
    });

    const { text, modelUsed } = await callGeminiResilient({
      apiKey,
      model: activeModel,
      prompt,
      images: batch,
      allowModelFallback: true,
      onStatus: (detail) => {
        onProgress?.({
          stage: `Gemini đang đọc ảnh ${rangeLabel}...`,
          percent: pct,
          detail,
        });
      },
    });

    // Stick with whichever model succeeded cleanly for subsequent batches
    activeModel = modelUsed;
    pages.push(textToLines(text, Math.floor(i / batchSize) + 1));

    // Gentle pacing between batches to reduce rate-limit / burst spikes
    if (i + batchSize < images.length) {
      await sleep(600);
    }
  }

  return {
    pages,
    totalPages: pages.length,
    isLikelyScanned: true,
  };
}

export async function extractImageDocument(
  file: File,
  options: {
    useGemini?: boolean;
    geminiApiKey?: string;
    geminiModel?: string;
  },
  onProgress?: (p: ParseProgress) => void
): Promise<ExtractedDocument> {
  if (options.useGemini && options.geminiApiKey?.trim()) {
    onProgress?.({ stage: 'Đang chuẩn bị ảnh gửi tới Gemini Interactions API...', percent: 10 });
    const img = await fileToBase64(file);
    return extractImagesWithGemini(
      [img],
      options.geminiApiKey.trim(),
      options.geminiModel || DEFAULT_GEMINI_MODEL,
      onProgress
    );
  }

  const lines = await extractImageWithTesseract(file, onProgress, 1, 1);
  return {
    pages: [lines],
    totalPages: 1,
    isLikelyScanned: true,
  };
}
