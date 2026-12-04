import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  Key,
  Loader2,
  Save,
  Settings,
  X,
  Zap,
} from 'lucide-react';
import { AppSettings } from '../types/quiz';
import { testGeminiApiKey } from '../services/extractors/ocrExtractor';
import { DEFAULT_GEMINI_MODEL, StorageService } from '../services/StorageService';

interface SettingsModalProps {
  settings: AppSettings;
  onSave: (next: AppSettings) => void;
  onClose: () => void;
}

const PRESET_MODELS = [
  { id: 'gemini-3.5-flash-lite', label: 'gemini-3.5-flash-lite (Khuyên dùng — Mới nhất, siêu nhanh)' },
  { id: 'gemini-3.5-flash', label: 'gemini-3.5-flash (Cân bằng tốc độ & độ chính xác)' },
  { id: 'gemini-3.5-pro', label: 'gemini-3.5-pro (Độ chính xác cao nhất)' },
  { id: 'gemini-3-flash-preview', label: 'gemini-3-flash-preview' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({ settings, onSave, onClose }) => {
  const [draft, setDraft] = useState<AppSettings>(() => ({
    ...settings,
    geminiModel: settings.geminiModel || DEFAULT_GEMINI_MODEL,
  }));
  const [showKey, setShowKey] = useState(false);
  const [customModelMode, setCustomModelMode] = useState(
    () => !PRESET_MODELS.some((m) => m.id === (settings.geminiModel || DEFAULT_GEMINI_MODEL))
  );
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [storageInfo, setStorageInfo] = useState<{ usedMB: number; quotaMB: number } | null>(null);

  useEffect(() => {
    void StorageService.getStorageUsageEstimate().then(setStorageInfo);
  }, []);

  const handleTestKey = async () => {
    setTesting(true);
    setTestResult(null);
    const res = await testGeminiApiKey(draft.geminiApiKey, draft.geminiModel);
    setTestResult({ ok: res.ok, message: res.message });
    setTesting(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      ...draft,
      geminiApiKey: draft.geminiApiKey.trim(),
      geminiModel: draft.geminiModel.trim() || DEFAULT_GEMINI_MODEL,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-3xl border border-slate-200 max-w-lg w-full p-6 shadow-xl space-y-5 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <Settings className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900">Cài đặt hệ thống</h3>
              <p className="text-xs text-slate-500">Lưu hoàn toàn cục bộ trên trình duyệt của bạn</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Gemini API Key section */}
        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Key className="w-4 h-4 text-blue-600" />
              Gemini API Key (Interactions API)
            </div>
            <span className="px-2 py-0.5 rounded-md bg-blue-100 text-blue-700 text-[10px] font-bold">
              v1beta/interactions
            </span>
          </div>
          <p className="text-xs text-slate-500 leading-relaxed">
            Nhập API Key từ{' '}
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noreferrer"
              className="text-blue-600 underline hover:text-blue-700"
            >
              Google AI Studio
            </a>{' '}
            để đọc ảnh chụp bài kiểm tra và PDF scan với độ chính xác cao (tự nhận diện đáp án in
            đậm/highlight). Sử dụng chuẩn <strong>Interactions API</strong> mới nhất.
          </p>

          <div className="relative">
            <input
              type={showKey ? 'text' : 'password'}
              value={draft.geminiApiKey}
              onChange={(e) => {
                setDraft({ ...draft, geminiApiKey: e.target.value });
                setTestResult(null);
              }}
              placeholder="AIzaSy..."
              className="w-full pr-10 pl-3.5 py-2.5 rounded-xl bg-white border border-slate-300 text-sm font-mono focus:outline-none focus:border-blue-500"
            />
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          {/* Model selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-600">Model Gemini:</label>
              <button
                type="button"
                onClick={() => setCustomModelMode((v) => !v)}
                className="text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
              >
                {customModelMode ? 'Chọn từ danh sách sẵn' : 'Nhập mã model tùy chỉnh'}
              </button>
            </div>

            {customModelMode ? (
              <input
                type="text"
                value={draft.geminiModel}
                onChange={(e) => {
                  setDraft({ ...draft, geminiModel: e.target.value });
                  setTestResult(null);
                }}
                placeholder="gemini-3.5-flash-lite"
                className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-mono focus:outline-none focus:border-blue-500"
              />
            ) : (
              <select
                value={draft.geminiModel}
                onChange={(e) => {
                  setDraft({ ...draft, geminiModel: e.target.value });
                  setTestResult(null);
                }}
                className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-slate-700 focus:outline-none focus:border-blue-500"
              >
                {PRESET_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Live Test API Key button */}
          <div className="pt-1 flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={testing || !draft.geminiApiKey.trim()}
              onClick={() => void handleTestKey()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white hover:bg-blue-50 border border-slate-300 hover:border-blue-300 disabled:opacity-50 text-xs font-semibold text-slate-700 hover:text-blue-700 transition cursor-pointer"
            >
              {testing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Zap className="w-3.5 h-3.5 text-blue-600" />
              )}
              Kiểm tra kết nối API Key
            </button>
          </div>

          {testResult && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                testResult.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              {testResult.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-[#16A34A] mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 text-[#DC2626] mt-0.5" />
              )}
              <span className="leading-relaxed">{testResult.message}</span>
            </div>
          )}
        </div>

        {/* Default quiz behavior */}
        <div className="space-y-2.5">
          <div className="text-xs font-bold uppercase tracking-wide text-slate-500">
            Mặc định khi tạo đề mới
          </div>

          <label className="flex items-center justify-between gap-2 text-sm text-slate-700 cursor-pointer">
            <span>Mặc định đảo vị trí đáp án A/B/C/D</span>
            <input
              type="checkbox"
              checked={draft.defaultShuffleOptions}
              onChange={(e) => setDraft({ ...draft, defaultShuffleOptions: e.target.checked })}
              className="w-4 h-4 rounded border-slate-300 text-blue-600"
            />
          </label>

          <label className="flex items-center justify-between gap-2 text-sm text-slate-700 cursor-pointer">
            <span>Giữ cố định đáp án tổng hợp ở cuối</span>
            <input
              type="checkbox"
              checked={draft.defaultPinAggregate}
              onChange={(e) => setDraft({ ...draft, defaultPinAggregate: e.target.checked })}
              className="w-4 h-4 rounded border-slate-300 text-blue-600"
            />
          </label>

          <label className="flex items-center justify-between gap-2 text-sm text-slate-700 cursor-pointer">
            <span>Tự động chuyển câu sau khi chọn đúng (0.8s)</span>
            <input
              type="checkbox"
              checked={draft.defaultAutoAdvance}
              onChange={(e) => setDraft({ ...draft, defaultAutoAdvance: e.target.checked })}
              className="w-4 h-4 rounded border-slate-300 text-blue-600"
            />
          </label>
        </div>

        {/* IndexedDB usage info */}
        {storageInfo && (
          <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-blue-50/60 border border-blue-100 text-xs text-blue-800">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <Database className="w-3.5 h-3.5" />
              Dung lượng IndexedDB đang dùng
            </span>
            <span className="font-bold">
              {storageInfo.usedMB} MB / {storageInfo.quotaMB} MB
            </span>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-sm font-semibold shadow-xs cursor-pointer"
          >
            <Save className="w-4 h-4" />
            Lưu cài đặt
          </button>
        </div>
      </form>
    </div>
  );
};
