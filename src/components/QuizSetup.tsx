import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Clock,
  Edit3,
  GraduationCap,
  Layers,
  Play,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { AppSettings, QuestionScope, QuizConfig, QuizDeck, QuizMode } from '../types/quiz';
import { filterQuestionsByConfig, getDeckChapters } from '../utils/quizHelpers';

interface QuizSetupProps {
  deck: QuizDeck;
  settings: AppSettings;
  onStart: (config: QuizConfig) => void;
  onEditDeck: () => void;
  onBack: () => void;
}

const QUICK_COUNTS = [20, 40, 50, 100];

export const QuizSetup: React.FC<QuizSetupProps> = ({
  deck,
  settings,
  onStart,
  onEditDeck,
  onBack,
}) => {
  const chapters = useMemo(() => getDeckChapters(deck), [deck]);
  const hasRealChapters = chapters.some((c) => c.name !== 'Chưa phân chương');

  const unansweredCount = useMemo(() => {
    const attempted = new Set(deck.attemptedQuestionIds || []);
    return deck.questions.filter((q) => !attempted.has(q.id)).length;
  }, [deck]);

  const wrongCount = deck.wrongQuestionIds?.length || 0;

  const [scope, setScope] = useState<QuestionScope>('all');
  const [selectedChapters, setSelectedChapters] = useState<string[]>(() =>
    chapters.map((c) => c.name)
  );
  const [questionCount, setQuestionCount] = useState<number>(() =>
    Math.min(40, deck.questions.length)
  );
  const [shuffleQuestions, setShuffleQuestions] = useState<boolean>(true);
  const [shuffleOptions, setShuffleOptions] = useState<boolean>(settings.defaultShuffleOptions);
  const [pinAggregateOptionsLast, setPinAggregateOptionsLast] = useState<boolean>(
    settings.defaultPinAggregate
  );
  const [mode, setMode] = useState<QuizMode>('practice');
  const [examDurationMinutes, setExamDurationMinutes] = useState<number>(() =>
    Math.max(10, Math.ceil(Math.min(40, deck.questions.length) * 0.75))
  );
  const [autoAdvanceOnCorrect, setAutoAdvanceOnCorrect] = useState<boolean>(
    settings.defaultAutoAdvance
  );

  const previewConfig: QuizConfig = useMemo(
    () => ({
      questionCount,
      scope,
      selectedChapters,
      shuffleQuestions,
      shuffleOptions,
      pinAggregateOptionsLast,
      mode,
      examDurationMinutes,
      autoAdvanceOnCorrect,
    }),
    [
      questionCount,
      scope,
      selectedChapters,
      shuffleQuestions,
      shuffleOptions,
      pinAggregateOptionsLast,
      mode,
      examDurationMinutes,
      autoAdvanceOnCorrect,
    ]
  );

  const availablePool = useMemo(
    () => filterQuestionsByConfig(deck, previewConfig),
    [deck, previewConfig]
  );

  const effectiveCount = Math.min(Math.max(1, questionCount), availablePool.length);

  const handleScopeChange = (newScope: QuestionScope) => {
    setScope(newScope);
    const nextPool = filterQuestionsByConfig(deck, { ...previewConfig, scope: newScope });
    if (nextPool.length > 0 && questionCount > nextPool.length) {
      setQuestionCount(nextPool.length);
    }
  };

  const toggleChapter = (name: string) => {
    setSelectedChapters((prev) =>
      prev.includes(name) ? prev.filter((c) => c !== name) : [...prev, name]
    );
  };

  const handleStart = () => {
    if (availablePool.length === 0) return;
    onStart({
      ...previewConfig,
      questionCount: effectiveCount,
    });
  };

  const attemptedPct =
    deck.questions.length > 0
      ? Math.round(((deck.attemptedQuestionIds?.length || 0) / deck.questions.length) * 100)
      : 0;

  return (
    <div className="max-w-4xl mx-auto space-y-5 animate-fade-in">
      {/* Top back bar */}
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Quay lại thư viện
        </button>

        <button
          type="button"
          onClick={onEditDeck}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
        >
          <Edit3 className="w-3.5 h-3.5" />
          Chỉnh sửa câu hỏi
        </button>
      </div>

      {/* Deck Summary Banner */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 text-xs font-semibold mb-2">
              <BookOpen className="w-3.5 h-3.5" />
              Ngân hàng câu hỏi
            </span>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900">{deck.title}</h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Tổng cộng <strong className="text-slate-700">{deck.questions.length} câu</strong> • Đã
              ôn <strong className="text-slate-700">{attemptedPct}%</strong> • Chưa làm{' '}
              <strong className="text-slate-700">{unansweredCount} câu</strong> • Từng làm sai{' '}
              <strong className={wrongCount > 0 ? 'text-red-600' : 'text-slate-700'}>
                {wrongCount} câu
              </strong>
            </p>
          </div>
        </div>
      </div>

      {/* Configuration Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Scope + Count */}
        <div className="lg:col-span-7 space-y-5">
          {/* Scope Filter */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
            <div className="flex items-center gap-2 font-bold text-slate-900">
              <Layers className="w-4 h-4 text-blue-600" />
              1. Phạm vi câu hỏi
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {[
                {
                  id: 'all' as QuestionScope,
                  label: 'Tất cả đề cương',
                  sub: `${deck.questions.length} câu`,
                  disabled: false,
                },
                {
                  id: 'chapters' as QuestionScope,
                  label: 'Lọc theo chương',
                  sub: hasRealChapters ? `${chapters.length} chương` : 'Không có tag chương',
                  disabled: !hasRealChapters,
                },
                {
                  id: 'unanswered' as QuestionScope,
                  label: 'Chỉ câu chưa làm',
                  sub: `${unansweredCount} câu`,
                  disabled: unansweredCount === 0,
                },
                {
                  id: 'wrong' as QuestionScope,
                  label: 'Chỉ câu từng làm sai',
                  sub: `${wrongCount} câu`,
                  disabled: wrongCount === 0,
                },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={opt.disabled}
                  onClick={() => handleScopeChange(opt.id)}
                  className={`p-3 rounded-xl border text-left transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    scope === opt.id
                      ? 'bg-blue-50/70 border-blue-500 ring-2 ring-blue-100'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="text-sm font-semibold text-slate-900">{opt.label}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{opt.sub}</div>
                </button>
              ))}
            </div>

            {scope === 'chapters' && hasRealChapters && (
              <div className="pt-2 border-t border-slate-100 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-600">Chọn các chương muốn ôn:</span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedChapters(chapters.map((c) => c.name))}
                      className="text-blue-600 font-semibold hover:underline cursor-pointer"
                    >
                      Chọn hết
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedChapters([])}
                      className="text-slate-500 font-semibold hover:underline cursor-pointer"
                    >
                      Bỏ chọn
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {chapters.map((ch) => {
                    const active = selectedChapters.includes(ch.name);
                    return (
                      <button
                        key={ch.name}
                        type="button"
                        onClick={() => toggleChapter(ch.name)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                          active
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {active && <Check className="w-3 h-3" />}
                        {ch.name}
                        <span className={active ? 'text-blue-100' : 'text-slate-400'}>
                          ({ch.count})
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Question Count */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-slate-900">
                <SlidersHorizontal className="w-4 h-4 text-blue-600" />
                2. Số lượng câu hỏi muốn random
              </div>
              <span className="text-xs font-semibold text-slate-500">
                Khả dụng: {availablePool.length} câu
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {QUICK_COUNTS.map((n) => {
                const isDisabled = availablePool.length < n;
                const isSelected = effectiveCount === n && !isDisabled;
                return (
                  <button
                    key={n}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => {
                      setQuestionCount(n);
                      setExamDurationMinutes(Math.max(10, Math.ceil(n * 0.75)));
                    }}
                    className={`px-4 py-2 rounded-xl text-sm font-semibold border transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      isSelected
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-blue-300'
                    }`}
                  >
                    {n} câu
                  </button>
                );
              })}

              <button
                type="button"
                disabled={availablePool.length === 0}
                onClick={() => {
                  setQuestionCount(availablePool.length);
                  setExamDurationMinutes(Math.max(10, Math.ceil(availablePool.length * 0.75)));
                }}
                className={`px-4 py-2 rounded-xl text-sm font-semibold border transition cursor-pointer disabled:opacity-40 ${
                  effectiveCount === availablePool.length && availablePool.length > 0
                    ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-blue-300'
                }`}
              >
                Tất cả ({availablePool.length})
              </button>

              <div className="flex items-center gap-2 ml-auto">
                <span className="text-xs text-slate-500 font-medium">Tự nhập:</span>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, availablePool.length)}
                  value={questionCount}
                  onChange={(e) => {
                    const val = Math.max(1, parseInt(e.target.value, 10) || 1);
                    setQuestionCount(val);
                  }}
                  className="w-20 px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-300 text-sm font-bold text-center focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right: Shuffle Options + Mode */}
        <div className="lg:col-span-5 space-y-5">
          {/* Shuffle settings */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3.5">
            <div className="flex items-center gap-2 font-bold text-slate-900">
              <Shuffle className="w-4 h-4 text-blue-600" />
              3. Trộn đề thông minh
            </div>

            <label className="flex items-start justify-between gap-3 cursor-pointer py-1">
              <div>
                <div className="text-sm font-semibold text-slate-800">Đảo thứ tự câu hỏi</div>
                <div className="text-xs text-slate-500">Random ngẫu nhiên thứ tự xuất hiện</div>
              </div>
              <input
                type="checkbox"
                checked={shuffleQuestions}
                onChange={(e) => setShuffleQuestions(e.target.checked)}
                className="mt-1 w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
            </label>

            <label className="flex items-start justify-between gap-3 cursor-pointer py-1 border-t border-slate-100 pt-3">
              <div>
                <div className="text-sm font-semibold text-slate-800 flex items-center gap-1.5">
                  Đảo vị trí đáp án A/B/C/D
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 font-bold">
                    Nên bật
                  </span>
                </div>
                <div className="text-xs text-slate-500">
                  Tránh học vẹt vị trí (nhiều đề gốc để đáp án đúng toàn ở A)
                </div>
              </div>
              <input
                type="checkbox"
                checked={shuffleOptions}
                onChange={(e) => setShuffleOptions(e.target.checked)}
                className="mt-1 w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
            </label>

            {shuffleOptions && (
              <label className="flex items-start justify-between gap-3 cursor-pointer py-1 pl-3 border-l-2 border-blue-200">
                <div>
                  <div className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5 text-blue-500" />
                    Giữ cố định đáp án tổng hợp ở cuối
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Như "Cả ba phương án kia đều đúng", "Tất cả các phương án trên"
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={pinAggregateOptionsLast}
                  onChange={(e) => setPinAggregateOptionsLast(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
              </label>
            )}
          </div>

          {/* Quiz Mode */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3.5">
            <div className="flex items-center gap-2 font-bold text-slate-900">
              <GraduationCap className="w-4 h-4 text-blue-600" />
              4. Chế độ làm bài
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setMode('practice')}
                className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                  mode === 'practice'
                    ? 'bg-blue-50/70 border-blue-500 ring-2 ring-blue-100'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="text-sm font-bold text-slate-900">Luyện tập</div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Hiện đúng/sai ngay để ghi nhớ tức thì
                </div>
              </button>

              <button
                type="button"
                onClick={() => setMode('exam')}
                className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                  mode === 'exam'
                    ? 'bg-blue-50/70 border-blue-500 ring-2 ring-blue-100'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="text-sm font-bold text-slate-900">Thi thử</div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Đếm ngược, nộp bài mới chấm điểm
                </div>
              </button>
            </div>

            {mode === 'practice' ? (
              <label className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 cursor-pointer text-xs">
                <span className="font-medium text-slate-700">
                  Tự động chuyển câu khi chọn đúng (0.8s)
                </span>
                <input
                  type="checkbox"
                  checked={autoAdvanceOnCorrect}
                  onChange={(e) => setAutoAdvanceOnCorrect(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
              </label>
            ) : (
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                <span className="font-medium text-slate-700 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-blue-600" />
                  Thời gian làm bài (phút):
                </span>
                <input
                  type="number"
                  min={1}
                  max={240}
                  value={examDurationMinutes}
                  onChange={(e) =>
                    setExamDurationMinutes(Math.max(1, parseInt(e.target.value, 10) || 15))
                  }
                  className="w-20 px-2.5 py-1 bg-slate-50 border border-slate-300 rounded-lg text-center font-bold"
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Start CTA */}
      <div className="flex items-center justify-end pt-1">
        <button
          type="button"
          disabled={availablePool.length === 0}
          onClick={handleStart}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-8 py-3.5 rounded-2xl bg-[#2563EB] hover:bg-blue-700 disabled:opacity-45 text-white font-bold text-base shadow-sm transition cursor-pointer"
        >
          <Play className="w-5 h-5 fill-current" />
          Bắt đầu {mode === 'practice' ? 'Luyện tập' : 'Thi thử'} ({effectiveCount} câu)
        </button>
      </div>
    </div>
  );
};
