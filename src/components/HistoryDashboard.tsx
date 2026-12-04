import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  History,
  RotateCcw,
  Target,
  Trash2,
  XCircle,
} from 'lucide-react';
import { QuizDeck, QuizSession } from '../types/quiz';
import { formatDateTime, formatDuration } from '../utils/quizHelpers';

interface HistoryDashboardProps {
  decks: QuizDeck[];
  sessions: QuizSession[];
  onReviewSession: (session: QuizSession) => void;
  onRetrySameSet: (session: QuizSession) => void;
  onRetrySessionWrong: (session: QuizSession) => void;
  onPracticeDeckAllWrong: (deck: QuizDeck) => void;
  onDeleteSession: (sessionId: string) => void;
}

export const HistoryDashboard: React.FC<HistoryDashboardProps> = ({
  decks,
  sessions,
  onReviewSession,
  onRetrySameSet,
  onRetrySessionWrong,
  onPracticeDeckAllWrong,
  onDeleteSession,
}) => {
  const [selectedDeckFilter, setSelectedDeckFilter] = useState<string>('ALL');

  const deckMap = useMemo(() => new Map(decks.map((d) => [d.id, d])), [decks]);

  const decksWithWrong = useMemo(
    () => decks.filter((d) => (d.wrongQuestionIds?.length || 0) > 0),
    [decks]
  );

  const filteredSessions = useMemo(() => {
    if (selectedDeckFilter === 'ALL') return sessions;
    return sessions.filter((s) => s.deckId === selectedDeckFilter);
  }, [sessions, selectedDeckFilter]);

  const avgScore = useMemo(() => {
    if (filteredSessions.length === 0) return 0;
    const sum = filteredSessions.reduce((acc, s) => acc + s.scorePercent, 0);
    return Math.round(sum / filteredSessions.length);
  }, [filteredSessions]);

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Deck-wide Wrong Questions Hub */}
      {decksWithWrong.length > 0 && (
        <div className="bg-white border border-red-200/80 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-red-50 text-[#DC2626] flex items-center justify-center">
              <Target className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Tổng hợp câu từng làm sai theo bộ đề
              </h3>
              <p className="text-xs text-slate-500">
                Gộp toàn bộ các câu chưa thuộc của cả bộ đề thành một bài luyện riêng để ôn dứt điểm
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {decksWithWrong.map((deck) => (
              <div
                key={deck.id}
                className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-red-50/40 border border-red-100"
              >
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 truncate">{deck.title}</div>
                  <div className="text-xs text-red-700 font-semibold mt-0.5">
                    {deck.wrongQuestionIds.length} câu cần ôn lại
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onPracticeDeckAllWrong(deck)}
                  className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#DC2626] hover:bg-red-700 text-white text-xs font-bold transition cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Ôn ngay
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Session History Header & Filters */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#2563EB] flex items-center justify-center">
              <History className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">Lịch sử các lần random & làm bài</h2>
              <p className="text-xs text-slate-500">
                Tổng cộng <strong>{filteredSessions.length}</strong> phiên • Điểm trung bình{' '}
                <strong className="text-blue-600">{avgScore}%</strong>
              </p>
            </div>
          </div>

          {decks.length > 0 && (
            <select
              value={selectedDeckFilter}
              onChange={(e) => setSelectedDeckFilter(e.target.value)}
              className="px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm font-semibold text-slate-700 focus:outline-none focus:border-blue-500"
            >
              <option value="ALL">Tất cả bộ đề ({sessions.length})</option>
              {decks.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Sessions List */}
        {filteredSessions.length === 0 ? (
          <div className="py-12 text-center space-y-2 border border-dashed border-slate-200 rounded-2xl">
            <History className="w-10 h-10 mx-auto text-slate-300" />
            <p className="text-sm font-semibold text-slate-600">Chưa có lịch sử làm bài nào</p>
            <p className="text-xs text-slate-400">
              Hoàn thành một bài luyện tập hoặc thi thử để xem thống kê và ôn lại câu sai tại đây.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredSessions.map((session) => {
              const deckExists = deckMap.has(session.deckId);
              const missedCount = session.wrongCount + session.unansweredCount;
              const scoreColor =
                session.scorePercent >= 80
                  ? 'bg-emerald-50 text-[#16A34A] border-emerald-200'
                  : session.scorePercent >= 50
                  ? 'bg-blue-50 text-[#2563EB] border-blue-200'
                  : 'bg-red-50 text-[#DC2626] border-red-200';

              return (
                <div
                  key={session.id}
                  className="p-4 sm:p-5 rounded-2xl border border-slate-200 hover:border-blue-300 bg-white transition space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3.5 min-w-0">
                      <div
                        className={`w-14 h-14 rounded-2xl border flex flex-col items-center justify-center shrink-0 ${scoreColor}`}
                      >
                        <span className="text-lg font-extrabold leading-none">
                          {session.scorePercent}%
                        </span>
                        <span className="text-[10px] font-semibold mt-0.5">Điểm</span>
                      </div>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                              session.mode === 'practice'
                                ? 'bg-blue-50 text-blue-700'
                                : 'bg-purple-50 text-purple-700'
                            }`}
                          >
                            {session.mode === 'practice' ? 'Luyện tập' : 'Thi thử'}
                          </span>
                          <h4 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                            {session.deckTitle}
                          </h4>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 mt-1.5">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5" />
                            {formatDateTime(session.startedAt)}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" />
                            {formatDuration(session.durationSeconds)}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <BookOpen className="w-3.5 h-3.5" />
                            {session.totalQuestions} câu
                          </span>
                          <span className="inline-flex items-center gap-1 text-[#16A34A] font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {session.correctCount} đúng
                          </span>
                          <span className="inline-flex items-center gap-1 text-[#DC2626] font-semibold">
                            <XCircle className="w-3.5 h-3.5" />
                            {session.wrongCount} sai
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onDeleteSession(session.id)}
                      className="self-end sm:self-start p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
                      title="Xóa lịch sử này"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Action Buttons */}
                  {deckExists ? (
                    <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => onReviewSession(session)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Xem lại chi tiết
                      </button>

                      <button
                        type="button"
                        onClick={() => onRetrySameSet(session)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-semibold transition cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Làm lại đúng bộ câu này ({session.totalQuestions} câu)
                      </button>

                      {missedCount > 0 && (
                        <button
                          type="button"
                          onClick={() => onRetrySessionWrong(session)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-[#DC2626] border border-red-200 text-xs font-semibold transition cursor-pointer"
                        >
                          <Target className="w-3.5 h-3.5" />
                          Ôn lại {missedCount} câu sai / bỏ trống
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="pt-2 border-t border-slate-100 text-xs text-amber-700 flex items-center gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5" />
                      Bộ đề gốc đã bị xóa khỏi thư viện nên không thể mở lại câu hỏi.
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
