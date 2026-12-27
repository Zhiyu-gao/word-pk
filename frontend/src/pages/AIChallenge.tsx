import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle, Clock, Lock, RefreshCw, Star, Swords, Trophy, XCircle } from 'lucide-react';
import { aiApi } from '../services/api';
import { useGame } from '../context/GameContext';
import type { AIStage, AIStageAnswerResult, AIStageRun, AIStatus } from '../types';
import AIQuestionCard from '../components/AIQuestionCard';
import { getErrorResponseData } from '../services/errors';

interface AIChallengeProps {
  onNavigate: (page: string) => void;
}

const levelLabels: Record<number, string> = {
  1: 'Lv.1 基础',
  2: 'Lv.2 核心',
  3: 'Lv.3 困难',
  4: 'Lv.4 挑战',
  5: 'Lv.5 地狱',
};

const Stars: React.FC<{ count: number; size?: number }> = ({ count, size = 18 }) => (
  <span className="inline-flex items-center gap-0.5">
    {[1, 2, 3].map((item) => (
      <Star
        key={item}
        size={size}
        className={item <= count ? 'text-yellow-400 fill-yellow-400' : 'text-gray-300'}
      />
    ))}
  </span>
);

const AIChallenge: React.FC<AIChallengeProps> = ({ onNavigate }) => {
  const { user } = useGame();
  const [stages, setStages] = useState<AIStage[]>([]);
  const [aiInfo, setAiInfo] = useState<AIStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [startingId, setStartingId] = useState<number | null>(null);

  const [run, setRun] = useState<AIStageRun | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [scores, setScores] = useState({ user: 0, ai: 0, correct: 0 });
  const [timeLeft, setTimeLeft] = useState(13);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [result, setResult] = useState<AIStageAnswerResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const submitLock = useRef(false);

  const loadStages = useCallback(async () => {
    try {
      const response = await aiApi.stages();
      if (response.success) {
        setStages(response.data.stages);
        setAiInfo(response.data.ai);
      }
    } catch (err) {
      setError(getErrorResponseData(err).detail || '加载闯关地图失败，请确认已登录');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStages();
  }, [loadStages]);

  const applyRun = useCallback((data: AIStageRun) => {
    setRun(data);
    const firstUnanswered = data.rounds.findIndex((round) => !round.answered);
    setCurrentIndex(firstUnanswered >= 0 ? firstUnanswered : Math.max(0, data.rounds.length - 1));
    setScores({ user: data.score, ai: data.ai_score, correct: data.correct_count });
    setTimeLeft(data.stage.time_limit || 13);
    setSelectedOption(null);
    setResult(null);
    setError('');
    submitLock.current = false;
  }, []);

  const startStage = useCallback(async (stageId: number) => {
    if (startingId) return;
    setStartingId(stageId);
    setRestarting(true);
    try {
      const response = await aiApi.startStage(stageId);
      if (response.success) {
        applyRun(response.data);
      }
    } catch (err) {
      setError(getErrorResponseData(err).detail || '开始关卡失败');
    } finally {
      setStartingId(null);
      setRestarting(false);
    }
  }, [applyRun, startingId]);

  const completed = run?.status === 'completed';
  const currentRound = run?.rounds[currentIndex];
  const bossLabel = run?.stage.boss_name || 'AI 守关人';

  const handleAnswer = useCallback(async (option?: string) => {
    if (!run || !currentRound || submitLock.current || result || completed) return;
    submitLock.current = true;
    try {
      setSubmitting(true);
      setSelectedOption(option || null);
      const response = await aiApi.answerStage(run.run_id, currentRound.round_number, option, option ? timeLeft : 0);
      if (response.success) {
        const data = response.data;
        setResult(data);
        setScores({ user: data.score, ai: data.ai_score, correct: data.correct_count });
        if (data.is_completed) {
          const fresh = await aiApi.getRun(run.run_id);
          if (fresh.success) {
            setRun(fresh.data);
            setScores({ user: fresh.data.score, ai: fresh.data.ai_score, correct: fresh.data.correct_count });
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
  }, [run, currentRound, result, completed, timeLeft]);

  useEffect(() => {
    if (!run || completed || result || submitting || !currentRound) return;
    if (timeLeft <= 0) {
      handleAnswer();
      return;
    }
    const timer = window.setInterval(() => {
      setTimeLeft((seconds) => Math.max(0, seconds - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [run, completed, result, submitting, currentRound, timeLeft, handleAnswer]);

  useEffect(() => {
    if (!run || !result || result.is_completed) return;
    if (currentIndex >= run.rounds.length - 1) return;
    const timer = window.setTimeout(() => {
      setCurrentIndex((index) => Math.min(index + 1, run.rounds.length - 1));
      setResult(null);
      setSelectedOption(null);
      setTimeLeft(run.stage.time_limit || 13);
      submitLock.current = false;
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [run, result, currentIndex]);

  const backToMap = () => {
    setRun(null);
    setResult(null);
    setSelectedOption(null);
    setShowExitConfirm(false);
    loadStages();
  };

  if (!user) {
    return (
      <div className="min-h-screen py-8 px-4">
        <div className="card max-w-md mx-auto text-center">
          <Trophy className="mx-auto mb-4 text-yellow-500" size={56} />
          <p className="text-gray-700 mb-4">登录后即可挑战 AI 闯关</p>
          <button onClick={() => onNavigate('login')} className="btn-primary">去登录</button>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-white text-xl">加载闯关地图中...</div>
      </div>
    );
  }

  // ------------------------------------------------ 关卡内
  if (run) {
    if (completed) {
      const nextStage = stages.find((stage) => stage.stage_number === run.stage.stage_number + 1);
      const passLine = `答对 ${run.stage.pass_correct}/${run.stage.question_count} 题过关`;

      return (
        <div className="min-h-screen py-8 px-4">
          <div className="max-w-2xl mx-auto">
            <div className="flex items-center justify-between mb-6">
              <button onClick={backToMap} className="flex items-center gap-2 text-white/80 hover:text-white transition-colors">
                <ArrowLeft size={24} />
                <span>返回地图</span>
              </button>
              <div className="flex items-center gap-2 text-white font-semibold">
                <Trophy size={24} />
                <span>第 {run.stage.stage_number} 关 · {run.stage.name}</span>
              </div>
            </div>

            <div className="card text-center mb-6">
              {run.cleared ? (
                <Trophy className="mx-auto mb-4 text-yellow-500" size={64} />
              ) : (
                <XCircle className="mx-auto mb-4 text-red-400" size={64} />
              )}
              <h2 className="text-2xl font-bold text-gray-800 mb-1">
                {run.cleared ? '闯关成功！' : '闯关失败'}
              </h2>
              <p className="text-gray-500 text-sm mb-3">{passLine}</p>
              <div className="flex justify-center mb-3">
                <Stars count={run.stars} size={28} />
              </div>
              <div className="flex items-center justify-center gap-8 my-4">
                <div>
                  <div className="text-sm text-gray-500">我</div>
                  <div className="text-3xl font-bold text-primary-600">{run.score}</div>
                  <div className="text-xs text-gray-500">答对 {run.correct_count}/{run.stage.question_count}</div>
                </div>
                <div className="text-gray-400 font-semibold">VS</div>
                <div>
                  <div className="text-sm text-gray-500">{bossLabel}</div>
                  <div className="text-3xl font-bold text-orange-500">{run.ai_score}</div>
                  <div className="text-xs text-gray-500">答对 {run.ai_correct_count}/{run.stage.question_count}</div>
                </div>
              </div>
              {run.reward_granted > 0 && (
                <div className="p-3 bg-green-50 text-green-700 rounded-xl text-sm mb-3 font-semibold">
                  🎁 首次通关奖励 +{run.reward_granted} 积分
                </div>
              )}
              {run.ai_comment && (
                <div className="p-3 bg-orange-50 text-orange-700 rounded-xl text-sm mb-5">🤖 {run.ai_comment}</div>
              )}
              <div className="flex gap-3">
                <button onClick={backToMap} className="flex-1 py-3 bg-gray-100 text-gray-700 rounded-xl font-semibold hover:bg-gray-200 transition-colors">
                  返回地图
                </button>
                <button
                  onClick={() => startStage(run.stage.id)}
                  disabled={restarting}
                  className="flex-1 py-3 bg-primary-500 text-white rounded-xl font-semibold hover:bg-primary-600 transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  <RefreshCw size={18} />
                  {restarting ? '准备中...' : '再战本关'}
                </button>
              </div>
              {run.cleared && nextStage && (
                <button
                  onClick={() => startStage(nextStage.id)}
                  disabled={restarting}
                  className="mt-3 w-full py-3 bg-gradient-to-r from-orange-500 to-red-500 text-white rounded-xl font-bold hover:opacity-95 transition-opacity disabled:opacity-60"
                >
                  挑战下一关：第 {nextStage.stage_number} 关 {nextStage.name}
                </button>
              )}
            </div>

            <div className="card">
              <h3 className="text-lg font-bold text-gray-800 mb-4">本关词汇回顾</h3>
              <div className="space-y-3">
                {run.rounds.map((round) => (
                  <div key={round.round_number} className="p-4 bg-gray-50 rounded-xl border border-gray-100">
                    <div className="flex items-start justify-between gap-4 mb-3">
                      <div>
                        <div className="text-xs text-gray-400 mb-1">第 {round.round_number} 题</div>
                        <div className="text-xl font-bold text-gray-800">{round.word}</div>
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
                        <span className="truncate">{bossLabel}：{round.ai_correct ? `答对 +${round.ai_score}` : '答错'}</span>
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
      <div className="min-h-screen py-8 px-4">
        <div className="max-w-2xl mx-auto">
          <div className="flex items-center justify-between mb-6">
            <button onClick={() => setShowExitConfirm(true)} className="flex items-center gap-2 text-white/80 hover:text-white transition-colors">
              <ArrowLeft size={24} />
              <span>返回地图</span>
            </button>
            <div className="flex items-center gap-2 text-white font-semibold">
              <Swords size={24} />
              <span>第 {run.stage.stage_number} 关 · {run.stage.name}</span>
            </div>
          </div>

          <div className="card mb-4">
            <div className="text-xs text-gray-500 mb-1">{run.stage.description}</div>
            <div className="grid grid-cols-3 items-center gap-3 text-center mt-2">
              <div>
                <div className="text-sm text-gray-500">{user.nickname}</div>
                <div className="text-2xl font-bold text-primary-600">{scores.user}</div>
                <div className="text-xs text-gray-500">答对 {scores.correct}/{run.stage.question_count}</div>
              </div>
              <div className="text-gray-400 font-semibold flex flex-col items-center">
                <Swords size={18} />
                <span className="text-xs mt-1">过关需答对 {run.stage.pass_correct} 题</span>
              </div>
              <div>
                <div className="text-sm text-gray-500">🤖 {bossLabel}</div>
                <div className="text-2xl font-bold text-orange-500">{scores.ai}</div>
                <div className="text-xs text-gray-500">{run.stage.ai.name}</div>
              </div>
            </div>
          </div>

          <AIQuestionCard
            round={currentRound}
            roundIndex={currentIndex}
            totalRounds={run.rounds.length}
            timeLeft={timeLeft}
            selectedOption={selectedOption}
            result={result}
            submitting={submitting}
            aiLabel={bossLabel}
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
                  <h2 className="text-xl font-bold text-gray-800">放弃本次闯关？</h2>
                  <p className="text-gray-500 text-sm">本次进度不会保存。</p>
                </div>
              </div>
              <div className="flex gap-3">
                <button onClick={() => setShowExitConfirm(false)} className="flex-1 py-3 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors font-semibold">
                  继续闯关
                </button>
                <button onClick={backToMap} className="flex-1 py-3 bg-red-500 text-white rounded-lg hover:bg-red-600 transition-colors font-semibold">
                  确认退出
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ------------------------------------------------ 闯关地图
  const clearedCount = stages.filter((stage) => stage.progress.cleared).length;
  const totalStars = stages.reduce((sum, stage) => sum + stage.progress.stars, 0);

  return (
    <div className="min-h-screen py-8 px-4">
      <div className="max-w-4xl mx-auto">
        <div className="text-center mb-6">
          <h1 className="text-3xl md:text-4xl font-bold text-white mb-2 drop-shadow-lg">🏰 AI 闯关</h1>
          <p className="text-white/80">10 关进阶挑战，每一关都有 Qwen3.5-0.8B 化身守关 Boss 等你击败</p>
        </div>

        <div className="card mb-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-6">
              <div>
                <div className="text-xs text-gray-500">已通关</div>
                <div className="text-xl font-bold text-primary-600">{clearedCount}/{stages.length}</div>
              </div>
              <div>
                <div className="text-xs text-gray-500">累计星星</div>
                <div className="text-xl font-bold text-yellow-500">{totalStars}/{stages.length * 3}</div>
              </div>
            </div>
            <div className="text-right text-sm">
              {aiInfo?.online ? (
                <span className="inline-flex items-center gap-1.5 text-green-600">
                  <span className="w-2 h-2 rounded-full bg-green-500" />
                  本地模型在线：{aiInfo.model.split('/').pop()}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-orange-600">
                  <span className="w-2 h-2 rounded-full bg-orange-500" />
                  模型离线，Boss 由规则引擎代打
                </span>
              )}
              <div className="text-xs text-gray-400 mt-1">星级：1★ 通关 · 2★ 击败 Boss · 3★ 全对通关</div>
            </div>
          </div>
        </div>

        {error && <div className="mb-4 p-3 rounded-xl bg-red-50 text-red-600 text-sm">{error}</div>}

        <div className="grid md:grid-cols-2 gap-4">
          {stages.map((stage) => (
            <div
              key={stage.id}
              className={`card transition-all ${
                stage.unlocked ? 'hover:shadow-2xl' : 'opacity-60'
              }`}
            >
              <div className="flex items-start justify-between gap-3 mb-3">
                <div className="flex items-center gap-3">
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-white font-bold text-lg ${
                    stage.progress.cleared
                      ? 'bg-gradient-to-br from-green-400 to-green-600'
                      : stage.unlocked
                        ? 'bg-gradient-to-br from-orange-400 to-red-500'
                        : 'bg-gray-400'
                  }`}>
                    {stage.stage_number}
                  </div>
                  <div>
                    <div className="font-bold text-lg text-gray-800">第 {stage.stage_number} 关 · {stage.name}</div>
                    <div className="text-xs text-gray-500">{stage.description}</div>
                  </div>
                </div>
                {stage.progress.cleared ? (
                  <Stars count={stage.progress.stars} />
                ) : stage.unlocked ? (
                  <span className="text-xs bg-orange-100 text-orange-600 px-2 py-1 rounded-full whitespace-nowrap">可挑战</span>
                ) : (
                  <Lock size={20} className="text-gray-400 shrink-0" />
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 text-sm mb-4">
                <div className="bg-gray-50 rounded-lg px-3 py-2">
                  <span className="text-gray-500">守关 Boss：</span>
                  <span className="font-medium text-gray-800">🤖 {stage.boss_name}</span>
                </div>
                <div className="bg-gray-50 rounded-lg px-3 py-2">
                  <span className="text-gray-500">词库：</span>
                  <span className="font-medium text-gray-800">{levelLabels[stage.word_level] || `Lv.${stage.word_level}`}</span>
                </div>
                <div className="bg-gray-50 rounded-lg px-3 py-2">
                  <span className="text-gray-500">过关：</span>
                  <span className="font-medium text-gray-800">答对 {stage.pass_correct}/{stage.question_count}</span>
                </div>
                <div className="bg-gray-50 rounded-lg px-3 py-2">
                  <span className="text-gray-500">首通奖励：</span>
                  <span className="font-medium text-green-600">+{stage.reward_points} 积分</span>
                </div>
              </div>

              {stage.progress.cleared && (
                <div className="text-xs text-gray-500 mb-3">
                  最佳成绩：{stage.progress.best_correct}/{stage.question_count} 题 · {stage.progress.best_score} 分（Boss {stage.progress.best_ai_score} 分）
                </div>
              )}

              <button
                onClick={() => startStage(stage.id)}
                disabled={!stage.unlocked || startingId === stage.id}
                className={`w-full py-3 rounded-xl font-semibold transition-colors ${
                  !stage.unlocked
                    ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                    : stage.progress.cleared
                      ? 'bg-green-500 text-white hover:bg-green-600'
                      : 'bg-gradient-to-r from-orange-500 to-red-500 text-white hover:opacity-95'
                }`}
              >
                {!stage.unlocked
                  ? '通关上一关后解锁'
                  : startingId === stage.id
                    ? '准备中...'
                    : stage.progress.cleared
                      ? '再次挑战'
                      : '开始闯关'}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default AIChallenge;
