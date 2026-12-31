import React, { useState, useEffect, useCallback } from 'react';
import { ArrowLeft, Star, Zap, Target, Trophy } from 'lucide-react';
import { useGame } from '../context/GameContext';
import { gameApi } from '../services/api';
import Timer from '../components/Timer';
import { getErrorResponseData } from '../services/errors';

interface BattleProps {
  onNavigate: (page: string) => void;
}

type OptionState = 'idle' | 'selected' | 'correct' | 'wrong';

const Battle: React.FC<BattleProps> = ({ onNavigate }) => {
  const {
    currentGameId,
    setCurrentGameId,
    currentWord,
    setCurrentWord,
    score,
    setScore,
    combo,
    setCombo,
    currentIndex,
    setCurrentIndex,
    totalWords,
    setTotalWords,
    selectedLevel,
    correctCount,
    setCorrectCount,
  } = useGame();

  const [gameOver, setGameOver] = useState(false);
  const [showResult, setShowResult] = useState(false);
  const [optionStates, setOptionStates] = useState<OptionState[]>([]);
  const [finalScore, setFinalScore] = useState(0);
  const [finalCorrectCount, setFinalCorrectCount] = useState(0);
  const [isAnimating, setIsAnimating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const startNewGame = useCallback(async () => {
    setLoading(true);
    setError('');
    setGameOver(false);
    setShowResult(false);
    setFinalScore(0);
    setFinalCorrectCount(0);
    setOptionStates(['idle', 'idle', 'idle', 'idle']);
    try {
      const response = await gameApi.startGame('single', selectedLevel || 1);
      if (response.success) {
        const data = response.data;
        setCurrentGameId(data.game_id);
        setCurrentWord(data.word);
        setCurrentIndex(data.current_index);
        setTotalWords(data.total_words);
        setScore(0);
        setCombo(0);
        setCorrectCount(0);
      } else {
        setError(response.message || '开始游戏失败');
      }
    } catch (err) {
      setError(getErrorResponseData(err).detail || '开始游戏失败，请确认已登录');
    } finally {
      setLoading(false);
    }
  }, [selectedLevel, setCurrentGameId, setCurrentWord, setCurrentIndex, setTotalWords, setScore, setCombo, setCorrectCount]);

  useEffect(() => {
    startNewGame();
  }, [startNewGame]);

  const handleAnswer = useCallback(async (selectedIndex: number) => {
    if (showResult || !currentGameId || !currentWord) return;

    setIsAnimating(true);

    const correctIndex = currentWord.correct_index;
    const newStates: OptionState[] = ['idle', 'idle', 'idle', 'idle'];

    let newCombo = combo;
    let newCorrectCount = correctCount;
    let earnedScore = 0;

    if (selectedIndex === -1) {
      newStates[correctIndex] = 'correct';
      newCombo = 0;
    } else if (selectedIndex === correctIndex) {
      newStates[selectedIndex] = 'correct';
      newCombo = combo + 1;
      newCorrectCount = correctCount + 1;
      earnedScore = 10 + (combo + 1) * 5;
    } else {
      newStates[selectedIndex] = 'wrong';
      newStates[correctIndex] = 'correct';
      newCombo = 0;
    }

    setOptionStates(newStates);
    setCombo(newCombo);
    setCorrectCount(newCorrectCount);
    setScore(score + earnedScore);
    setShowResult(true);

    try {
      const response = await gameApi.submitAnswer(currentGameId, currentWord.id, selectedIndex);
      if (response.success && response.data) {
        const data = response.data;

        window.setTimeout(() => {
          setIsAnimating(false);
          if (data.game_over) {
            setGameOver(true);
            setFinalScore(data.final_score ?? score + earnedScore);
            setFinalCorrectCount(data.correct_count ?? newCorrectCount);
          } else if (data.next_word) {
            setCurrentWord(data.next_word);
            setCurrentIndex(currentIndex + 1);
            setOptionStates(['idle', 'idle', 'idle', 'idle']);
            setShowResult(false);
          }
        }, 1500);
      } else {
        setShowResult(false);
        setIsAnimating(false);
      }
    } catch (err) {
      setError(getErrorResponseData(err).detail || '提交答案失败');
      setShowResult(false);
      setIsAnimating(false);
    }
  }, [showResult, currentGameId, currentWord, combo, correctCount, score, setCombo, setCorrectCount, setScore, setCurrentWord, setCurrentIndex, currentIndex]);

  const handleTimeout = useCallback(() => {
    if (!currentWord) return;
    handleAnswer(-1);
  }, [currentWord, handleAnswer]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-white text-xl">加载中...</div>
      </div>
    );
  }

  if (error && !currentWord) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4">
        <div className="card max-w-md w-full text-center">
          <p className="text-gray-700 mb-4">{error}</p>
          <div className="flex gap-3">
            <button onClick={() => onNavigate('home')} className="flex-1 py-3 bg-gray-100 text-gray-700 rounded-xl font-semibold">返回首页</button>
            <button onClick={startNewGame} className="flex-1 py-3 bg-primary-500 text-white rounded-xl font-semibold">重新开始</button>
          </div>
        </div>
      </div>
    );
  }

  if (gameOver) {
    return (
      <div className="min-h-screen py-3 md:py-8 px-3 md:px-4 flex items-center justify-center">
        <div className="card text-center max-w-md w-full animate-bounce-in">
          <div className="w-24 h-24 bg-gradient-to-br from-yellow-400 to-yellow-600 rounded-full flex items-center justify-center mx-auto mb-6">
            <Trophy className="text-white" size={48} />
          </div>
          <h2 className="text-3xl font-bold text-gray-800 mb-4">游戏结束！</h2>
          <div className="space-y-4 mb-6">
            <div className="flex items-center justify-between p-4 bg-gray-50 rounded-xl">
              <div className="flex items-center gap-2">
                <Star className="text-yellow-500" size={24} />
                <span className="text-gray-600">最终得分</span>
              </div>
              <span className="text-2xl font-bold text-primary-600">{finalScore}</span>
            </div>
            <div className="flex items-center justify-between p-4 bg-gray-50 rounded-xl">
              <div className="flex items-center gap-2">
                <Target className="text-green-500" size={24} />
                <span className="text-gray-600">正确率</span>
              </div>
              <span className="text-2xl font-bold text-green-600">
                {totalWords ? Math.round((finalCorrectCount / totalWords) * 100) : 0}%
              </span>
            </div>
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => onNavigate('home')}
              className="flex-1 py-3 bg-gray-100 text-gray-700 rounded-xl font-semibold hover:bg-gray-200 transition-colors"
            >
              返回首页
            </button>
            <button
              onClick={startNewGame}
              className="flex-1 py-3 bg-primary-500 text-white rounded-xl font-semibold hover:bg-primary-600 transition-colors"
            >
              再来一局
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!currentWord) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-white text-xl">加载中...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen py-3 md:py-8 px-3 md:px-4">
      <div className="max-w-2xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <button
            onClick={() => onNavigate('home')}
            className="flex items-center gap-2 text-white/80 hover:text-white transition-colors"
          >
            <ArrowLeft size={24} />
            <span>返回</span>
          </button>
          <Timer key={currentWord.id} initialTime={10} onTimeout={handleTimeout} isPaused={showResult} />
        </div>

        <div className="card mb-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-4">
              <div className="text-center">
                <div className="flex items-center gap-1">
                  <Star className="text-yellow-500" size={20} />
                  <span className="font-bold text-xl">{score}</span>
                </div>
                <span className="text-xs text-gray-500">积分</span>
              </div>
              <div className="text-center">
                <div className="flex items-center gap-1">
                  <Zap className="text-orange-500" size={20} />
                  <span className="font-bold text-xl">x{combo}</span>
                </div>
                <span className="text-xs text-gray-500">连击</span>
              </div>
            </div>
            <div className="text-right">
              <span className="text-2xl font-bold text-primary-600">
                {currentIndex + 1}/{totalWords}
              </span>
            </div>
          </div>

          <div className="h-1 bg-gray-200 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-primary-500 to-primary-600 transition-all duration-500"
              style={{ width: `${totalWords ? ((currentIndex + 1) / totalWords) * 100 : 0}%` }}
            />
          </div>
        </div>

        <div className="card mb-6 text-center">
          <div className={`text-5xl font-bold text-gray-800 mb-2 ${isAnimating ? 'animate-bounce-in' : ''}`}>
            {currentWord.word}
          </div>
          <p className="text-gray-500">请选择正确的中文释义</p>
        </div>

        <div className="space-y-3">
          {currentWord.options.map((option, index) => (
            <button
              key={index}
              onClick={() => handleAnswer(index)}
              disabled={showResult}
              className={`option-btn ${optionStates[index]} ${
                showResult ? 'cursor-default' : ''
              } ${isAnimating && optionStates[index] !== 'idle' ? 'animate-bounce-in' : ''}`}
            >
              <span className="font-medium">{String.fromCharCode(65 + index)}. {option}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export default Battle;
