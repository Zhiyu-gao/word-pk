import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle, Clock, Swords, Trophy, XCircle } from 'lucide-react';
import { duelApi } from '../services/api';
import { useGame } from '../context/GameContext';
import type { DuelStartResponse } from '../types';
import { getErrorResponseData } from '../services/errors';

interface DuelBattleProps {
  onNavigate: (page: string) => void;
}

interface DuelStatusData {
  duel_id: number;
  challenger: { id: number; nickname: string; score: number };
  challenged: { id: number; nickname: string; score: number };
  status: string;
  winner: number | null;
  rounds: {
    round_number: number;
    word: string;
    challenger_answered: boolean;
    challenged_answered: boolean;
    challenger_correct: boolean;
    challenged_correct: boolean;
    meaning?: string | null;
  }[];
}

const DuelBattle: React.FC<DuelBattleProps> = ({ onNavigate }) => {
  const { user } = useGame();
  const [duel, setDuel] = useState<DuelStartResponse | null>(null);
  const [status, setStatus] = useState<DuelStatusData | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [result, setResult] = useState<{ isCorrect: boolean; correctMeaning: string; timedOut: boolean; score: number; timeBonus: number } | null>(null);
  const [timeLeft, setTimeLeft] = useState(13);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [showForfeitConfirm, setShowForfeitConfirm] = useState(false);
  const [forfeiting, setForfeiting] = useState(false);
  const [error, setError] = useState('');

  const duelId = useMemo(() => Number(sessionStorage.getItem('activeDuelId')), []);
  const currentRound = duel?.rounds[currentIndex];
  const isChallenger = user?.id === duel?.challenger.id;
  const myScore = status
    ? (isChallenger ? status.challenger.score : status.challenged.score)
    : 0;
  const opponentScore = status
    ? (isChallenger ? status.challenged.score : status.challenger.score)
    : 0;
  const opponentName = duel
    ? (isChallenger ? duel.challenged.nickname : duel.challenger.nickname)
    : '对方';
  const currentStatusRound = status?.rounds[currentIndex];
  const myAnswered = Boolean(currentStatusRound && (isChallenger ? currentStatusRound.challenger_answered : currentStatusRound.challenged_answered));
  const bothAnswered = Boolean(currentStatusRound?.challenger_answered && currentStatusRound?.challenged_answered);
  const myAnsweredAll = Boolean(status?.rounds.length && status.rounds.every(round => (
    isChallenger ? round.challenger_answered : round.challenged_answered
  )));

  const refreshStatus = useCallback(async (id = duelId) => {
    if (!id) return;
    const response = await duelApi.status(id);
    if (response.success) {
      setStatus(response.data as DuelStatusData);
    }
  }, [duelId]);

  const handleBack = () => {
    if (status?.status === 'completed') {
      sessionStorage.removeItem('activeDuelId');
      onNavigate('home');
      return;
    }
    setShowForfeitConfirm(true);
  };

  const handleForfeit = async () => {
    if (!duelId || forfeiting) return;

    try {
      setForfeiting(true);
      const response = await duelApi.forfeit(duelId);
      if (response.success) {
        await refreshStatus(duelId);
        setShowForfeitConfirm(false);
      }
    } catch (err) {
      setError(getErrorResponseData(err).detail || '退出对战失败');
    } finally {
      setForfeiting(false);
    }
  };

  useEffect(() => {
    const start = async () => {
      if (!duelId) {
        setError('没有找到对战信息');
        setLoading(false);
        return;
      }

      try {
        const response = await duelApi.start(duelId);
        if (response.success) {
          setDuel(response.data);
          await refreshStatus(duelId);
        }
      } catch (err) {
        setError(getErrorResponseData(err).detail || '进入对战失败');
      } finally {
        setLoading(false);
      }
    };

    start();
  }, [duelId, refreshStatus]);

  useEffect(() => {
    const handleWsMessage = (event: Event) => {
      const message = (event as CustomEvent).detail;
      if (!message?.data || message.data.duel_id !== duelId) return;

      if (['duel_answered', 'duel_forfeited', 'duel_started'].includes(message.type)) {
        refreshStatus(duelId);
      }
    };

    window.addEventListener('wordpk-ws', handleWsMessage);
    return () => window.removeEventListener('wordpk-ws', handleWsMessage);
  }, [duelId, refreshStatus]);

  const handleRoundAnswer = useCallback(async (option?: string) => {
    if (!duel || !currentRound || submitting || result || myAnswered) return;

    try {
      setSubmitting(true);
      setSelectedOption(option || null);
      const response = await duelApi.answer(duel.duel_id, currentRound.round_number, option);
      if (response.success) {
        setResult({
          isCorrect: response.data.is_correct,
          correctMeaning: response.data.correct_meaning,
          timedOut: !option,
          score: response.data.score,
          timeBonus: response.data.time_bonus,
        });
        await refreshStatus(duel.duel_id);
      }
    } catch (err) {
      setError(getErrorResponseData(err).detail || '提交答案失败');
    } finally {
      setSubmitting(false);
    }
  }, [duel, currentRound, submitting, result, myAnswered, refreshStatus]);

  useEffect(() => {
    if (!currentRound) return;
    setTimeLeft(currentRound.time_limit);
    setSelectedOption(null);
    setResult(null);
    setError('');
  }, [currentRound]);

  useEffect(() => {
    if (!currentRound || myAnswered || submitting || result || status?.status === 'completed') return;

    if (timeLeft <= 0) {
      handleRoundAnswer();
      return;
    }

    const timer = window.setInterval(() => {
      setTimeLeft((seconds) => Math.max(0, seconds - 1));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [currentRound, myAnswered, submitting, result, status?.status, timeLeft, handleRoundAnswer]);

  useEffect(() => {
    if (!duel || !currentRound || !bothAnswered || currentIndex >= duel.rounds.length - 1) return;

    const timer = window.setTimeout(() => {
      setCurrentIndex((index) => Math.min(index + 1, duel.rounds.length - 1));
    }, 900);

    return () => window.clearTimeout(timer);
  }, [duel, currentRound, bothAnswered, currentIndex]);

  useEffect(() => {
    if (status?.status === 'completed') return;

    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '退出会直接判负，确定离开吗？';
    };

    window.addEventListener('beforeunload', warnBeforeUnload);
    return () => window.removeEventListener('beforeunload', warnBeforeUnload);
  }, [status?.status]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-white text-xl">进入对战中...</div>
      </div>
    );
  }

  if (error && !duel) {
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

  if (!duel || !currentRound) return null;

  const completed = status?.status === 'completed';

  return (
    <div className="min-h-screen py-3 md:py-8 px-3 md:px-4">
      <div className="max-w-2xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <button
            onClick={handleBack}
            className="flex items-center gap-2 text-white/80 hover:text-white transition-colors"
          >
            <ArrowLeft size={24} />
            <span>返回</span>
          </button>
          <div className="flex items-center gap-2 text-white font-semibold">
            <Swords size={24} />
            <span>双人对战</span>
          </div>
        </div>

        <div className="card mb-6">
          <div className="grid grid-cols-3 items-center gap-3 text-center">
            <div>
              <div className="text-sm text-gray-500">我</div>
              <div className="text-2xl font-bold text-primary-600">{myScore}</div>
            </div>
            <div className="text-gray-400 font-semibold">VS</div>
            <div>
              <div className="text-sm text-gray-500">{opponentName}</div>
              <div className="text-2xl font-bold text-orange-500">{opponentScore}</div>
            </div>
          </div>
        </div>

        {completed ? (
          <>
            <div className="card text-center mb-6">
              <Trophy className="mx-auto mb-4 text-yellow-500" size={64} />
              <h2 className="text-2xl font-bold text-gray-800 mb-2">对战结束</h2>
              <p className="text-gray-600 mb-6">
                {status?.winner === user?.id
                  ? '你赢了！'
                  : status?.winner
                    ? `${opponentName} 获胜`
                    : '平局'}
              </p>
              <button
                onClick={() => {
                  sessionStorage.removeItem('activeDuelId');
                  onNavigate('home');
                }}
                className="btn-primary"
              >
                返回首页
              </button>
            </div>

            <div className="card">
              <h3 className="text-lg font-bold text-gray-800 mb-4">本场词汇回顾</h3>
              <div className="space-y-3">
                {duel.rounds.map((round, index) => {
                  const roundStatus = status?.rounds.find(item => item.round_number === round.round_number);
                  const myCorrect = isChallenger ? roundStatus?.challenger_correct : roundStatus?.challenged_correct;
                  const opponentCorrect = isChallenger ? roundStatus?.challenged_correct : roundStatus?.challenger_correct;

                  return (
                    <div
                      key={round.round_number}
                      className="p-4 bg-gray-50 rounded-xl border border-gray-100"
                    >
                      <div className="flex items-start justify-between gap-4 mb-3">
                        <div>
                          <div className="text-xs text-gray-400 mb-1">第 {index + 1} 题</div>
                          <div className="text-xl font-bold text-gray-800">{round.word}</div>
                          {round.phonetic && <div className="text-sm text-gray-500 mt-1">{round.phonetic}</div>}
                        </div>
                        <div className="text-right">
                          <div className="text-sm text-gray-500">释义</div>
                          <div className="font-semibold text-primary-600">{status?.rounds.find(item => item.round_number === round.round_number)?.meaning}</div>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-sm">
                        <div className={`flex items-center gap-2 px-3 py-2 rounded-lg ${
                          myCorrect ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                        }`}>
                          {myCorrect ? <CheckCircle size={16} /> : <XCircle size={16} />}
                          <span>我：{myCorrect ? '答对' : '未答对'}</span>
                        </div>
                        <div className={`flex items-center gap-2 px-3 py-2 rounded-lg ${
                          opponentCorrect ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                        }`}>
                          {opponentCorrect ? <CheckCircle size={16} /> : <XCircle size={16} />}
                          <span>{opponentName}：{opponentCorrect ? '答对' : '未答对'}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        ) : myAnsweredAll ? (
          <div className="card text-center">
            <Clock className="mx-auto mb-4 text-orange-500" size={56} />
            <h2 className="text-xl font-bold text-gray-800 mb-2">已完成作答</h2>
            <p className="text-gray-500">正在等待 {opponentName} 完成...</p>
          </div>
        ) : (
          <>
            <div className="card mb-6">
              <div className="flex items-center justify-between mb-4">
                <span className="text-sm text-gray-500">第 {currentIndex + 1}/{duel.rounds.length} 题</span>
                <div className={`flex items-center gap-2 ${timeLeft <= 3 && !myAnswered ? 'animate-pulse-fast' : ''}`}>
                  <Clock size={24} className={timeLeft > 7 ? 'text-green-500' : timeLeft > 3 ? 'text-yellow-500' : 'text-red-500'} />
                  <span className={`text-2xl font-bold ${timeLeft > 7 ? 'text-green-500' : timeLeft > 3 ? 'text-yellow-500' : 'text-red-500'}`}>
                    {timeLeft}s
                  </span>
                </div>
              </div>
              <div className="text-center">
                <div className="text-5xl font-bold text-gray-800 mb-3">{currentRound.word}</div>
                {currentRound.phonetic && (
                  <div className="text-gray-500">{currentRound.phonetic}</div>
                )}
                <p className="text-gray-500 mt-3">请选择正确的中文释义</p>
              </div>
            </div>

            <div className="card">
              <div className="space-y-3">
                {currentRound.options.map((option, index) => {
                  const isSelected = selectedOption === option;
                  const isCorrectOption = result && option === result.correctMeaning;
                  const isWrongSelection = result && isSelected && !result.isCorrect;
                  const stateClass = isCorrectOption
                    ? 'correct'
                    : isWrongSelection
                      ? 'wrong'
                      : '';

                  return (
                    <button
                      key={`${currentRound.round_number}-${option}`}
                      type="button"
                      onClick={() => handleRoundAnswer(option)}
                      disabled={myAnswered || submitting}
                      className={`option-btn ${stateClass} ${myAnswered ? 'cursor-default' : ''}`}
                    >
                      <span className="font-medium">{String.fromCharCode(65 + index)}. {option}</span>
                    </button>
                  );
                })}
              </div>

              {error && <div className="mt-3 text-sm text-red-500">{error}</div>}

              {result && (
                <div className={`mt-4 p-3 rounded-xl flex items-center gap-2 ${
                  result.isCorrect ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
                }`}>
                  {result.isCorrect ? <CheckCircle size={20} /> : <XCircle size={20} />}
                  <span>
                    {result.timedOut
                        ? `超时，本题不得分。正确答案是 ${result.correctMeaning}`
                        : result.isCorrect
                        ? `答对了，+${result.score} 分（时间加成 ${result.timeBonus}）`
                        : `答错了，正确答案是 ${result.correctMeaning}`}
                  </span>
                </div>
              )}

              {myAnswered && !bothAnswered && (
                <div className="mt-4 p-3 rounded-xl bg-orange-50 text-orange-700 flex items-center gap-2">
                  <Clock size={20} />
                  <span>本题已提交，等待 {opponentName} 作答...</span>
                </div>
              )}

              {bothAnswered && status?.status !== 'completed' && (
                <div className="mt-4 p-3 rounded-xl bg-green-50 text-green-700 flex items-center gap-2">
                  <CheckCircle size={20} />
                  <span>双方已完成本题，正在进入下一题...</span>
                </div>
              )}
            </div>
          </>
        )}
      </div>
      {showForfeitConfirm && (
        <div className="fixed inset-0 z-[70] bg-black/50 flex items-center justify-center px-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center">
                <XCircle className="text-red-600" size={24} />
              </div>
              <div>
                <h2 className="text-xl font-bold text-gray-800">确认退出对战？</h2>
                <p className="text-gray-500 text-sm">退出会直接判负，本场对战立即结束。</p>
              </div>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => setShowForfeitConfirm(false)}
                disabled={forfeiting}
                className="flex-1 py-3 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors font-semibold"
              >
                继续对战
              </button>
              <button
                onClick={handleForfeit}
                disabled={forfeiting}
                className="flex-1 py-3 bg-red-500 text-white rounded-lg hover:bg-red-600 transition-colors font-semibold disabled:opacity-60"
              >
                {forfeiting ? '处理中...' : '确认退出'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DuelBattle;
