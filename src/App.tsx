import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Calendar,
  Download,
  Edit3,
  FileImage,
  FileJson,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  History,
  Play,
  Settings,
  Sparkles,
  Target,
  Trash2,
} from 'lucide-react';
import { FileUploader } from './components/FileUploader';
import { HistoryDashboard } from './components/HistoryDashboard';
import { PreviewEditor } from './components/PreviewEditor';
import { QuizPlayer } from './components/QuizPlayer';
import { QuizSetup } from './components/QuizSetup';
import { SettingsModal } from './components/SettingsModal';
import { createSampleDeck } from './data/sampleQuiz';
import { DEFAULT_SETTINGS, StorageService } from './services/StorageService';
import {
  AppSettings,
  ParseResult,
  QuizConfig,
  QuizDeck,
  QuizQuestion,
  QuizSession,
} from './types/quiz';
import {
  buildQuizItems,
  buildRetryItemsFromSession,
  formatDateTime,
  generateId,
  orderQuestionOptions,
} from './utils/quizHelpers';

type AppView = 'library' | 'preview' | 'setup' | 'player' | 'history';

const FILE_TYPE_BADGE: Record<
  QuizDeck['fileType'],
  { label: string; color: string; icon: React.ReactNode }
> = {
  pdf: {
    label: 'PDF',
    color: 'bg-red-50 text-red-700 border-red-200',
    icon: <FileText className="w-3.5 h-3.5" />,
  },
  docx: {
    label: 'Word',
    color: 'bg-blue-50 text-blue-700 border-blue-200',
    icon: <FileSpreadsheet className="w-3.5 h-3.5" />,
  },
  image: {
    label: 'Ảnh OCR',
    color: 'bg-amber-50 text-amber-700 border-amber-200',
    icon: <FileImage className="w-3.5 h-3.5" />,
  },
  text: {
    label: 'Text',
    color: 'bg-slate-100 text-slate-700 border-slate-200',
    icon: <FileText className="w-3.5 h-3.5" />,
  },
  json: {
    label: 'JSON',
    color: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    icon: <FileJson className="w-3.5 h-3.5" />,
  },
  sample: {
    label: 'Đề mẫu',
    color: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    icon: <Sparkles className="w-3.5 h-3.5" />,
  },
};

export function App() {
  const [view, setView] = useState<AppView>('library');
  const [decks, setDecks] = useState<QuizDeck[]>([]);
  const [sessions, setSessions] = useState<QuizSession[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [isLoaded, setIsLoaded] = useState(false);

  // Active working states
  const [pendingParse, setPendingParse] = useState<ParseResult | null>(null);
  const [editingDeckId, setEditingDeckId] = useState<string | null>(null);
  const [activeDeckId, setActiveDeckId] = useState<string | null>(null);
  const [activeSession, setActiveSession] = useState<QuizSession | null>(null);
  const [playerReviewMode, setPlayerReviewMode] = useState<boolean>(false);

  const [showSettings, setShowSettings] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  // Load persisted data from IndexedDB on boot
  useEffect(() => {
    const loadAll = async () => {
      try {
        const [loadedDecks, loadedSessions, loadedSettings] = await Promise.all([
          StorageService.getAllDecks(),
          StorageService.getAllSessions(),
          StorageService.getSettings(),
        ]);
        setDecks(loadedDecks);
        setSessions(loadedSessions);
        setSettings(loadedSettings);
      } catch (err) {
        console.error('Failed to load IndexedDB:', err);
      } finally {
        setIsLoaded(true);
      }
    };
    void loadAll();
  }, []);

  const activeDeck = decks.find((d) => d.id === activeDeckId) || null;

  // Handle "Dùng thử ngay" (5-question built-in sample)
  const handleTrySample = async () => {
    const existing = decks.find((d) => d.id === 'sample-deck-tthcm-demo');
    let sampleDeck = existing;
    if (!sampleDeck) {
      sampleDeck = createSampleDeck();
      await StorageService.saveDeck(sampleDeck);
      setDecks((prev) => [sampleDeck!, ...prev]);
    }
    setActiveDeckId(sampleDeck.id);
    setView('setup');
    showToast('Đã mở bộ đề mẫu 5 câu — bạn có thể bắt đầu luyện tập ngay!');
  };

  // Handle parsed file -> open PreviewEditor
  const handleParsed = (result: ParseResult) => {
    setPendingParse(result);
    setEditingDeckId(null);
    setView('preview');
  };

  // Handle save from PreviewEditor (new deck OR editing existing deck)
  const handleSavePreview = async (
    title: string,
    questions: QuizQuestion[],
    stats?: ParseResult['stats']
  ) => {
    if (editingDeckId) {
      const existing = decks.find((d) => d.id === editingDeckId);
      if (existing) {
        const updated: QuizDeck = {
          ...existing,
          title,
          questions,
          parseStats: stats || existing.parseStats,
          updatedAt: Date.now(),
        };
        await StorageService.saveDeck(updated);
        setDecks((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
        setActiveDeckId(updated.id);
        setEditingDeckId(null);
        setPendingParse(null);
        setView('setup');
        showToast(`Đã cập nhật "${title}" (${questions.length} câu).`);
        return;
      }
    }

    const newDeck: QuizDeck = {
      id: generateId('deck'),
      title,
      fileName: pendingParse?.fileName || `${title}.txt`,
      fileType: pendingParse?.fileType || 'text',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      questions,
      attemptedQuestionIds: [],
      wrongQuestionIds: [],
      correctQuestionIds: [],
      parseStats: stats,
    };

    await StorageService.saveDeck(newDeck);
    setDecks((prev) => [newDeck, ...prev]);
    setActiveDeckId(newDeck.id);
    setPendingParse(null);
    setView('setup');
    showToast(`Đã lưu "${title}" (${questions.length} câu) vào thư viện offline!`);
  };

  // Start a new quiz session from QuizSetup
  const handleStartQuiz = (config: QuizConfig) => {
    if (!activeDeck) return;
    const items = buildQuizItems(activeDeck, config);
    if (items.length === 0) return;

    const newSession: QuizSession = {
      id: generateId('sess'),
      deckId: activeDeck.id,
      deckTitle: activeDeck.title,
      mode: config.mode,
      startedAt: Date.now(),
      completedAt: null,
      status: 'in_progress',
      config,
      items,
      userAnswers: {},
      flaggedIds: [],
      totalQuestions: items.length,
      correctCount: 0,
      wrongCount: 0,
      unansweredCount: items.length,
      scorePercent: 0,
      durationSeconds: 0,
    };

    setActiveSession(newSession);
    setPlayerReviewMode(false);
    setView('player');
  };

  // Save completed session & update deck stats in IndexedDB
  const handleCompleteSession = async (
    completedSession: QuizSession,
    outcomes: Array<{ questionId: string; isCorrect: boolean }>
  ) => {
    await StorageService.saveSession(completedSession);
    setSessions((prev) => [
      completedSession,
      ...prev.filter((s) => s.id !== completedSession.id),
    ]);
    setActiveSession(completedSession);

    const updatedDeck = await StorageService.updateDeckStats(completedSession.deckId, outcomes);
    if (updatedDeck) {
      setDecks((prev) => prev.map((d) => (d.id === updatedDeck.id ? updatedDeck : d)));
    }
  };

  // Review a past session
  const handleReviewSession = (session: QuizSession) => {
    const deck = decks.find((d) => d.id === session.deckId);
    if (!deck) return;
    setActiveDeckId(deck.id);
    setActiveSession(session);
    setPlayerReviewMode(true);
    setView('player');
  };

  // Retry exact same randomized question set from a past session
  const handleRetrySameSet = (sourceSession: QuizSession) => {
    const deck = decks.find((d) => d.id === sourceSession.deckId);
    if (!deck) return;

    const items = buildRetryItemsFromSession(deck, sourceSession, false, false);
    if (items.length === 0) return;

    const retrySession: QuizSession = {
      id: generateId('sess'),
      deckId: deck.id,
      deckTitle: deck.title,
      mode: sourceSession.mode,
      startedAt: Date.now(),
      completedAt: null,
      status: 'in_progress',
      config: sourceSession.config,
      items,
      userAnswers: {},
      flaggedIds: [],
      totalQuestions: items.length,
      correctCount: 0,
      wrongCount: 0,
      unansweredCount: items.length,
      scorePercent: 0,
      durationSeconds: 0,
    };

    setActiveDeckId(deck.id);
    setActiveSession(retrySession);
    setPlayerReviewMode(false);
    setView('player');
  };

  // Practice only wrong/unanswered questions from a specific session
  const handleRetrySessionWrong = (sourceSession: QuizSession) => {
    const deck = decks.find((d) => d.id === sourceSession.deckId);
    if (!deck) return;

    const items = buildRetryItemsFromSession(deck, sourceSession, true, true);
    if (items.length === 0) {
      showToast('Không có câu sai nào để ôn lại!');
      return;
    }

    const wrongSession: QuizSession = {
      id: generateId('sess'),
      deckId: deck.id,
      deckTitle: `${deck.title} (Ôn câu sai)`,
      mode: 'practice',
      startedAt: Date.now(),
      completedAt: null,
      status: 'in_progress',
      config: {
        ...sourceSession.config,
        mode: 'practice',
        questionCount: items.length,
        scope: 'wrong',
      },
      items,
      userAnswers: {},
      flaggedIds: [],
      totalQuestions: items.length,
      correctCount: 0,
      wrongCount: 0,
      unansweredCount: items.length,
      scorePercent: 0,
      durationSeconds: 0,
    };

    setActiveDeckId(deck.id);
    setActiveSession(wrongSession);
    setPlayerReviewMode(false);
    setView('player');
  };

  // Practice ALL accumulated wrong questions across an entire deck
  const handlePracticeDeckAllWrong = (deck: QuizDeck) => {
    const wrongSet = new Set(deck.wrongQuestionIds || []);
    const wrongQuestions = deck.questions.filter((q) => wrongSet.has(q.id));
    if (wrongQuestions.length === 0) {
      showToast('Tuyệt vời! Bạn không còn câu sai nào trong bộ đề này.');
      return;
    }

    const items = wrongQuestions.map((q) => ({
      questionId: q.id,
      optionOrder: orderQuestionOptions(
        q.options,
        settings.defaultShuffleOptions,
        settings.defaultPinAggregate
      ),
    }));

    const config: QuizConfig = {
      questionCount: items.length,
      scope: 'wrong',
      selectedChapters: [],
      shuffleQuestions: true,
      shuffleOptions: settings.defaultShuffleOptions,
      pinAggregateOptionsLast: settings.defaultPinAggregate,
      mode: 'practice',
      examDurationMinutes: Math.max(10, items.length),
      autoAdvanceOnCorrect: settings.defaultAutoAdvance,
    };

    const newSession: QuizSession = {
      id: generateId('sess'),
      deckId: deck.id,
      deckTitle: `${deck.title} (Tổng ôn câu sai)`,
      mode: 'practice',
      startedAt: Date.now(),
      completedAt: null,
      status: 'in_progress',
      config,
      items,
      userAnswers: {},
      flaggedIds: [],
      totalQuestions: items.length,
      correctCount: 0,
      wrongCount: 0,
      unansweredCount: items.length,
      scorePercent: 0,
      durationSeconds: 0,
    };

    setActiveDeckId(deck.id);
    setActiveSession(newSession);
    setPlayerReviewMode(false);
    setView('player');
  };

  const handleOpenDeckEditor = (deck: QuizDeck) => {
    setEditingDeckId(deck.id);
    setPendingParse({
      title: deck.title,
      fileName: deck.fileName,
      fileType: deck.fileType,
      questions: deck.questions,
      stats: deck.parseStats || {},
    });
    setView('preview');
  };

  const handleDeleteDeck = async (deck: QuizDeck) => {
    if (!window.confirm(`Xóa bộ đề "${deck.title}" khỏi thư viện?`)) return;
    await StorageService.deleteDeck(deck.id);
    setDecks((prev) => prev.filter((d) => d.id !== deck.id));
    if (activeDeckId === deck.id) setActiveDeckId(null);
    showToast(`Đã xóa bộ đề "${deck.title}".`);
  };

  const handleExportDeckJson = (deck: QuizDeck) => {
    const payload = {
      title: deck.title,
      exportedAt: new Date().toISOString(),
      questions: deck.questions.map((q) => ({
        originalNumber: q.originalNumber,
        chapter: q.chapter,
        code: q.code,
        question: q.question,
        options: q.options.map((o) => ({ id: o.id, text: o.text })),
        correctOptionId: q.correctOptionId,
        explanation: q.explanation,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${deck.title.replace(/[\\/:*?"<>|]/g, '_')}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Đã xuất bộ đề ra file JSON.');
  };

  const handleDeleteSession = async (sessionId: string) => {
    await StorageService.deleteSession(sessionId);
    setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    showToast('Đã xóa phiên làm bài khỏi lịch sử.');
  };

  const handleSaveSettings = async (next: AppSettings) => {
    setSettings(next);
    await StorageService.saveSettings(next);
    showToast('Đã lưu cài đặt.');
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-800 flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          {/* Brand */}
          <button
            type="button"
            onClick={() => setView('library')}
            className="flex items-center gap-2.5 text-left cursor-pointer group"
          >
            <div className="w-9 h-9 rounded-xl bg-[#2563EB] text-white flex items-center justify-center shadow-xs group-hover:bg-blue-700 transition">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <div className="text-base font-extrabold text-slate-900 leading-tight tracking-tight">
                SmartQuiz
              </div>
              <div className="text-[11px] font-medium text-slate-500 hidden sm:block">
                Luyện thi trắc nghiệm thông minh
              </div>
            </div>
          </button>

          {/* Navigation Tabs */}
          <nav className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setView('library')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer ${
                view === 'library' || view === 'preview' || view === 'setup'
                  ? 'bg-white text-[#2563EB] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BookOpen className="w-4 h-4" />
              <span>Thư viện đề</span>
              {decks.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-md bg-blue-50 text-blue-700 text-[11px] font-bold">
                  {decks.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setView('history')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer ${
                view === 'history'
                  ? 'bg-white text-[#2563EB] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <History className="w-4 h-4" />
              <span>Lịch sử</span>
              {sessions.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-md bg-slate-200/80 text-slate-700 text-[11px] font-bold">
                  {sessions.length}
                </span>
              )}
            </button>
          </nav>

          {/* Settings button */}
          <button
            type="button"
            onClick={() => setShowSettings(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold transition cursor-pointer"
          >
            <Settings className="w-4 h-4" />
            <span className="hidden sm:inline">Cài đặt</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {!isLoaded ? (
          <div className="py-20 text-center text-slate-400 text-sm">
            Đang tải thư viện từ IndexedDB...
          </div>
        ) : (
          <>
            {/* VIEW: LIBRARY & UPLOADER */}
            {view === 'library' && (
              <div className="space-y-8">
                <FileUploader
                  settings={settings}
                  onParsed={handleParsed}
                  onTrySample={() => void handleTrySample()}
                  onOpenSettings={() => setShowSettings(true)}
                />

                {/* Saved Decks Library */}
                <section className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-lg font-bold text-slate-900">
                        Thư viện đề cương đã lưu ({decks.length})
                      </h3>
                      <p className="text-xs text-slate-500">
                        Lưu trữ ngoại tuyến trên IndexedDB — mở lại làm bài ngay mà không cần tải lại file
                      </p>
                    </div>
                  </div>

                  {decks.length === 0 ? (
                    <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-10 text-center space-y-3">
                      <BookOpen className="w-10 h-10 mx-auto text-slate-300" />
                      <p className="text-sm font-semibold text-slate-700">
                        Chưa có bộ đề nào trong thư viện của bạn
                      </p>
                      <p className="text-xs text-slate-500 max-w-md mx-auto">
                        Kéo thả file PDF, Word (.docx), ảnh chụp hoặc bấm "Dùng thử ngay" để trải nghiệm ngay với 5 câu hỏi mẫu.
                      </p>
                      <button
                        type="button"
                        onClick={() => void handleTrySample()}
                        className="mt-2 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold transition cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        Dùng thử bộ đề mẫu (5 câu)
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {decks.map((deck) => {
                        const badge = FILE_TYPE_BADGE[deck.fileType] || FILE_TYPE_BADGE.text;
                        const attempted = deck.attemptedQuestionIds?.length || 0;
                        const wrong = deck.wrongQuestionIds?.length || 0;
                        const total = deck.questions.length;
                        const pct = total > 0 ? Math.round((attempted / total) * 100) : 0;

                        return (
                          <div
                            key={deck.id}
                            className="bg-white border border-slate-200 hover:border-blue-300 rounded-2xl p-5 shadow-xs transition flex flex-col justify-between gap-4"
                          >
                            <div className="space-y-3">
                              <div className="flex items-start justify-between gap-2">
                                <span
                                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg border text-[11px] font-bold ${badge.color}`}
                                >
                                  {badge.icon}
                                  {badge.label}
                                </span>
                                <span className="text-[11px] text-slate-400 inline-flex items-center gap-1">
                                  <Calendar className="w-3 h-3" />
                                  {formatDateTime(deck.createdAt)}
                                </span>
                              </div>

                              <div>
                                <h4 className="text-base font-bold text-slate-900 line-clamp-2">
                                  {deck.title}
                                </h4>
                                <p className="text-xs text-slate-500 mt-0.5 truncate">
                                  {deck.fileName}
                                </p>
                              </div>

                              {/* Progress bar */}
                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between text-xs">
                                  <span className="text-slate-600 font-medium">
                                    Tiến độ: <strong>{attempted}/{total}</strong> câu ({pct}%)
                                  </span>
                                  {wrong > 0 && (
                                    <span className="text-[#DC2626] font-semibold">
                                      {wrong} câu sai
                                    </span>
                                  )}
                                </div>
                                <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                  <div
                                    className="h-full bg-[#2563EB] rounded-full transition-all"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </div>
                            </div>

                            {/* Action Row */}
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActiveDeckId(deck.id);
                                    setView('setup');
                                  }}
                                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition cursor-pointer"
                                >
                                  <Play className="w-3.5 h-3.5 fill-current" />
                                  Làm bài ({total} câu)
                                </button>

                                {wrong > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => handlePracticeDeckAllWrong(deck)}
                                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-[#DC2626] border border-red-200 text-xs font-semibold transition cursor-pointer"
                                  >
                                    <Target className="w-3.5 h-3.5" />
                                    Ôn {wrong} câu sai
                                  </button>
                                )}
                              </div>

                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleOpenDeckEditor(deck)}
                                  className="p-2 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition cursor-pointer"
                                  title="Xem & chỉnh sửa câu hỏi"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleExportDeckJson(deck)}
                                  className="p-2 rounded-lg text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 transition cursor-pointer"
                                  title="Xuất file JSON sao lưu"
                                >
                                  <Download className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteDeck(deck)}
                                  className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
                                  title="Xóa bộ đề"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* VIEW: PREVIEW & QUICK EDIT */}
            {view === 'preview' && pendingParse && (
              <PreviewEditor
                initialData={pendingParse}
                isEditingExisting={Boolean(editingDeckId)}
                onSave={(t, qs, stats) => void handleSavePreview(t, qs, stats)}
                onCancel={() => {
                  setPendingParse(null);
                  setEditingDeckId(null);
                  setView(activeDeckId ? 'setup' : 'library');
                }}
              />
            )}

            {/* VIEW: QUIZ SETUP */}
            {view === 'setup' && activeDeck && (
              <QuizSetup
                deck={activeDeck}
                settings={settings}
                onStart={handleStartQuiz}
                onEditDeck={() => handleOpenDeckEditor(activeDeck)}
                onBack={() => setView('library')}
              />
            )}

            {/* VIEW: QUIZ PLAYER */}
            {view === 'player' && activeDeck && activeSession && (
              <QuizPlayer
                key={activeSession.id + (playerReviewMode ? '-review' : '')}
                deck={activeDeck}
                session={activeSession}
                initialReviewMode={playerReviewMode}
                onCompleteSession={(sess, outcomes) => void handleCompleteSession(sess, outcomes)}
                onRetrySameSet={handleRetrySameSet}
                onRetryWrongSet={handleRetrySessionWrong}
                onExit={() => setView(playerReviewMode ? 'history' : 'library')}
              />
            )}

            {/* VIEW: HISTORY DASHBOARD */}
            {view === 'history' && (
              <HistoryDashboard
                decks={decks}
                sessions={sessions}
                onReviewSession={handleReviewSession}
                onRetrySameSet={handleRetrySameSet}
                onRetrySessionWrong={handleRetrySessionWrong}
                onPracticeDeckAllWrong={handlePracticeDeckAllWrong}
                onDeleteSession={(id) => void handleDeleteSession(id)}
              />
            )}
          </>
        )}
      </main>

      {/* Settings Modal */}
      {showSettings && (
        <SettingsModal
          settings={settings}
          onSave={(next) => void handleSaveSettings(next)}
          onClose={() => setShowSettings(false)}
        />
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-sm px-4 py-3 rounded-2xl bg-slate-900 text-white text-sm font-medium shadow-lg animate-fade-in">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
