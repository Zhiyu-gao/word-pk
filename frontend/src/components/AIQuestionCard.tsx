import React from 'react';
import { CheckCircle, Clock, XCircle } from 'lucide-react';
import type { AIRound, AIRoundAnswerResult } from '../types';

interface AIQuestionCardProps {
  round: AIRound;
  roundIndex: number;
  totalRounds: number;
  timeLeft: number;
  selectedOption: string | null;
  result: AIRoundAnswerResult | null;
  submitting: boolean;
  aiLabel: string;
  onAnswer: (option: string) => void;
}

const AIQuestionCard: React.FC<AIQuestionCardProps> = ({
  round,
  roundIndex,
  totalRounds,
  timeLeft,
  selectedOption,
  result,
  submitting,
  aiLabel,
  onAnswer,
}) => {
  const locked = Boolean(result) || submitting;
  const timerClass = timeLeft > 7 ? 'text-green-500' : timeLeft > 3 ? 'text-yellow-500' : 'text-red-500';

  return (
    <>
      <div className="card mb-6">
        <div className="flex items-center justify-between mb-4">
          <span className="text-sm text-gray-500">第 {roundIndex + 1}/{totalRounds} 题</span>
          <div className={`flex items-center gap-2 ${timeLeft <= 3 && !locked ? 'animate-pulse-fast' : ''}`}>
            <Clock size={24} className={timerClass} />
            <span className={`text-2xl font-bold ${timerClass}`}>{timeLeft}s</span>
          </div>
        </div>
        <div className="h-1 bg-gray-200 rounded-full overflow-hidden mb-5">
          <div
            className="h-full bg-gradient-to-r from-primary-500 to-primary-600 transition-all duration-500"
            style={{ width: `${((roundIndex + 1) / totalRounds) * 100}%` }}
          />
        </div>
        <div className="text-center">
          <div className="text-5xl font-bold text-gray-800 mb-3">{round.word}</div>
          {round.phonetic && <div className="text-gray-500">{round.phonetic}</div>}
          <p className="text-gray-500 mt-3">请选择正确的中文释义，和 AI 比速度与准确率</p>
        </div>
      </div>

      <div className="card">
        <div className="space-y-3">
          {round.options.map((option, index) => {
            const isSelected = selectedOption === option;
            const isCorrectOption = result && option === result.correct_meaning;
            const isWrongSelection = result && isSelected && !result.user.correct;
            const stateClass = isCorrectOption ? 'correct' : isWrongSelection ? 'wrong' : '';

            return (
              <button
                key={`${round.round_number}-${option}`}
                type="button"
                onClick={() => onAnswer(option)}
                disabled={locked}
                className={`option-btn ${stateClass} ${locked ? 'cursor-default' : ''}`}
              >
                <span className="font-medium">
                  {String.fromCharCode(65 + index)}. {option}
                </span>
              </button>
            );
          })}
        </div>

        {submitting && !result && (
          <div className="mt-4 p-3 rounded-xl bg-primary-50 text-primary-700 flex items-center gap-2">
            <span className="inline-block w-4 h-4 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
            <span>{aiLabel} 正在作答...</span>
          </div>
        )}

        {result && (
          <div className="mt-4 space-y-3">
            <div
              className={`p-3 rounded-xl flex items-start gap-2 ${
                result.user.correct ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
              }`}
            >
              {result.user.correct ? <CheckCircle size={20} className="mt-0.5 shrink-0" /> : <XCircle size={20} className="mt-0.5 shrink-0" />}
              <div className="text-sm">
                <div className="font-semibold">
                  你：
                  {result.user.timed_out
                    ? `超时，本题不得分。正确答案是 ${result.correct_meaning}`
                    : result.user.correct
                      ? `答对了，+${result.user.score} 分（时间加成 ${result.user.time_left}）`
                      : `答错了，正确答案是 ${result.correct_meaning}`}
                </div>
                <div className="mt-1 opacity-90">
                  🤖 {aiLabel}：选了「{result.ai.answer}」，
                  {result.ai.correct
                    ? `答对 +${result.ai.score} 分（剩余 ${result.ai.time_left}s${result.ai.source === 'rule' ? '' : `，用时 ${((result.ai.latency_ms || 0) / 1000).toFixed(2)}s`}）`
                    : result.ai.source === 'rule'
                      ? '答错了'
                      : `答错了（用时 ${((result.ai.latency_ms || 0) / 1000).toFixed(2)}s）`}
                  {result.ai.source === 'rule'
                    ? ' · 规则引擎判定'
                    : result.ai.source === 'fallback'
                      ? ' · 模型离线，规则兜底'
                      : ''}
                </div>
                {result.example && (
                  <div className="mt-1.5 text-gray-500">例句：{result.example}</div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
};

export default AIQuestionCard;