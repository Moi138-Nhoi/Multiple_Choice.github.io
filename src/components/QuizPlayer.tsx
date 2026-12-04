import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  Clock,
  Flag,
  HelpCircle,
  Keyboard,
  LayoutGrid,
  RotateCcw,
  Send,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { QuizDeck, QuizQuestion, QuizSession } from '../types/quiz';
import { DISPLAY_LETTERS, evaluateSession, formatDuration } from '../utils/quizHelpers';

interface QuizPlayerProps {
  deck: QuizDeck;
  session: QuizSession;
  initialReviewMode?: boolean;
  onCompleteSession: (
    completedSession: QuizSession,
    outcomes: Array<{ questionId: string; isCorrect: boolean }>
  ) => void;
  onRetrySameSet: (session: QuizSession) => void;
  onRetryWrongSet: (session: QuizSession) => void;
  onExit: () => void;
}

export const QuizPlayer: React.FC<QuizPlayerProps> = ({
  deck,
  session,
  initialReviewMode = false,
  onCompleteSession,
  onRetrySameSet,
  onRetryWrongSet,
  onExit,
}) => {
  const questionMap = useMemo(
    () => new Map<string, QuizQuestion>(deck.questions.map((q) => [q.id, q])),
    [deck.questions]
  );

  const [currentIndex, setCurrentIndex] = useState(0);
  const [userAnswers, setUserAnswers] = useState<Record<string, string>>(session.userAnswers || {});
  const [flaggedIds, setFlaggedIds] = useState<Set<string>>(new Set(session.flaggedIds || []));
  const [isSubmitted, setIsSubmitted] = useState<boolean>(
    initialReviewMode || session.status === 'completed'
  );
  const [showSummaryModal, setShowSummaryModal] = useState<boolean>(false);
  const [autoAdvance, setAutoAdvance] = useState<boolean>(session.config.autoAdvanceOnCorrect);
  const [navFilter, setNavFilter] = useState<'all' | 'flagged' | 'wrong'>('all');
  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false);

  // Timers
  const startTimeRef = useRef<number>(Date.now());
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(session.durationSeconds || 0);
  const totalExamSeconds = session.config.examDurationMinutes * 60;
  const remainingSeconds = Math.max(0, totalExamSeconds - elapsedSeconds);

  const autoAdvanceTimerRef = useRef<number | null>(null);

  const items = session.items;
  const currentItem = items[currentIndex];
  const currentQuestion = currentItem ? questionMap.get(currentItem.questionId) : undefined;

  const isPractice = session.mode === 'practice';
  const showFeedbackForCurrent =
    isSubmitted || (isPractice && Boolean(currentItem && userAnswers[currentItem.questionId]));

  // Live stats
  const liveStats = useMemo(
    () => evaluateSession(deck, items, userAnswers),
    [deck, items, userAnswers]
  );

  const answeredCount = items.length - liveStats.unansweredCount;
  const progressPercent = items.length > 0 ? Math.round((answeredCount / items.length) * 100) : 0;

  // Finish / submit handler
  const finishSession = useCallback(
    (finalAnswers: Record<string, string>, finalFlags: Set<string>) => {
      if (autoAdvanceTimerRef.current) {
        window.clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }

      const evalResult = evaluateSession(deck, items, finalAnswers);
      const duration = Math.max(1, Math.round((Date.now() - startTimeRef.current) / 1000));

      const completed: QuizSession = {
        ...session,
        completedAt: Date.now(),
        status: 'completed',
        userAnswers: finalAnswers,
        flaggedIds: Array.from(finalFlags),
        totalQuestions: items.length,
        correctCount: evalResult.correctCount,
        wrongCount: evalResult.wrongCount,
        unansweredCount: evalResult.unansweredCount,
        scorePercent: evalResult.scorePercent,
        durationSeconds: duration,
      };

      const outcomes: Array<{ questionId: string; isCorrect: boolean }> = [];
      for (const item of items) {
        const chosen = finalAnswers[item.questionId];
        if (!chosen) continue;
        const q = questionMap.get(item.questionId);
        if (q && q.correctOptionId) {
          outcomes.push({
            questionId: item.questionId,
            isCorrect: chosen === q.correctOptionId,
          });
        }
      }

      setIsSubmitted(true);
      setShowSummaryModal(true);
      onCompleteSession(completed, outcomes);
    },
    [deck, items, onCompleteSession, questionMap, session]
  );

  // Timer tick
  useEffect(() => {
    if (isSubmitted) return;
    const interval = window.setInterval(() => {
      const next = Math.floor((Date.now() - startTimeRef.current) / 1000);
      setElapsedSeconds(next);
      if (session.mode === 'exam' && next >= totalExamSeconds) {
        window.clearInterval(interval);
        finishSession(userAnswers, flaggedIds);
      }
    }, 1000);

    return () => window.clearInterval(interval);
  }, [finishSession, flaggedIds, isSubmitted, session.mode, totalExamSeconds, userAnswers]);

  // Clear auto advance timeout on unmount
  useEffect(() => {
    return () => {
      if (autoAdvanceTimerRef.current) {
        window.clearTimeout(autoAdvanceTimerRef.current);
      }
    };
  }, []);

  const handleSelectOption = useCallback(
    (originalOptionId: string) => {
      if (!currentItem || !currentQuestion) return;
      if (isSubmitted) return;

      // In practice mode, once answered, lock that question so feedback stays honest
      if (isPractice && userAnswers[currentItem.questionId]) return;

      const updatedAnswers = {
        ...userAnswers,
        [currentItem.questionId]: originalOptionId,
      };
      setUserAnswers(updatedAnswers);

      const isCorrect =
        currentQuestion.correctOptionId !== null &&
        originalOptionId === currentQuestion.correctOptionId;

      if (isPractice && isCorrect && autoAdvance && currentIndex < items.length - 1) {
        if (autoAdvanceTimerRef.current) {
          window.clearTimeout(autoAdvanceTimerRef.current);
        }
        autoAdvanceTimerRef.current = window.setTimeout(() => {
          setCurrentIndex((prev) => Math.min(items.length - 1, prev + 1));
        }, 800);
      }
    },
    [autoAdvance, currentIndex, currentItem, currentQuestion, isPractice, isSubmitted, items.length, userAnswers]
  );

  const toggleFlag = useCallback(() => {
    if (!currentItem) return;
    setFlaggedIds((prev) => {
      const next = new Set(prev);
      if (next.has(currentItem.questionId)) next.delete(currentItem.questionId);
      else next.add(currentItem.questionId);
      return next;
    });
  }, [currentItem]);

  const goPrev = useCallback(() => {
    if (autoAdvanceTimerRef.current) {
      window.clearTimeout(autoAdvanceTimerRef.current);
    }
    setCurrentIndex((i) => Math.max(0, i - 1));
  }, []);

  const goNext = useCallback(() => {
    if (autoAdvanceTimerRef.current) {
      window.clearTimeout(autoAdvanceTimerRef.current);
    }
    setCurrentIndex((i) => Math.min(items.length - 1, i + 1));
  }, [items.length]);

  // Keyboard shortcuts: A/B/C/D, 1/2/3/4, ArrowLeft, ArrowRight, Enter, F
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (showSummaryModal) return;

      const key = e.key.toLowerCase();

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        if (currentIndex < items.length - 1) {
          goNext();
        }
        return;
      }
      if (key === 'f') {
        e.preventDefault();
        toggleFlag();
        return;
      }

      if (!currentItem) return;
      const optionIdxMap: Record<string, number> = {
        a: 0,
        '1': 0,
        b: 1,
        '2': 1,
        c: 2,
        '3': 2,
        d: 3,
        '4': 3,
        e: 4,
        '5': 4,
      };

      if (key in optionIdxMap) {
        const idx = optionIdxMap[key];
        const origOptId = currentItem.optionOrder[idx];
        if (origOptId) {
          e.preventDefault();
          handleSelectOption(origOptId);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentIndex, currentItem, goNext, goPrev, handleSelectOption, items.length, showSummaryModal, toggleFlag]);

  if (!currentItem || !currentQuestion) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
        <p className="text-slate-600">Không tìm thấy dữ liệu câu hỏi cho phiên làm bài này.</p>
        <button
          type="button"
          onClick={onExit}
          className="mt-4 px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold cursor-pointer"
        >
          Quay lại
        </button>
      </div>
    );
  }

  const chosenOptionId = userAnswers[currentItem.questionId];
  const isFlagged = flaggedIds.has(currentItem.questionId);

  const displayedOptions = currentItem.optionOrder
    .map((origId, idx) => {
      const opt = currentQuestion.options.find((o) => o.id === origId);
      if (!opt) return null;
      return {
        ...opt,
        displayLetter: DISPLAY_LETTERS[idx] || origId,
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const renderNavigatorGrid = () => (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
          Danh sách câu ({items.length})
        </span>
        <div className="flex gap-1">
          {[
            { id: 'all' as const, label: 'Tất cả' },
            { id: 'flagged' as const, label: `Cờ (${flaggedIds.size})` },
            ...(isPractice || isSubmitted
              ? [{ id: 'wrong' as const, label: `Sai (${liveStats.wrongCount})` }]
              : []),
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setNavFilter(tab.id)}
              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer transition ${
                navFilter === tab.id
                  ? 'bg-blue-100 text-blue-700'
                  : 'text-slate-500 hover:bg-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-6 sm:grid-cols-8 lg:grid-cols-5 gap-1.5 max-h-[380px] overflow-y-auto pr-1">
        {items.map((it, idx) => {
          const q = questionMap.get(it.questionId);
          const ans = userAnswers[it.questionId];
          const flagged = flaggedIds.has(it.questionId);
          const isCurrent = idx === currentIndex;
          const isRevealed = isSubmitted || (isPractice && Boolean(ans));
          const isRight = isRevealed && ans && q?.correctOptionId === ans;
          const isWrong = isRevealed && ans && q?.correctOptionId !== ans;

          if (navFilter === 'flagged' && !flagged) return null;
          if (navFilter === 'wrong' && !isWrong) return null;

          let btnClass = 'bg-slate-50 text-slate-600 border-slate-200 hover:border-blue-300';
          if (isRight) {
            btnClass = 'bg-emerald-50 text-[#16A34A] border-emerald-300 font-bold';
          } else if (isWrong) {
            btnClass = 'bg-red-50 text-[#DC2626] border-red-300 font-bold';
          } else if (ans) {
            btnClass = 'bg-blue-50 text-blue-700 border-blue-300 font-bold';
          }

          return (
            <button
              key={it.questionId}
              type="button"
              onClick={() => {
                setCurrentIndex(idx);
                setMobileNavOpen(false);
              }}
              className={`relative h-9 rounded-lg border text-xs font-semibold transition flex items-center justify-center cursor-pointer ${btnClass} ${
                isCurrent ? 'ring-2 ring-[#2563EB] ring-offset-1 border-[#2563EB]' : ''
              }`}
            >
              {idx + 1}
              {flagged && (
                <span className="w-2 h-2 rounded-full bg-amber-500 absolute -top-0.5 -right-0.5 ring-2 ring-white" />
              )}
            </button>
          );
        })}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-x-3 gap-y-1.5 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
        {(isPractice || isSubmitted) && (
          <>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" /> Đúng
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-red-500" /> Sai
            </span>
          </>
        )}
        {!isPractice && !isSubmitted && (
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-blue-500" /> Đã chọn
          </span>
        )}
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Gắn cờ
        </span>
      </div>
    </div>
  );

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Top Status & Progress Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onExit}
              className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
              title="Thoát"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                    isSubmitted
                      ? 'bg-slate-100 text-slate-700'
                      : isPractice
                      ? 'bg-blue-50 text-blue-700'
                      : 'bg-purple-50 text-purple-700'
                  }`}
                >
                  {isSubmitted ? 'Xem lại bài làm' : isPractice ? 'Luyện tập' : 'Thi thử'}
                </span>
                <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                  {deck.title}
                </h2>
              </div>
              <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-3">
                <span>
                  Câu <strong>{currentIndex + 1}</strong>/{items.length}
                </span>
                {(isPractice || isSubmitted) && (
                  <>
                    <span className="text-[#16A34A] font-semibold inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> {liveStats.correctCount} đúng
                    </span>
                    <span className="text-[#DC2626] font-semibold inline-flex items-center gap-1">
                      <XCircle className="w-3.5 h-3.5" /> {liveStats.wrongCount} sai
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Right controls */}
          <div className="flex items-center gap-2">
            {/* Timer */}
            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold tabular-nums ${
                !isSubmitted && session.mode === 'exam' && remainingSeconds <= 120
                  ? 'bg-red-50 border-red-200 text-red-600 animate-pulse'
                  : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              {session.mode === 'exam' && !isSubmitted
                ? formatDuration(remainingSeconds)
                : formatDuration(isSubmitted ? session.durationSeconds || elapsedSeconds : elapsedSeconds)}
            </div>

            {/* Auto-advance toggle in Practice mode */}
            {isPractice && !isSubmitted && (
              <button
                type="button"
                onClick={() => setAutoAdvance((v) => !v)}
                className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                  autoAdvance
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
                title="Tự động chuyển câu tiếp theo sau 0.8 giây khi chọn đúng"
              >
                <Zap className="w-3.5 h-3.5" />
                Tự chuyển: {autoAdvance ? 'BẬT' : 'TẮT'}
              </button>
            )}

            {/* Mobile navigator toggle */}
            <button
              type="button"
              onClick={() => setMobileNavOpen((v) => !v)}
              className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Mục lục
            </button>

            {/* Submit / Summary button */}
            {!isSubmitted ? (
              <button
                type="button"
                onClick={() => finishSession(userAnswers, flaggedIds)}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold shadow-xs transition cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {isPractice ? 'Kết thúc' : 'Nộp bài'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowSummaryModal(true)}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs sm:text-sm font-semibold transition cursor-pointer"
              >
                <Award className="w-4 h-4" />
                Xem kết quả ({liveStats.scorePercent}%)
              </button>
            )}
          </div>
        </div>

        {/* Progress Bar */}
        <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-[#2563EB] rounded-full transition-all duration-300"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      {/* Mobile collapsible navigator */}
      {mobileNavOpen && (
        <div className="lg:hidden bg-white border border-slate-200 rounded-2xl p-4 shadow-xs animate-fade-in">
          {renderNavigatorGrid()}
        </div>
      )}

      {/* Main Layout: Question Card + Sidebar Navigator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Question Area */}
        <div className="lg:col-span-8 space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-7 shadow-xs">
            {/* Meta row */}
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-3 py-1 rounded-lg bg-blue-600 text-white text-xs font-bold">
                  Câu {currentIndex + 1} / {items.length}
                </span>
                {currentQuestion.chapter && (
                  <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-xs font-semibold">
                    {currentQuestion.chapter}
                  </span>
                )}
                {currentQuestion.code && (
                  <span className="px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 text-slate-500 text-[11px] font-mono">
                    {currentQuestion.code}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={toggleFlag}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                  isFlagged
                    ? 'bg-amber-50 border-amber-300 text-amber-700'
                    : 'bg-white border-slate-200 text-slate-500 hover:text-amber-600 hover:border-amber-200'
                }`}
              >
                <Flag className={`w-3.5 h-3.5 ${isFlagged ? 'fill-current' : ''}`} />
                {isFlagged ? 'Đã gắn cờ' : 'Gắn cờ'}
              </button>
            </div>

            {/* Question stem */}
            <h3 className="text-base sm:text-lg font-semibold text-slate-900 leading-relaxed mb-6 whitespace-pre-line">
              {currentQuestion.question}
            </h3>

            {/* Options list */}
            <div className="space-y-3">
              {displayedOptions.map((opt) => {
                const isSelected = chosenOptionId === opt.id;
                const isCorrectOpt = currentQuestion.correctOptionId === opt.id;

                let cardStyle =
                  'bg-white border-slate-200 hover:border-blue-400 hover:bg-blue-50/30 text-slate-800';
                let badgeStyle = 'bg-slate-100 text-slate-700 border-slate-200';
                let trailingIcon: React.ReactNode = null;

                if (showFeedbackForCurrent) {
                  if (isCorrectOpt) {
                    // Always highlight the correct answer in green (#16A34A) with checkmark
                    cardStyle =
                      'bg-emerald-50/90 border-[#16A34A] ring-1 ring-emerald-200 text-emerald-950';
                    badgeStyle = 'bg-[#16A34A] text-white border-[#16A34A]';
                    trailingIcon = (
                      <span className="w-7 h-7 rounded-full bg-[#16A34A] text-white flex items-center justify-center shrink-0">
                        <Check className="w-4 h-4 stroke-[2.8]" />
                      </span>
                    );
                  } else if (isSelected && !isCorrectOpt) {
                    // Wrong chosen answer in red (#DC2626) with X icon
                    cardStyle =
                      'bg-red-50/90 border-[#DC2626] ring-1 ring-red-200 text-red-950';
                    badgeStyle = 'bg-[#DC2626] text-white border-[#DC2626]';
                    trailingIcon = (
                      <span className="w-7 h-7 rounded-full bg-[#DC2626] text-white flex items-center justify-center shrink-0">
                        <X className="w-4 h-4 stroke-[2.8]" />
                      </span>
                    );
                  } else {
                    cardStyle = 'bg-slate-50/50 border-slate-200/80 text-slate-500';
                    badgeStyle = 'bg-slate-100 text-slate-400 border-slate-200';
                  }
                } else if (isSelected) {
                  // Exam mode before submission
                  cardStyle =
                    'bg-blue-50/80 border-[#2563EB] ring-2 ring-blue-100 text-blue-950';
                  badgeStyle = 'bg-[#2563EB] text-white border-[#2563EB]';
                }

                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isSubmitted || (isPractice && Boolean(chosenOptionId))}
                    onClick={() => handleSelectOption(opt.id)}
                    className={`w-full text-left p-4 rounded-xl border-2 transition flex items-center gap-3.5 cursor-pointer disabled:cursor-default ${cardStyle}`}
                  >
                    <span
                      className={`w-8 h-8 rounded-lg border font-bold text-sm flex items-center justify-center shrink-0 transition ${badgeStyle}`}
                    >
                      {opt.displayLetter}
                    </span>
                    <span className="flex-1 text-sm sm:text-[15px] leading-relaxed font-medium">
                      {opt.text}
                    </span>
                    {trailingIcon}
                  </button>
                );
              })}
            </div>

            {/* Instant Feedback & Explanation Banner */}
            {showFeedbackForCurrent && (
              <div className="mt-5 space-y-3 animate-fade-in">
                {!currentQuestion.correctOptionId ? (
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center gap-2">
                    <HelpCircle className="w-4 h-4 shrink-0 text-amber-600" />
                    Câu hỏi này chưa có đáp án chuẩn trong bộ đề.
                  </div>
                ) : chosenOptionId === currentQuestion.correctOptionId ? (
                  <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm font-semibold text-emerald-800 flex items-center gap-2">
                    <CheckCircle2 className="w-5 h-5 text-[#16A34A] shrink-0" />
                    Chính xác! Tiếp tục phát huy nhé.
                  </div>
                ) : chosenOptionId ? (
                  <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm font-semibold text-red-800 flex items-center gap-2">
                    <XCircle className="w-5 h-5 text-[#DC2626] shrink-0" />
                    Chưa đúng! Hãy ghi nhớ đáp án màu xanh lá bên trên nhé.
                  </div>
                ) : (
                  <div className="p-3.5 rounded-xl bg-slate-100 border border-slate-200 text-sm font-medium text-slate-700">
                    Bạn chưa chọn đáp án cho câu này. Đáp án đúng được đánh dấu màu xanh lá.
                  </div>
                )}

                {currentQuestion.explanation && (
                  <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200 text-sm text-slate-700 leading-relaxed">
                    <div className="font-bold text-blue-900 text-xs uppercase tracking-wide mb-1">
                      Giải thích
                    </div>
                    {currentQuestion.explanation}
                  </div>
                )}
              </div>
            )}

            {/* Prev / Next Navigation Footer */}
            <div className="flex items-center justify-between gap-3 mt-6 pt-5 border-t border-slate-100">
              <button
                type="button"
                disabled={currentIndex === 0}
                onClick={goPrev}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 text-sm font-semibold text-slate-700 transition cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Câu trước
              </button>

              <div className="hidden md:flex items-center gap-2 text-xs text-slate-400">
                <Keyboard className="w-3.5 h-3.5" />
                <span>
                  <kbd className="px-1.5 py-0.5 bg-slate-100 rounded text-slate-600 font-mono">A-D</kbd> /{' '}
                  <kbd className="px-1.5 py-0.5 bg-slate-100 rounded text-slate-600 font-mono">1-4</kbd> chọn •{' '}
                  <kbd className="px-1.5 py-0.5 bg-slate-100 rounded text-slate-600 font-mono">← →</kbd> /{' '}
                  <kbd className="px-1.5 py-0.5 bg-slate-100 rounded text-slate-600 font-mono">Enter</kbd> chuyển câu •{' '}
                  <kbd className="px-1.5 py-0.5 bg-slate-100 rounded text-slate-600 font-mono">F</kbd> gắn cờ
                </span>
              </div>

              {currentIndex < items.length - 1 ? (
                <button
                  type="button"
                  onClick={goNext}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-sm font-semibold shadow-xs transition cursor-pointer"
                >
                  Câu tiếp
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : !isSubmitted ? (
                <button
                  type="button"
                  onClick={() => finishSession(userAnswers, flaggedIds)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#16A34A] hover:bg-emerald-700 text-white text-sm font-semibold shadow-xs transition cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  Hoàn thành bài
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowSummaryModal(true)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold transition cursor-pointer"
                >
                  Tổng kết
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Desktop Sticky Navigator */}
        <div className="hidden lg:block lg:col-span-4 sticky top-20">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
            {renderNavigatorGrid()}
          </div>
        </div>
      </div>

      {/* Completion Summary Modal */}
      {showSummaryModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-3xl border border-slate-200 max-w-lg w-full p-6 sm:p-7 shadow-xl space-y-6">
            <div className="text-center space-y-2">
              <div
                className={`w-16 h-16 mx-auto rounded-2xl flex items-center justify-center ${
                  liveStats.scorePercent >= 80
                    ? 'bg-emerald-50 text-[#16A34A]'
                    : liveStats.scorePercent >= 50
                    ? 'bg-blue-50 text-[#2563EB]'
                    : 'bg-amber-50 text-amber-600'
                }`}
              >
                <Award className="w-9 h-9" />
              </div>
              <h3 className="text-2xl font-extrabold text-slate-900">
                Điểm số: {liveStats.scorePercent}%
              </h3>
              <p className="text-sm text-slate-500">
                Hoàn thành trong{' '}
                <strong>{formatDuration(session.durationSeconds || elapsedSeconds)}</strong> •{' '}
                {deck.title}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200">
                <div className="text-2xl font-extrabold text-[#16A34A]">
                  {liveStats.correctCount}
                </div>
                <div className="text-xs font-semibold text-emerald-700 mt-0.5">Câu đúng</div>
              </div>
              <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200">
                <div className="text-2xl font-extrabold text-[#DC2626]">{liveStats.wrongCount}</div>
                <div className="text-xs font-semibold text-red-700 mt-0.5">Câu sai</div>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                <div className="text-2xl font-extrabold text-slate-600">
                  {liveStats.unansweredCount}
                </div>
                <div className="text-xs font-semibold text-slate-500 mt-0.5">Bỏ trống</div>
              </div>
            </div>

            <div className="space-y-2.5">
              {liveStats.wrongCount + liveStats.unansweredCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setShowSummaryModal(false);
                    onRetryWrongSet({
                      ...session,
                      userAnswers,
                      flaggedIds: Array.from(flaggedIds),
                    });
                  }}
                  className="w-full py-3 rounded-xl bg-[#DC2626] hover:bg-red-700 text-white font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  Ôn lại ngay {liveStats.wrongCount + liveStats.unansweredCount} câu chưa đúng
                </button>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowSummaryModal(false)}
                  className="py-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-semibold text-sm transition cursor-pointer"
                >
                  Xem lại chi tiết
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowSummaryModal(false);
                    onRetrySameSet(session);
                  }}
                  className="py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm transition cursor-pointer"
                >
                  Làm lại bộ này
                </button>
              </div>

              <button
                type="button"
                onClick={onExit}
                className="w-full py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold text-sm transition cursor-pointer"
              >
                Về thư viện đề
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
