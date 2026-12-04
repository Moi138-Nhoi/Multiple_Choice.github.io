import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  ClipboardPaste,
  FileImage,
  FileJson,
  FileSpreadsheet,
  FileText,
  Loader2,
  Settings,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import { AppSettings, ParseProgress, ParseResult } from '../types/quiz';
import { inspectPdfFile, PdfInspection } from '../services/extractors/pdfExtractor';
import { parseJsonQuiz, parsePlainText, parseUploadedFile } from '../services/QuizParser';

interface FileUploaderProps {
  settings: AppSettings;
  onParsed: (result: ParseResult) => void;
  onTrySample: () => void;
  onOpenSettings: () => void;
}

const ACCEPTED_EXTENSIONS = '.docx,.pdf,.png,.jpg,.jpeg,.webp,.txt,.json';

export const FileUploader: React.FC<FileUploaderProps> = ({
  settings,
  onParsed,
  onTrySample,
  onOpenSettings,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [activeTab, setActiveTab] = useState<'file' | 'paste'>('file');
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<ParseProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Scanned PDF interactive prompt state
  const [pendingScannedPdf, setPendingScannedPdf] = useState<{
    file: File;
    info: PdfInspection;
  } | null>(null);
  const [ocrEngine, setOcrEngine] = useState<'gemini' | 'tesseract'>(
    settings.geminiApiKey ? 'gemini' : 'tesseract'
  );
  const [pageStart, setPageStart] = useState<number>(1);
  const [pageEnd, setPageEnd] = useState<number>(10);

  // Image OCR preference
  const [useAiForImages, setUseAiForImages] = useState<boolean>(Boolean(settings.geminiApiKey));

  // Paste text / JSON state
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteContent, setPasteContent] = useState('');

  const handleFileSelection = async (file: File) => {
    setError(null);
    setPendingScannedPdf(null);
    const ext = file.name.split('.').pop()?.toLowerCase() || '';

    try {
      if (ext === 'pdf') {
        setIsProcessing(true);
        setProgress({ stage: 'Đang kiểm tra cấu trúc file PDF...', percent: 10 });
        const info = await inspectPdfFile(file);

        if (info.isMostlyScanned) {
          const firstScanned = info.scannedPageNumbers[0] ?? 1;
          const lastScanned = info.scannedPageNumbers[info.scannedPageNumbers.length - 1] ?? info.totalPages;
          setPageStart(firstScanned);
          setPageEnd(lastScanned);
          setOcrEngine(settings.geminiApiKey ? 'gemini' : 'tesseract');
          setPendingScannedPdf({ file, info });
          setIsProcessing(false);
          setProgress(null);
          return;
        }
      }

      await runParseFile(file, {
        ocrEngine:
          ['png', 'jpg', 'jpeg', 'webp'].includes(ext) && useAiForImages && settings.geminiApiKey
            ? 'gemini'
            : ['png', 'jpg', 'jpeg', 'webp'].includes(ext)
            ? 'tesseract'
            : 'none',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đã xảy ra lỗi khi đọc file.');
      setIsProcessing(false);
      setProgress(null);
    }
  };

  const runParseFile = async (
    file: File,
    extra: {
      ocrEngine?: 'none' | 'tesseract' | 'gemini';
      pageRange?: { start: number; end: number };
    }
  ) => {
    setError(null);
    setIsProcessing(true);
    setProgress({ stage: 'Đang khởi chạy Smart Parser...', percent: 5 });

    try {
      const result = await parseUploadedFile(
        file,
        {
          ocrEngine: extra.ocrEngine,
          geminiApiKey: settings.geminiApiKey,
          geminiModel: settings.geminiModel,
          pageRange: extra.pageRange,
        },
        (p) => setProgress(p)
      );

      if (result.questions.length === 0) {
        setError(
          'Không trích xuất được câu hỏi trắc nghiệm nào từ file này. Hãy kiểm tra xem file có bị scan ảnh hay cấu trúc đặc biệt không, hoặc thử dán văn bản trực tiếp.'
        );
        return;
      }

      setPendingScannedPdf(null);
      onParsed(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể phân tích file.');
    } finally {
      setIsProcessing(false);
      setProgress(null);
    }
  };

  const handleRunScannedPdf = async () => {
    if (!pendingScannedPdf) return;
    if (ocrEngine === 'gemini' && !settings.geminiApiKey.trim()) {
      setError('Vui lòng nhập Gemini API Key trong phần Cài đặt trước khi dùng AI đọc PDF scan.');
      return;
    }

    const start = Math.max(1, Math.min(pageStart, pendingScannedPdf.info.totalPages));
    const end = Math.max(start, Math.min(pageEnd, pendingScannedPdf.info.totalPages));

    await runParseFile(pendingScannedPdf.file, {
      ocrEngine,
      pageRange: { start, end },
    });
  };

  const handlePasteSubmit = () => {
    setError(null);
    const trimmed = pasteContent.trim();
    if (!trimmed) {
      setError('Vui lòng dán nội dung đề cương hoặc dữ liệu JSON.');
      return;
    }

    try {
      const title = pasteTitle.trim() || 'Bộ đề nhập trực tiếp';
      let result: ParseResult;
      if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        result = parseJsonQuiz(trimmed, `${title}.json`);
        if (pasteTitle.trim()) result.title = pasteTitle.trim();
      } else {
        result = parsePlainText(trimmed, title, `${title}.txt`);
      }

      if (result.questions.length === 0) {
        setError(
          'Không tìm thấy câu hỏi hợp lệ. Mỗi câu cần có ít nhất 2 phương án dạng A., B., C., D.'
        );
        return;
      }

      onParsed(result);
    } catch (err) {
      setError(
        err instanceof Error ? `Lỗi định dạng: ${err.message}` : 'Không thể đọc nội dung đã dán.'
      );
    }
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleFileSelection(file);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header Hero */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-semibold mb-2">
              <Sparkles className="w-3.5 h-3.5" />
              Smart Parser v2 — Nhận diện 4 kiểu đáp án
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
              Tải lên đề cương & tạo bài thi thông minh
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              Hỗ trợ tự động lọc đáp án theo dòng <code className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">ANSWER:</code>, chữ in đậm/tô màu/highlight, bảng đáp án cuối file và OCR ảnh.
            </p>
          </div>
          <button
            type="button"
            onClick={onTrySample}
            className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold text-sm border border-blue-200 transition cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            Dùng thử ngay (5 câu mẫu)
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="flex gap-2 p-1 bg-slate-100 rounded-xl w-fit mb-5">
          <button
            type="button"
            onClick={() => {
              setActiveTab('file');
              setError(null);
            }}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition cursor-pointer ${
              activeTab === 'file'
                ? 'bg-white text-blue-600 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <UploadCloud className="w-4 h-4" />
            Tải file từ máy
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('paste');
              setError(null);
            }}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition cursor-pointer ${
              activeTab === 'paste'
                ? 'bg-white text-blue-600 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ClipboardPaste className="w-4 h-4" />
            Dán văn bản / JSON
          </button>
        </div>

        {/* File Upload Tab */}
        {activeTab === 'file' && (
          <div className="space-y-4">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={onDrop}
              onClick={() => !isProcessing && fileInputRef.current?.click()}
              className={`relative border-2 border-dashed rounded-2xl p-8 sm:p-10 text-center transition cursor-pointer ${
                isDragging
                  ? 'border-blue-500 bg-blue-50/70'
                  : 'border-slate-300 hover:border-blue-400 hover:bg-slate-50/70'
              } ${isProcessing ? 'pointer-events-none opacity-70' : ''}`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept={ACCEPTED_EXTENSIONS}
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleFileSelection(file);
                  e.target.value = '';
                }}
              />

              <div className="w-14 h-14 mx-auto rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mb-4">
                {isProcessing ? (
                  <Loader2 className="w-7 h-7 animate-spin" />
                ) : (
                  <UploadCloud className="w-7 h-7" />
                )}
              </div>

              <p className="text-base font-semibold text-slate-800">
                Kéo thả file đề cương vào đây hoặc{' '}
                <span className="text-blue-600 underline underline-offset-2">chọn từ máy</span>
              </p>
              <p className="text-xs sm:text-sm text-slate-500 mt-1.5">
                Chọn file từ máy của bạn (Ưu tiên file .docx)
              </p>

              {/* Supported format badges */}
              <div className="flex flex-wrap items-center justify-center gap-2 mt-5">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-blue-50 text-blue-700 text-xs font-medium border border-blue-100">
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Word (.docx)
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-red-50 text-red-700 text-xs font-medium border border-red-100">
                  <FileText className="w-3.5 h-3.5" /> PDF (.pdf)
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-50 text-amber-700 text-xs font-medium border border-amber-100">
                  <FileImage className="w-3.5 h-3.5" /> Ảnh OCR (.png, .jpg)
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-medium border border-emerald-100">
                  <FileJson className="w-3.5 h-3.5" /> Text / JSON
                </span>
              </div>
            </div>

            {/* Image OCR toggle */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm">
              <div className="flex items-center gap-2.5">
                <input
                  id="use-ai-ocr"
                  type="checkbox"
                  checked={useAiForImages && Boolean(settings.geminiApiKey)}
                  disabled={!settings.geminiApiKey}
                  onChange={(e) => setUseAiForImages(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <label htmlFor="use-ai-ocr" className="text-slate-700 font-medium">
                  Dùng Gemini Vision AI khi đọc file ảnh chụp
                </label>
                {!settings.geminiApiKey && (
                  <span className="text-xs text-slate-400">(Mặc định dùng Tesseract OCR offline)</span>
                )}
              </div>
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
                {settings.geminiApiKey ? 'Đã có Gemini API Key' : 'Cấu hình Gemini API Key'}
              </button>
            </div>

            {/* Scanned PDF Panel */}
            {pendingScannedPdf && !isProcessing && (
              <div className="p-5 rounded-2xl bg-amber-50/80 border border-amber-200 space-y-4 animate-fade-in">
                <div className="flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="font-bold text-slate-900">
                      Phát hiện PDF dạng ảnh scan: {pendingScannedPdf.file.name}
                    </h3>
                    <p className="text-sm text-slate-600 mt-1">
                      File có <strong>{pendingScannedPdf.info.totalPages} trang</strong>, trong đó{' '}
                      <strong>{pendingScannedPdf.info.scannedPageNumbers.length} trang</strong> không có lớp văn bản (được lưu dạng hình ảnh). Chọn công cụ OCR và khoảng trang để trích xuất:
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <label
                    className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition ${
                      ocrEngine === 'gemini'
                        ? 'bg-white border-blue-500 ring-2 ring-blue-100'
                        : 'bg-white/70 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="pdfOcrEngine"
                      checked={ocrEngine === 'gemini'}
                      onChange={() => setOcrEngine('gemini')}
                      className="mt-1 text-blue-600"
                    />
                    <div className="text-sm">
                      <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                        Gemini Vision AI
                        <span className="text-[11px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 font-semibold">
                          Khuyên dùng
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Độ chính xác cao với tiếng Việt, tự nhận diện đáp án in đậm/highlight trong ảnh.
                      </p>
                      {!settings.geminiApiKey && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            onOpenSettings();
                          }}
                          className="mt-1.5 text-xs font-semibold text-blue-600 underline cursor-pointer"
                        >
                          + Nhập Gemini API Key ngay
                        </button>
                      )}
                    </div>
                  </label>

                  <label
                    className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition ${
                      ocrEngine === 'tesseract'
                        ? 'bg-white border-blue-500 ring-2 ring-blue-100'
                        : 'bg-white/70 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="pdfOcrEngine"
                      checked={ocrEngine === 'tesseract'}
                      onChange={() => setOcrEngine('tesseract')}
                      className="mt-1 text-blue-600"
                    />
                    <div className="text-sm">
                      <div className="font-semibold text-slate-900">Tesseract.js OCR (Offline)</div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Miễn phí, chạy trực tiếp trên máy không cần API Key (tốc độ chậm hơn với file nhiều trang).
                      </p>
                    </div>
                  </label>
                </div>

                {/* Page range selector */}
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <div className="flex items-center gap-2 text-sm">
                    <span className="font-medium text-slate-700">Khoảng trang:</span>
                    <input
                      type="number"
                      min={1}
                      max={pendingScannedPdf.info.totalPages}
                      value={pageStart}
                      onChange={(e) => setPageStart(Number(e.target.value) || 1)}
                      className="w-20 px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-center font-medium"
                    />
                    <span className="text-slate-400">→</span>
                    <input
                      type="number"
                      min={1}
                      max={pendingScannedPdf.info.totalPages}
                      value={pageEnd}
                      onChange={(e) => setPageEnd(Number(e.target.value) || 1)}
                      className="w-20 px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-center font-medium"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const first = pendingScannedPdf.info.scannedPageNumbers[0] ?? 1;
                      setPageStart(first);
                      setPageEnd(Math.min(first + 4, pendingScannedPdf.info.totalPages));
                    }}
                    className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    Thử nhanh 5 trang đầu
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const first = pendingScannedPdf.info.scannedPageNumbers[0] ?? 1;
                      setPageStart(first);
                      setPageEnd(pendingScannedPdf.info.totalPages);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    Toàn bộ ({pendingScannedPdf.info.scannedPageNumbers.length} trang)
                  </button>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setPendingScannedPdf(null)}
                    className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-200/70 transition cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRunScannedPdf()}
                    className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-xs transition cursor-pointer"
                  >
                    Bắt đầu OCR ({Math.max(1, pageEnd - pageStart + 1)} trang)
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Paste Text / JSON Tab */}
        {activeTab === 'paste' && (
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                Tên bộ đề
              </label>
              <input
                type="text"
                value={pasteTitle}
                onChange={(e) => setPasteTitle(e.target.value)}
                placeholder="Ví dụ: Đề cương ôn thi cuối kỳ TTHCM"
                className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                Nội dung câu hỏi (Văn bản thuần hoặc JSON)
              </label>
              <textarea
                rows={9}
                value={pasteContent}
                onChange={(e) => setPasteContent(e.target.value)}
                placeholder={`Ví dụ:\nCâu 1 (C1-THI-01): Nội dung câu hỏi thứ nhất?\nA. Đáp án A\nB. Đáp án B\nC. Đáp án C\nD. Cả ba phương án kia đều đúng\nANSWER: A\n\nHoặc dán danh sách bảng đáp án ở cuối: 1A 2B 3C...`}
                className="w-full px-3.5 py-3 bg-white border border-slate-300 rounded-xl text-sm font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handlePasteSubmit}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm shadow-xs transition cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                Phân tích & Xem trước
              </button>
            </div>
          </div>
        )}

        {/* Progress Bar */}
        {isProcessing && progress && (
          <div className="mt-5 p-4 rounded-xl bg-blue-50 border border-blue-200 space-y-2 animate-fade-in">
            <div className="flex items-center justify-between text-sm">
              <span className="font-semibold text-blue-900 flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                {progress.stage}
              </span>
              <span className="font-bold text-blue-700">{progress.percent}%</span>
            </div>
            <div className="w-full h-2 bg-blue-200/70 rounded-full overflow-hidden">
              <div
                className="h-full bg-blue-600 rounded-full transition-all duration-300"
                style={{ width: `${Math.max(4, progress.percent)}%` }}
              />
            </div>
            {progress.detail && <p className="text-xs text-blue-700/80">{progress.detail}</p>}
          </div>
        )}

        {/* Error banner */}
        {error && (
          <div className="mt-4 p-4 rounded-xl bg-red-50 border border-red-200 flex items-start gap-3 text-sm text-red-700 animate-fade-in">
            <AlertCircle className="w-5 h-5 shrink-0 text-red-600 mt-0.5" />
            <div className="leading-relaxed">{error}</div>
          </div>
        )}
      </div>
    </div>
  );
};
