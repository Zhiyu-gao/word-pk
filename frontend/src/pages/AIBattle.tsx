import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Bot, CheckCircle, Clock, RefreshCw, Swords, Trophy, XCircle } from 'lucide-react';
import { aiApi } from '../services/api';
import { useGame } from '../context/GameContext';
import type { AIBattleAnswerResult, AIBattleInfo } from '../types';
import AIQuestionCard from '../components/AIQuestionCard';
import { getErrorResponseData } from '../services/errors';

interface AIBattleProps {
  onNavigate: (page: string) => void;
}

interface AIConfig {
  ai_level: number;
  source_mode: string;
  official_levels: number[];
  book_ids: number[];
}

const defaultConfig: AIConfig = {
  ai_level: 1,
  source_mode: 'official',
  official_levels: [1],
  book_ids: [],
};

const AIBattle: React.FC<AIBattleProps> = ({ onNavigate }) => {
  const { user } = useGame();
  const [battle, setBattle] = useState<AIBattleInfo | null>(null);
  const [config, setConfig] = useState<AIConfig>(defaultConfig);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [scores, setScores] = useState({ user: 0, ai: 0 });
  const [timeLeft, setTimeLeft] = useState(13);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [result, setResult] = useState<AIBattleAnswerResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [restarting, setRestarting] = useState(false);
  const [error, setError] = useState('');
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const submitLock = useRef(false);
  const initializedRef = useRef(false);

  const completed = battle?.status === 'completed';
  const currentRound = battle?.rounds[currentIndex];
  const aiLabel = battle?.ai_title || battle?.ai_name || 'AI 对手';

  const applyBattle = useCallback((data: AIBattleInfo) => {
    setBattle(data);
    const firstUnanswered = data.rounds.findIndex((round) => !round.answered);
    setCurrentIndex(firstUnanswered >= 0 ? firstUnanswered : Math.max(0, data.rounds.length - 1));
    setScores({ user: data.user_score, ai: data.ai_score });
    setTimeLeft(data.time_limit || 13);
    setSelectedOption(null);
    setResult(null);
    submitLock.current = false;
  }, []);

  const launch = useCallback(async (nextConfig: AIConfig) => {
    setError('');
    setLoading(true);
    try {
      const response = await aiApi.startBattle(nextConfig);
      if (response.success) {
        applyBattle(response.data);
      } else {
        setError('创建 AI 陪练失败');
      }
    } catch (err) {
      setError(getErrorResponseData(err).detail || '进入 AI 陪练失败，请确认已登录且后端已启动');
    } finally {
      setLoading(false);
      setRestarting(false);
    }
  }, [applyBattle]);

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    const init = async () => {
      const raw = sessionStorage.getItem('aiBattleConfig');
      if (raw) {
        sessionStorage.removeItem('aiBattleConfig');
        try {
          const parsed = { ...defaultConfig, ...JSON.parse(raw) } as AIConfig;
          setConfig(parsed);
          await launch(parsed);
          return;
        } catch (err) {
          console.error('解析 AI 陪练配置失败', err);
        }
      }
      // 没有新配置时，优先恢复上次未打完的对局；没有进行中的对局则直接按默认难度开一局
      try {
        const response = await aiApi.activeBattle();
        if (response.success && response.data) {
          const data = response.data;
          setConfig({
            ai_level: data.ai_level,
            source_mode: data.settings.source_mode,
            official_levels: data.settings.official_levels,
            book_ids: data.settings.book_ids,
          });
          applyBattle(data);
          setLoading(false);
          return;
        }
      } catch (err) {
        console.error('恢复 AI 陪练失败，按默认配置新开一局', err);
      }
      setConfig(defaultConfig);
      await launch(defaultConfig);
    };
    init();
  }, [applyBattle, launch]);

  const handleAnswer = useCallback(async (option?: string) => {
    if (!battle || !currentRound || submitLock.current || result || completed) return;
    submitLock.current = true;
    try {
      setSubmitting(true);
      setSelectedOption(option || null);
      const response = await aiApi.answerBattle(battle.battle_id, currentRound.round_number, option, option ? timeLeft : 0);
      if (response.success) {
        const data = response.data;
        setResult(data);
        setScores({ user: data.user_score, ai: data.ai_score });
        if (data.is_completed) {
          const fresh = await aiApi.getBattle(battle.battle_id);
          if (fresh.success) {
            setBattle(fresh.data);
            setScores({ user: fresh.data.user_score, ai: fresh.data.ai_score });
          }
        }
      } else {
        submitLock.current = false;
      }
    } catch (err) {
      setError(getErrorResponseData(err).detail || '提交答案失败');
      submitLock.current = false;
    } finally {
      setSubmitting(false);
    }
  }, [battle, currentRound, result, completed, timeLeft]);

  // 倒计时
  useEffect(() => {
    if (!battle || completed || result || submitting || !currentRound) return;
    if (timeLeft <= 0) {
      handleAnswer();
      return;
    }
    const timer = window.setInterval(() => {
      setTimeLeft((seconds) => Math.max(0, seconds - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [battle, completed, result, submitting, currentRound, timeLeft, handleAnswer]);

  // 双方都答完后自动进入下一题（终局由 completed 页面接管）
  useEffect(() => {
    if (!battle || !result || result.is_completed) return;
    if (currentIndex >= battle.rounds.length - 1) return;
    const timer = window.setTimeout(() => {
      setCurrentIndex((index) => Math.min(index + 1, battle.rounds.length - 1));
      setResult(null);
      setSelectedOption(null);
      setTimeLeft(battle.time_limit || 13);
      submitLock.current = false;
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [battle, result, currentIndex]);

  const handleRestart = async () => {
    if (restarting) return;
    setRestarting(true);
    await launch(config);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-white text-xl">AI 对手准备中...</div>
      </div>
    );
  }

  if (error && !battle) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4">
        <div className="card max-w-md w-full text-center">
          <XCircle className="mx-auto mb-4 text-red-500" size={56} />
          <p className="text-gray-700 mb-4">{error}</p>
          <button onClick={() => onNavigate('home')} className="btn-primary">返回首页</button>
        </div>
      </div>
    );
  }

  if (!battle) return null;

  if (completed) {
    const winnerText = battle.winner === 'user'
      ? '你赢了！'
      : battle.winner === 'ai'
        ? `${aiLabel} 获胜`
        : '平局';

    return (
      <div className="min-h-screen py-3 md:py-8 px-3 md:px-4">
        <div className="max-w-2xl mx-auto">
          <div className="flex items-center justify-between mb-6">
            <button onClick={() => onNavigate('home')} className="flex items-center gap-2 text-white/80 hover:text-white transition-colors">
              <ArrowLeft size={24} />
              <span>返回</span>
            </button>
            <div className="flex items-center gap-2 text-white font-semibold">
              <Bot size={24} />
              <span>AI 陪练</span>
            </div>
          </div>

          <div className="card text-center mb-6">
            <Trophy className="mx-auto mb-4 text-yellow-500" size={64} />
            <h2 className="text-2xl font-bold text-gray-800 mb-2">{winnerText}</h2>
            <div className="flex items-center justify-center gap-8 my-4">
              <div>
                <div className="text-sm text-gray-500">我</div>
                <div className="text-3xl font-bold text-primary-600">{battle.user_score}</div>
              </div>
              <div className="text-gray-500 font-semibold">VS</div>
              <div>
                <div className="text-sm text-gray-500">{aiLabel} · Lv.{battle.ai_level}</div>
                <div className="text-3xl font-bold text-orange-500">{battle.ai_score}</div>
              </div>
            </div>
            {battle.ai_comment && (
              <div className="p-3 bg-orange-50 text-orange-700 rounded-xl text-sm mb-5">
                🤖 {battle.ai_comment}
              </div>
            )}
            <div className="flex gap-3">
              <button onClick={() => onNavigate('home')} className="flex-1 py-3 bg-gray-100 text-gray-700 rounded-xl font-semibold hover:bg-gray-200 transition-colors">
                返回首页
              </button>
              <button
                onClick={handleRestart}
                disabled={restarting}
                className="flex-1 py-3 bg-primary-500 text-white rounded-xl font-semibold hover:bg-primary-600 transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
              >
                <RefreshCw size={18} />
                {restarting ? '准备中...' : '再来一局'}
              </button>
            </div>
          </div>

          <div className="card">
            <h3 className="text-lg font-bold text-gray-800 mb-4">本场词汇回顾</h3>
            <div className="space-y-3">
              {battle.rounds.map((round) => (
                <div key={round.round_number} className="p-4 bg-gray-50 rounded-xl border border-gray-100">
                  <div className="flex items-start justify-between gap-4 mb-3">
                    <div>
                      <div className="text-xs text-gray-500 mb-1 whitespace-nowrap">第 {round.round_number} 题 · Lv.{round.level}</div>
                      <div className="text-xl font-bold text-gray-800">{round.word}</div>
                      {round.phonetic && <div className="text-sm text-gray-500 mt-1">{round.phonetic}</div>}
                    </div>
                    <div className="text-right">
                      <div className="text-sm text-gray-500">释义</div>
                      <div className="font-semibold text-primary-600">{round.meaning}</div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-sm">
                    <div className={`flex items-center gap-2 px-3 py-2 rounded-lg ${round.user_correct ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                      {round.user_correct ? <CheckCircle size={16} /> : <XCircle size={16} />}
                      <span>我：{round.user_correct ? `答对 +${round.user_score}` : '未答对'}</span>
                    </div>
                    <div className={`flex items-center gap-2 px-3 py-2 rounded-lg ${round.ai_correct ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                      {round.ai_correct ? <CheckCircle size={16} /> : <XCircle size={16} />}
                      <span className="truncate">AI：{round.ai_correct ? `答对 +${round.ai_score}` : '答错'}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!currentRound) return null;

  return (
    <div className="min-h-screen py-3 md:py-8 px-3 md:px-4">
      <div className="max-w-2xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <button onClick={() => setShowExitConfirm(true)} className="flex items-center gap-2 text-white/80 hover:text-white transition-colors">
            <ArrowLeft size={24} />
            <span>返回</span>
          </button>
          <div className="flex items-center gap-2 text-white font-semibold">
            <Bot size={24} />
            <span>AI 陪练 · {battle.ai.name}</span>
          </div>
        </div>

        <div className="card mb-6">
          <div className="grid grid-cols-3 items-center gap-3 text-center">
            <div>
              <div className="text-sm text-gray-500">{user?.nickname || '我'}</div>
              <div className="text-2xl font-bold text-primary-600">{scores.user}</div>
            </div>
            <div className="text-gray-500 font-semibold flex flex-col items-center">
              <Swords size={18} />
              <span className="text-xs mt-0.5">第 {currentIndex + 1}/{battle.rounds.length} 题</span>
            </div>
            <div>
              <div className="text-sm text-gray-500">🤖 {aiLabel} · Lv.{battle.ai_level}</div>
              <div className="text-2xl font-bold text-orange-500">{scores.ai}</div>
            </div>
          </div>
        </div>

        <AIQuestionCard
          round={currentRound}
          roundIndex={currentIndex}
          totalRounds={battle.rounds.length}
          timeLeft={timeLeft}
          selectedOption={selectedOption}
          result={result}
          submitting={submitting}
          aiLabel={aiLabel}
          onAnswer={handleAnswer}
        />

        {result && !result.is_completed && (
          <div className="mt-4 p-3 rounded-xl bg-white/90 text-gray-600 text-sm flex items-center gap-2">
            <Clock size={18} />
            <span>正在进入下一题...</span>
          </div>
        )}
        {error && <div className="mt-3 text-sm text-red-200">{error}</div>}
      </div>

      {showExitConfirm && (
        <div className="fixed inset-0 z-[70] bg-black/50 flex items-center justify-center px-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center">
                <XCircle className="text-red-600" size={24} />
              </div>
              <div>
                <h2 className="text-xl font-bold text-gray-800">确认退出本局？</h2>
                <p className="text-gray-500 text-sm">退出后本局不结算，可以回首页重新开始。</p>
              </div>
            </div>
            <div className="flex gap-3">
              <button onClick={() => setShowExitConfirm(false)} className="flex-1 py-3 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors font-semibold">
                继续对战
              </button>
              <button onClick={() => onNavigate('home')} className="flex-1 py-3 bg-red-500 text-white rounded-lg hover:bg-red-600 transition-colors font-semibold">
                确认退出
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AIBattle;
