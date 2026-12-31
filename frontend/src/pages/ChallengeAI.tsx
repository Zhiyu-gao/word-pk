import React, { useEffect, useState } from 'react';
import { ArrowLeft, Bot, BookOpen, NotebookPen, Library, Play } from 'lucide-react';
import { vocabBookApi } from '../services/api';
import { useGame } from '../context/GameContext';
import type { VocabBook } from '../types';

interface ChallengeAIProps {
  onNavigate: (page: string) => void;
}

const DIFFICULTIES = [
  { level: 1, tier: '青铜', name: '简单', wordDesc: 'CET4 基础词汇', aiName: '青铜陪练', color: 'bg-emerald-500' },
  { level: 2, tier: '白银', name: '普通', wordDesc: 'CET4 核心词汇', aiName: '白银学徒', color: 'bg-sky-500' },
  { level: 3, tier: '黄金', name: '困难', wordDesc: 'CET6 词汇', aiName: '黄金词灵', color: 'bg-amber-500' },
  { level: 4, tier: '铂金', name: '挑战', wordDesc: 'TOEFL 词汇', aiName: '铂金考官', color: 'bg-orange-500' },
  { level: 5, tier: '钻石', name: '地狱', wordDesc: 'IELTS/GRE 词汇', aiName: '钻石词魔', color: 'bg-red-500' },
];

const ChallengeAI: React.FC<ChallengeAIProps> = ({ onNavigate }) => {
  const { user, selectedLevel, setNotification } = useGame();
  const [difficulty, setDifficulty] = useState(selectedLevel ?? 1);
  const [sourceMode, setSourceMode] = useState<'official' | 'mistakes' | 'custom'>('official');
  const [vocabBooks, setVocabBooks] = useState<VocabBook[]>([]);
  const [bookId, setBookId] = useState<number | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) return;
    vocabBookApi.list().then((response) => {
      if (response.success) {
        setVocabBooks(response.data);
        if (response.data.length) {
          setBookId(current => current ?? response.data[0].id);
        }
      }
    }).catch(() => {});
  }, [user]);

  const handleStart = () => {
    if (!user) {
      onNavigate('login');
      return;
    }
    if (sourceMode === 'custom' && bookId === null) {
      setError('请先选择一本词汇本');
      return;
    }
    const config = {
      ai_level: difficulty,
      source_mode: sourceMode,
      official_levels: sourceMode === 'official' ? [difficulty] : [],
      book_ids: sourceMode === 'custom' && bookId ? [bookId] : [],
    };
    setError('');
    sessionStorage.setItem('aiBattleConfig', JSON.stringify(config));
    setNotification(`挑战 AI 已开始：${DIFFICULTIES.find(item => item.level === difficulty)?.tier}难度`);
    onNavigate('ai-battle');
  };

  if (!user) {
    return (
      <div className="min-h-screen py-3 md:py-8 px-3 md:px-4">
        <div className="max-w-3xl mx-auto text-center">
          <div className="card py-10">
            <h1 className="text-2xl font-bold text-gray-800 mb-3">🤖 挑战 AI</h1>
            <p className="text-gray-600 mb-5">登录后即可选择难度挑战规则引擎 AI</p>
            <button
              onClick={() => onNavigate('login')}
              className="px-6 py-3 rounded-xl bg-primary-500 text-white font-semibold hover:bg-primary-600"
            >
              去登录
            </button>
          </div>
        </div>
      </div>
    );
  }

  const current = DIFFICULTIES.find(item => item.level === difficulty) ?? DIFFICULTIES[0];

  return (
    <div className="min-h-screen py-3 md:py-8 px-3 md:px-4">
      <div className="max-w-4xl mx-auto">
        <div className="text-center mb-6">
          <h1 className="text-2xl md:text-4xl font-bold text-white mb-2 drop-shadow-lg">🤖 挑战 AI</h1>
          <p className="text-white/80">选一个难度，同时决定词库难度和 AI 强度；AI 由规则引擎判定，答题零延迟</p>
        </div>

        <div className="card mb-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="text-xl font-bold text-gray-800">🎯 统一难度设置</h2>
            <span className="text-xs text-gray-500">词库难度与 AI 强度同步切换</span>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {DIFFICULTIES.map((item) => (
              <button
                key={item.level}
                onClick={() => setDifficulty(item.level)}
                className={`p-4 rounded-xl text-left transition-all duration-200 ${
                  difficulty === item.level
                    ? `${item.color} text-white scale-105 shadow-lg`
                    : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
                }`}
              >
                <div className="text-xs opacity-80">{item.tier}</div>
                <div className="font-bold text-lg">{item.name}</div>
                <div className="text-xs mt-1 opacity-90">{item.wordDesc}</div>
                <div className="text-xs mt-1.5 opacity-75">AI Lv.{item.level} · {item.aiName}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="card mb-4">
          <div className="text-sm font-semibold text-gray-700 mb-2">📚 词库来源</div>
          <div className="grid sm:grid-cols-3 gap-2">
            {([
              ['official', '官方词库', `使用当前所选难度（${current.tier}）`, BookOpen],
              ['mistakes', '我的错题本', '用待巩固错词挑战 AI', NotebookPen],
              ['custom', '我的词汇本', '选一本自建或 AI 强化词库', Library],
            ] as const).map(([mode, label, hint, Icon]) => (
              <button
                key={mode}
                onClick={() => setSourceMode(mode)}
                className={`px-3 py-3 rounded-lg border text-sm text-left transition-colors flex items-start gap-2 ${
                  sourceMode === mode
                    ? 'border-primary-500 bg-primary-50 text-primary-700'
                    : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                }`}
              >
                <Icon size={18} className="shrink-0 mt-0.5" />
                <span>
                  <span className="block font-semibold">{label}</span>
                  <span className="block text-xs opacity-75">{hint}</span>
                </span>
              </button>
            ))}
          </div>

          {sourceMode === 'custom' && (
            <div className="mt-3">
              {vocabBooks.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {vocabBooks.map((book) => (
                    <button
                      key={book.id}
                      onClick={() => setBookId(book.id)}
                      className={`px-3 py-2 rounded-lg border text-sm transition-colors ${
                        bookId === book.id
                          ? 'border-primary-500 bg-primary-50 text-primary-700'
                          : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                      }`}
                    >
                      {(book.kind === 'ai_generated' || book.kind === 'vocab_test') ? '✨ ' : ''}{book.name} ({book.word_count})
                    </button>
                  ))}
                </div>
              ) : (
                <div className="text-sm text-gray-500">还没有词汇本，可以先到「错题本」页生成 AI 强化词库，或到「词汇本」页面创建。</div>
              )}
            </div>
          )}
          {sourceMode === 'mistakes' && (
            <div className="mt-2 text-xs text-gray-500">将用错题本里「待巩固」的词出题（最多 10 题，不足按实际数量开局），答错的词也会自动收录。</div>
          )}
        </div>

        {error && <div className="mb-3 text-center text-sm text-red-100 bg-red-500/80 rounded-lg py-2 px-3">{error}</div>}

        <button
          onClick={handleStart}
          disabled={sourceMode === 'custom' && bookId === null}
          className={`w-full py-4 rounded-xl font-bold text-lg flex items-center justify-center gap-2 transition-all duration-200 ${
            !(sourceMode === 'custom' && bookId === null)
              ? 'bg-gradient-to-r from-primary-500 to-primary-600 text-white hover:from-primary-600 hover:to-primary-700 shadow-lg'
              : 'bg-gray-300 text-gray-500 cursor-not-allowed'
          }`}
        >
          <Bot size={22} />
          <span>开始挑战 AI（{current.tier} · Lv.{current.level}）</span>
          <Play size={18} />
        </button>

        <div className="mt-4 text-center">
          <button
            onClick={() => onNavigate('home')}
            className="inline-flex items-center gap-2 text-white/80 hover:text-white transition-colors"
          >
            <ArrowLeft size={18} />
            返回首页
          </button>
        </div>
      </div>
    </div>
  );
};

export default ChallengeAI;
