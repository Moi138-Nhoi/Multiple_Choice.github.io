import { openDB, DBSchema, IDBPDatabase } from 'idb';
import { AppSettings, QuizDeck, QuizSession } from '../types/quiz';

interface SmartQuizDB extends DBSchema {
  decks: {
    key: string;
    value: QuizDeck;
    indexes: { 'by-updated': number };
  };
  sessions: {
    key: string;
    value: QuizSession;
    indexes: { 'by-deck': string; 'by-started': number };
  };
  settings: {
    key: string;
    value: { key: string; value: AppSettings };
  };
}

const DB_NAME = 'smart-quiz-studio-db';
const DB_VERSION = 1;
const SETTINGS_KEY = 'app-settings';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

const DEPRECATED_GEMINI_MODELS = new Set([
  'gemini-2.5-flash',
  'gemini-2.0-flash',
  'gemini-2.5-pro',
  'gemini-1.5-flash',
  'gemini-1.5-pro',
]);

export const DEFAULT_SETTINGS: AppSettings = {
  geminiApiKey: '',
  geminiModel: DEFAULT_GEMINI_MODEL,
  defaultAutoAdvance: false,
  defaultShuffleOptions: true,
  defaultPinAggregate: true,
};

let dbPromise: Promise<IDBPDatabase<SmartQuizDB>> | null = null;

function getDB(): Promise<IDBPDatabase<SmartQuizDB>> {
  if (!dbPromise) {
    dbPromise = openDB<SmartQuizDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('decks')) {
          const deckStore = db.createObjectStore('decks', { keyPath: 'id' });
          deckStore.createIndex('by-updated', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('sessions')) {
          const sessionStore = db.createObjectStore('sessions', { keyPath: 'id' });
          sessionStore.createIndex('by-deck', 'deckId');
          sessionStore.createIndex('by-started', 'startedAt');
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'key' });
        }
      },
    });
  }
  return dbPromise;
}

export const StorageService = {
  async getAllDecks(): Promise<QuizDeck[]> {
    const db = await getDB();
    const decks = await db.getAll('decks');
    return decks.sort((a, b) => b.updatedAt - a.updatedAt);
  },

  async getDeck(id: string): Promise<QuizDeck | undefined> {
    const db = await getDB();
    return db.get('decks', id);
  },

  async saveDeck(deck: QuizDeck): Promise<QuizDeck> {
    const db = await getDB();
    const updated: QuizDeck = {
      ...deck,
      updatedAt: Date.now(),
    };
    await db.put('decks', updated);
    return updated;
  },

  async deleteDeck(id: string): Promise<void> {
    const db = await getDB();
    await db.delete('decks', id);
  },

  async updateDeckStats(
    deckId: string,
    outcomes: Array<{ questionId: string; isCorrect: boolean }>
  ): Promise<QuizDeck | undefined> {
    if (outcomes.length === 0) return undefined;
    const db = await getDB();
    const deck = await db.get('decks', deckId);
    if (!deck) return undefined;

    const attempted = new Set(deck.attemptedQuestionIds || []);
    const wrong = new Set(deck.wrongQuestionIds || []);
    const correct = new Set(deck.correctQuestionIds || []);

    for (const { questionId, isCorrect } of outcomes) {
      attempted.add(questionId);
      if (isCorrect) {
        correct.add(questionId);
        wrong.delete(questionId);
      } else {
        wrong.add(questionId);
      }
    }

    const updated: QuizDeck = {
      ...deck,
      attemptedQuestionIds: Array.from(attempted),
      wrongQuestionIds: Array.from(wrong),
      correctQuestionIds: Array.from(correct),
      updatedAt: Date.now(),
    };
    await db.put('decks', updated);
    return updated;
  },

  async getAllSessions(): Promise<QuizSession[]> {
    const db = await getDB();
    const sessions = await db.getAll('sessions');
    return sessions.sort((a, b) => b.startedAt - a.startedAt);
  },

  async getSessionsByDeck(deckId: string): Promise<QuizSession[]> {
    const db = await getDB();
    const sessions = await db.getAllFromIndex('sessions', 'by-deck', deckId);
    return sessions.sort((a, b) => b.startedAt - a.startedAt);
  },

  async saveSession(session: QuizSession): Promise<QuizSession> {
    const db = await getDB();
    await db.put('sessions', session);
    return session;
  },

  async deleteSession(id: string): Promise<void> {
    const db = await getDB();
    await db.delete('sessions', id);
  },

  async getSettings(): Promise<AppSettings> {
    try {
      const db = await getDB();
      const record = await db.get('settings', SETTINGS_KEY);
      if (record?.value) {
        const merged = { ...DEFAULT_SETTINGS, ...record.value };
        // Auto-migrate deprecated Gemini models to gemini-3.5-flash-lite
        if (!merged.geminiModel || DEPRECATED_GEMINI_MODELS.has(merged.geminiModel)) {
          merged.geminiModel = DEFAULT_GEMINI_MODEL;
          await db.put('settings', { key: SETTINGS_KEY, value: merged });
        }
        return merged;
      }
    } catch {
      // Fallback to default
    }
    return { ...DEFAULT_SETTINGS };
  },

  async saveSettings(settings: AppSettings): Promise<void> {
    const db = await getDB();
    await db.put('settings', { key: SETTINGS_KEY, value: settings });
  },

  async getStorageUsageEstimate(): Promise<{ usedMB: number; quotaMB: number } | null> {
    if (navigator.storage && navigator.storage.estimate) {
      try {
        const est = await navigator.storage.estimate();
        return {
          usedMB: Number(((est.usage || 0) / (1024 * 1024)).toFixed(2)),
          quotaMB: Number(((est.quota || 0) / (1024 * 1024)).toFixed(0)),
        };
      } catch {
        return null;
      }
    }
    return null;
  },
};
