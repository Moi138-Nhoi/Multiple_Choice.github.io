import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { AnswerDetectionSource, ParseResult, QuizQuestion } from '../types/quiz';
import { generateId } from '../utils/quizHelpers';

interface PreviewEditorProps {
  initialData: ParseResult;
  isEditingExisting?: boolean;
  onSave: (title: string, questions: QuizQuestion[], stats?: ParseResult['stats']) => void;
  onCancel: () => void;
}

const DETECTION_LABELS: Record<AnswerDetectionSource, { label: string; color: string }> = {
  'inline-label': { label: 'Dòng ANSWER/Đáp án', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  'visual-style': { label: 'Định dạng đậm/màu', color: 'bg-purple-50 text-purple-700 border-purple-200' },
  'answer-table': { label: 'Bảng đáp án cuối', color: 'bg-teal-50 text-teal-700 border-teal-200' },
  manual: { label: 'Đã chỉnh tay', color: 'bg-slate-100 text-slate-700 border-slate-200' },
  json: { label: 'Từ JSON', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  'ai-ocr': { label: 'Gemini OCR', color: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  none: { label: 'Chưa có đáp án', color: 'bg-amber-50 text-amber-700 border-amber-200' },
};

const PAGE_SIZE = 20;

export const PreviewEditor: React.FC<PreviewEditorProps> = ({
  initialData,
  isEditingExisting = false,
  onSave,
  onCancel,
}) => {
  const [title, setTitle] = useState(initialData.title);
  const [questions, setQuestions] = useState<QuizQuestion[]>(initialData.questions);
  const [filterMode, setFilterMode] = useState<'all' | 'warnings'>('all');
  const [chapterFilter, setChapterFilter] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);

  const recomputeWarnings = (q: QuizQuestion): QuizQuestion => {
    const warnings: string[] = [];
    if (!q.correctOptionId || !q.options.some((o) => o.id === q.correctOptionId)) {
      warnings.push('Chưa chọn đáp án đúng');
    }
    if (q.options.length < 2) {
      warnings.push('Cần ít nhất 2 phương án trả lời');
    }
    if (q.question.trim().length < 5) {
      warnings.push('Nội dung câu hỏi quá ngắn');
    }
    return {
      ...q,
      warnings: warnings.length > 0 ? warnings : undefined,
    };
  };

  const chapters = useMemo(() => {
    const set = new Set<string>();
    questions.forEach((q) => {
      if (q.chapter) set.add(q.chapter);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
  }, [questions]);

  const warningCount = useMemo(
    () => questions.filter((q) => !q.correctOptionId || (q.warnings && q.warnings.length > 0)).length,
    [questions]
  );

  const validCount = questions.length - warningCount;

  const filteredQuestions = useMemo(() => {
    const qLower = searchTerm.trim().toLowerCase();
    return questions.filter((q) => {
      if (filterMode === 'warnings') {
        const hasIssue = !q.correctOptionId || (q.warnings && q.warnings.length > 0);
        if (!hasIssue) return false;
      }
      if (chapterFilter !== 'ALL' && (q.chapter || '') !== chapterFilter) {
        return false;
      }
      if (qLower) {
        const hay = `${q.question} ${q.chapter || ''} ${q.code || ''} ${q.options
          .map((o) => o.text)
          .join(' ')}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });
  }, [questions, filterMode, chapterFilter, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filteredQuestions.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filteredQuestions.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const updateQuestion = (id: string, updater: (q: QuizQuestion) => QuizQuestion) => {
    setQuestions((prev) =>
      prev.map((q) => (q.id === id ? recomputeWarnings(updater(q)) : q))
    );
  };

  const deleteQuestion = (id: string) => {
    setQuestions((prev) => prev.filter((q) => q.id !== id));
  };

  const addNewQuestion = () => {
    const newQ: QuizQuestion = {
      id: generateId('q'),
      originalNumber: questions.length + 1,
      question: '',
      options: [
        { id: 'A', text: '' },
        { id: 'B', text: '' },
        { id: 'C', text: '' },
        { id: 'D', text: '' },
      ],
      correctOptionId: 'A',
      detectionSource: 'manual',
      warnings: ['Nội dung câu hỏi quá ngắn'],
    };
    setQuestions((prev) => [newQ, ...prev]);
    setFilterMode('all');
    setPage(1);
  };

  const fillMissingWithA = () => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (!q.correctOptionId && q.options.length > 0) {
          return recomputeWarnings({
            ...q,
            correctOptionId: q.options[0].id,
            detectionSource: 'manual',
          });
        }
        return q;
      })
    );
  };

  const handleSaveClick = () => {
    const cleanTitle = title.trim() || 'Bộ đề trắc nghiệm mới';
    const cleanedQuestions = questions.filter((q) => q.question.trim() && q.options.length >= 2);
    if (cleanedQuestions.length === 0) return;
    onSave(cleanTitle, cleanedQuestions, {
      ...initialData.stats,
      missingAnswers: cleanedQuestions.filter((q) => !q.correctOptionId).length,
    });
  };

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Top Sticky Summary & Action Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex-1 min-w-0">
            <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              {isEditingExisting ? 'Chỉnh sửa bộ đề' : 'Xem trước & Sửa nhanh trước khi lưu'}
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 w-full text-lg sm:text-xl font-bold text-slate-900 bg-slate-50 hover:bg-slate-100/70 focus:bg-white border border-slate-200 focus:border-blue-500 rounded-xl px-3.5 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-sm font-semibold transition cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={handleSaveClick}
              disabled={questions.length === 0}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold shadow-xs transition cursor-pointer"
            >
              <Save className="w-4 h-4" />
              Lưu vào thư viện ({questions.length} câu)
            </button>
          </div>
        </div>

        {/* Stat pills */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            <div className="text-xs text-slate-500 font-medium">Tổng câu trích xuất</div>
            <div className="text-xl font-bold text-slate-900 mt-0.5">{questions.length}</div>
          </div>
          <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80">
            <div className="text-xs text-emerald-700 font-medium flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> Hợp lệ & có đáp án
            </div>
            <div className="text-xl font-bold text-emerald-700 mt-0.5">{validCount}</div>
          </div>
          <div
            className={`p-3 rounded-xl border ${
              warningCount > 0
                ? 'bg-amber-50/80 border-amber-200'
                : 'bg-slate-50 border-slate-200/80'
            }`}
          >
            <div
              className={`text-xs font-medium flex items-center gap-1 ${
                warningCount > 0 ? 'text-amber-700' : 'text-slate-500'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" /> Cần kiểm tra / thiếu ĐA
            </div>
            <div
              className={`text-xl font-bold mt-0.5 ${
                warningCount > 0 ? 'text-amber-700' : 'text-slate-700'
              }`}
            >
              {warningCount}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-blue-50/60 border border-blue-200/80">
            <div className="text-xs text-blue-700 font-medium flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5" /> Đã dọn rác / phân chương
            </div>
            <div className="text-sm font-semibold text-blue-900 mt-1.5">
              {initialData.stats.removedHeadersFooters || 0} dòng rác • {chapters.length} chương
            </div>
          </div>
        </div>

        {/* Filter & Search Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setFilterMode('all');
                  setPage(1);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  filterMode === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tất cả ({questions.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setFilterMode('warnings');
                  setPage(1);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  filterMode === 'warnings'
                    ? 'bg-white text-amber-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Cảnh báo ({warningCount})
              </button>
            </div>

            {chapters.length > 0 && (
              <select
                value={chapterFilter}
                onChange={(e) => {
                  setChapterFilter(e.target.value);
                  setPage(1);
                }}
                className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 focus:outline-none focus:border-blue-500"
              >
                <option value="ALL">Tất cả chương ({chapters.length})</option>
                {chapters.map((ch) => (
                  <option key={ch} value={ch}>
                    {ch}
                  </option>
                ))}
              </select>
            )}

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setPage(1);
                }}
                placeholder="Tìm nhanh câu hỏi..."
                className="pl-8 pr-3 py-1.5 w-48 sm:w-56 rounded-xl bg-white border border-slate-200 text-xs focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            {warningCount > 0 && (
              <button
                type="button"
                onClick={fillMissingWithA}
                className="px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold transition cursor-pointer"
                title="Nhiều đề cương gốc để toàn bộ đáp án đúng ở phương án A"
              >
                Đặt mặc định A cho câu thiếu
              </button>
            )}
            <button
              type="button"
              onClick={addNewQuestion}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Thêm câu
            </button>
          </div>
        </div>
      </div>

      {/* Question List */}
      <div className="space-y-3.5">
        {pageItems.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-slate-500 text-sm">
            Không có câu hỏi nào phù hợp với bộ lọc hiện tại.
          </div>
        ) : (
          pageItems.map((q) => {
            const globalIdx = questions.findIndex((item) => item.id === q.id);
            const hasWarning = !q.correctOptionId || (q.warnings && q.warnings.length > 0);
            const sourceInfo = DETECTION_LABELS[q.detectionSource || 'none'];

            return (
              <div
                key={q.id}
                className={`bg-white rounded-2xl border p-4 sm:p-5 shadow-xs transition ${
                  hasWarning ? 'border-amber-300 ring-1 ring-amber-100' : 'border-slate-200'
                }`}
              >
                {/* Question header row */}
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-lg bg-slate-900 text-white text-xs font-bold">
                      Câu {globalIdx + 1}
                    </span>
                    <input
                      type="text"
                      value={q.chapter || ''}
                      onChange={(e) =>
                        updateQuestion(q.id, (prev) => ({
                          ...prev,
                          chapter: e.target.value || undefined,
                        }))
                      }
                      placeholder="Chương..."
                      className="w-28 px-2 py-0.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                    />
                    {q.code && (
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-mono">
                        {q.code}
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${sourceInfo.color}`}
                    >
                      {sourceInfo.label}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => deleteQuestion(q.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
                    title="Xóa câu hỏi này"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {/* Warning alert */}
                {hasWarning && (
                  <div className="mb-3 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                    <span>
                      {(q.warnings || ['Chưa chọn đáp án đúng']).join(' • ')} — Bấm vào chữ cái{' '}
                      <strong>A/B/C/D</strong> bên dưới để chọn đáp án đúng.
                    </span>
                  </div>
                )}

                {/* Question text */}
                <textarea
                  rows={2}
                  value={q.question}
                  onChange={(e) =>
                    updateQuestion(q.id, (prev) => ({ ...prev, question: e.target.value }))
                  }
                  placeholder="Nhập nội dung câu hỏi..."
                  className="w-full px-3.5 py-2.5 bg-slate-50/70 focus:bg-white border border-slate-200 focus:border-blue-500 rounded-xl text-sm font-medium text-slate-900 leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />

                {/* Options */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 mt-3">
                  {q.options.map((opt) => {
                    const isCorrect = q.correctOptionId === opt.id;
                    return (
                      <div
                        key={opt.id}
                        className={`flex items-center gap-2 p-2 rounded-xl border transition ${
                          isCorrect
                            ? 'bg-emerald-50/80 border-emerald-400'
                            : 'bg-white border-slate-200'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            updateQuestion(q.id, (prev) => ({
                              ...prev,
                              correctOptionId: opt.id,
                              detectionSource: 'manual',
                            }))
                          }
                          title="Đặt làm đáp án đúng"
                          className={`w-8 h-8 rounded-lg shrink-0 font-bold text-xs flex items-center justify-center transition cursor-pointer ${
                            isCorrect
                              ? 'bg-[#16A34A] text-white shadow-xs'
                              : 'bg-slate-100 text-slate-600 hover:bg-blue-100 hover:text-blue-700'
                          }`}
                        >
                          {isCorrect ? <Check className="w-4 h-4" /> : opt.id}
                        </button>
                        <input
                          type="text"
                          value={opt.text}
                          onChange={(e) =>
                            updateQuestion(q.id, (prev) => ({
                              ...prev,
                              options: prev.options.map((o) =>
                                o.id === opt.id ? { ...o, text: e.target.value } : o
                              ),
                            }))
                          }
                          className="flex-1 min-w-0 bg-transparent text-sm text-slate-800 focus:outline-none"
                          placeholder={`Phương án ${opt.id}...`}
                        />
                        {q.options.length > 2 && (
                          <button
                            type="button"
                            onClick={() =>
                              updateQuestion(q.id, (prev) => ({
                                ...prev,
                                options: prev.options.filter((o) => o.id !== opt.id),
                                correctOptionId:
                                  prev.correctOptionId === opt.id ? null : prev.correctOptionId,
                              }))
                            }
                            className="p-1 text-slate-300 hover:text-red-500 cursor-pointer"
                            title="Xóa phương án"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" /> Trước
          </button>
          <span className="text-sm font-semibold text-slate-600">
            Trang {safePage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
          >
            Sau <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};
