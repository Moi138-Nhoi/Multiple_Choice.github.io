export interface QuizOption {
  id: string; // 'A', 'B', 'C', 'D', ...
  text: string;
  isBold?: boolean;
  isUnderline?: boolean;
  isHighlighted?: boolean;
  hasDistinctColor?: boolean;
  colorHex?: string;
}

export type AnswerDetectionSource =
  | 'inline-label'
  | 'visual-style'
  | 'answer-table'
  | 'manual'
  | 'json'
  | 'ai-ocr'
  | 'none';

export interface QuizQuestion {
  id: string;
  originalNumber?: number;
  question: string;
  options: QuizOption[];
  correctOptionId: string | null; // e.g. 'A', 'B', 'C', 'D'
  chapter?: string; // e.g. 'Chương 1', 'C1-THI-243'
  code?: string; // e.g. 'C1-THI-243'
  explanation?: string;
  detectionSource?: AnswerDetectionSource;
  warnings?: string[];
}

export interface QuizDeck {
  id: string;
  title: string;
  fileName: string;
  fileType: 'pdf' | 'docx' | 'image' | 'text' | 'json' | 'sample';
  createdAt: number;
  updatedAt: number;
  questions: QuizQuestion[];
  /** Question IDs the user has answered at least once */
  attemptedQuestionIds: string[];
  /** Question IDs the user most recently got wrong (or ever got wrong & not yet mastered) */
  wrongQuestionIds: string[];
  /** Question IDs the user has answered correctly */
  correctQuestionIds: string[];
  /** Parser summary metadata */
  parseStats?: {
    totalPages?: number;
    removedHeadersFooters?: number;
    detectedByInline?: number;
    detectedByStyle?: number;
    detectedByTable?: number;
    missingAnswers?: number;
  };
}

export type QuizMode = 'practice' | 'exam';

export type QuestionScope = 'all' | 'chapters' | 'unanswered' | 'wrong';

export interface QuizConfig {
  questionCount: number;
  scope: QuestionScope;
  selectedChapters: string[];
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  pinAggregateOptionsLast: boolean;
  mode: QuizMode;
  examDurationMinutes: number;
  autoAdvanceOnCorrect: boolean;
}

export interface RenderedQuestionItem {
  questionId: string;
  /** Ordered option IDs (original IDs) as displayed in this session */
  optionOrder: string[];
}

export interface QuizSession {
  id: string;
  deckId: string;
  deckTitle: string;
  mode: QuizMode;
  startedAt: number;
  completedAt: number | null;
  status: 'in_progress' | 'completed';
  config: QuizConfig;
  items: RenderedQuestionItem[];
  /** Map from questionId -> chosen original optionId */
  userAnswers: Record<string, string>;
  /** Question IDs flagged for review */
  flaggedIds: string[];
  totalQuestions: number;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  scorePercent: number;
  durationSeconds: number;
}

export interface AppSettings {
  geminiApiKey: string;
  geminiModel: string;
  defaultAutoAdvance: boolean;
  defaultShuffleOptions: boolean;
  defaultPinAggregate: boolean;
}

export interface ParseProgress {
  stage: string;
  percent: number;
  detail?: string;
}

export interface ParseResult {
  title: string;
  fileName: string;
  fileType: QuizDeck['fileType'];
  questions: QuizQuestion[];
  rawTextPreview?: string;
  stats: NonNullable<QuizDeck['parseStats']>;
}
