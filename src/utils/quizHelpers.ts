import {
  QuizConfig,
  QuizDeck,
  QuizOption,
  QuizQuestion,
  QuizSession,
  RenderedQuestionItem,
} from '../types/quiz';

export function generateId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const AGGREGATE_OPTION_PATTERNS: RegExp[] = [
  /cả\s*(hai|ba|bốn|2|3|4)\s*(phương\s*án|đáp\s*án|ý|câu|lựa\s*chọn)/i,
  /tất\s*cả\s*(các\s*)?(phương\s*án|đáp\s*án|ý|câu|lựa\s*chọn|nội\s*dung|đều)/i,
  /tất\s*cả\s*đều\s*(đúng|sai)/i,
  /(các|những)\s*(phương\s*án|đáp\s*án|ý|câu)\s*(trên|kia)\s*đều/i,
  /cả\s*[a-d]\s*(,\s*[a-d])*\s*(và|&)\s*[a-d]/i,
  /^[a-d]\s*,\s*[a-d](\s*,\s*[a-d])?\s*(và\s*[a-d]\s*)?(đều\s*)?(đúng|sai)/i,
  /không\s*có\s*(phương\s*án|đáp\s*án|câu|ý)\s*nào\s*(đúng|phù\s*hợp)/i,
  /đáp\s*án\s*khác/i,
  /phương\s*án\s*khác/i,
  /all\s+of\s+the\s+above/i,
  /none\s+of\s+the\s+above/i,
  /both\s+[a-d]\s+and\s+[a-d]/i,
];

export function isAggregateOption(text: string): boolean {
  const cleaned = text.trim();
  return AGGREGATE_OPTION_PATTERNS.some((re) => re.test(cleaned));
}

export function orderQuestionOptions(
  options: QuizOption[],
  shuffleOptions: boolean,
  pinAggregateLast: boolean
): string[] {
  const ids = options.map((o) => o.id);
  if (!shuffleOptions) {
    return ids;
  }

  if (!pinAggregateLast) {
    return shuffleArray(ids);
  }

  const normal: string[] = [];
  const pinned: string[] = [];

  for (const opt of options) {
    if (isAggregateOption(opt.text)) {
      pinned.push(opt.id);
    } else {
      normal.push(opt.id);
    }
  }

  return [...shuffleArray(normal), ...pinned];
}

export function getDeckChapters(deck: QuizDeck): Array<{ name: string; count: number }> {
  const map = new Map<string, number>();
  for (const q of deck.questions) {
    const ch = q.chapter?.trim() || 'Chưa phân chương';
    map.set(ch, (map.get(ch) || 0) + 1);
  }
  return Array.from(map.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => {
      if (a.name === 'Chưa phân chương') return 1;
      if (b.name === 'Chưa phân chương') return -1;
      return a.name.localeCompare(b.name, 'vi', { numeric: true });
    });
}

export function filterQuestionsByConfig(deck: QuizDeck, config: QuizConfig): QuizQuestion[] {
  const attemptedSet = new Set(deck.attemptedQuestionIds || []);
  const wrongSet = new Set(deck.wrongQuestionIds || []);

  switch (config.scope) {
    case 'chapters': {
      if (config.selectedChapters.length === 0) return deck.questions;
      const selected = new Set(config.selectedChapters);
      return deck.questions.filter((q) => {
        const ch = q.chapter?.trim() || 'Chưa phân chương';
        return selected.has(ch);
      });
    }
    case 'unanswered':
      return deck.questions.filter((q) => !attemptedSet.has(q.id));
    case 'wrong':
      return deck.questions.filter((q) => wrongSet.has(q.id));
    case 'all':
    default:
      return deck.questions;
  }
}

export function buildQuizItems(deck: QuizDeck, config: QuizConfig): RenderedQuestionItem[] {
  let pool = filterQuestionsByConfig(deck, config);
  if (config.shuffleQuestions) {
    pool = shuffleArray(pool);
  }
  const count = Math.min(Math.max(1, config.questionCount), pool.length);
  const selected = pool.slice(0, count);

  return selected.map((q) => ({
    questionId: q.id,
    optionOrder: orderQuestionOptions(
      q.options,
      config.shuffleOptions,
      config.pinAggregateOptionsLast
    ),
  }));
}

export function buildRetryItemsFromSession(
  deck: QuizDeck,
  sourceSession: QuizSession,
  onlyWrong: boolean,
  reshuffleOptions = false
): RenderedQuestionItem[] {
  const questionMap = new Map(deck.questions.map((q) => [q.id, q]));
  const items: RenderedQuestionItem[] = [];

  for (const item of sourceSession.items) {
    const q = questionMap.get(item.questionId);
    if (!q) continue;

    if (onlyWrong) {
      const userAns = sourceSession.userAnswers[item.questionId];
      // Include answered wrong OR unanswered (if no answer was selected)
      if (userAns && userAns === q.correctOptionId) continue;
    }

    items.push({
      questionId: item.questionId,
      optionOrder: reshuffleOptions
        ? orderQuestionOptions(q.options, true, sourceSession.config.pinAggregateOptionsLast)
        : item.optionOrder,
    });
  }

  return items;
}

export function evaluateSession(
  deck: QuizDeck,
  items: RenderedQuestionItem[],
  userAnswers: Record<string, string>
): {
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  scorePercent: number;
} {
  const qMap = new Map(deck.questions.map((q) => [q.id, q]));
  let correctCount = 0;
  let wrongCount = 0;
  let unansweredCount = 0;

  for (const item of items) {
    const q = qMap.get(item.questionId);
    const chosen = userAnswers[item.questionId];
    if (!chosen) {
      unansweredCount++;
    } else if (q && q.correctOptionId && chosen === q.correctOptionId) {
      correctCount++;
    } else {
      wrongCount++;
    }
  }

  const total = items.length || 1;
  const scorePercent = Math.round((correctCount / total) * 100);
  return { correctCount, wrongCount, unansweredCount, scorePercent };
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatDateTime(ts: number): string {
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ts));
}

export const DISPLAY_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
