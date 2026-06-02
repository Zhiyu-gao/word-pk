import React, { useState, useEffect } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, Volume2, Star, Check } from 'lucide-react';
import { wordApi } from '../services/api';
import type { Word } from '../types';

interface StudyProps {
  onNavigate?: (page: string) => void;
}

const Study: React.FC<StudyProps> = ({ onNavigate: _onNavigate }) => {
  const [words, setWords] = useState<Word[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [knownWords, setKnownWords] = useState<Set<number>>(new Set());

  useEffect(() => {
    const fetchWords = async () => {
      const response = await wordApi.getRandomWords({ count: 20 });
      if (response.success) {
        setWords(response.data);
      }
    };
    fetchWords();
  }, []);

  const currentWord = words[currentIndex];

  const handlePrev = () => {
    if (currentIndex > 0) {
      setCurrentIndex(currentIndex - 1);
      setIsFlipped(false);
    }
  };

  const handleNext = () => {
    if (currentIndex < words.length - 1) {
      setCurrentIndex(currentIndex + 1);
      setIsFlipped(false);
    }
  };

  const handleFlip = () => {
    setIsFlipped(!isFlipped);
  };

  const handleMarkKnown = () => {
    const newKnown = new Set(knownWords);
    if (newKnown.has(currentWord.id)) {
      newKnown.delete(currentWord.id);
    } else {
      newKnown.add(currentWord.id);
    }
    setKnownWords(newKnown);
  };

  if (!currentWord) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-white text-xl">加载中...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen py-8 px-4">
      <div className="max-w-2xl mx-auto">
        <div className="text-center mb-6">
          <h1 className="text-3xl font-bold text-white mb-2">📚 单词学习</h1>
          <p className="text-white/80">轻松背单词，掌握更多词汇</p>
        </div>

        <div className="flex items-center justify-center gap-4 mb-6">
          <button
            onClick={handlePrev}
            disabled={currentIndex === 0}
            className={`p-3 rounded-full transition-all duration-200 ${
              currentIndex === 0
                ? 'bg-white/20 text-white/50 cursor-not-allowed'
                : 'bg-white/90 text-gray-700 hover:bg-white shadow-lg'
            }`}
          >
            <ChevronLeft size={24} />
          </button>

          <div className="flex items-center gap-2">
            {words.map((_, index) => (
              <div
                key={index}
                className={`w-2 h-2 rounded-full transition-all duration-200 ${
                  index === currentIndex
                    ? 'bg-white scale-125'
                    : knownWords.has(words[index]?.id)
                    ? 'bg-green-400'
                    : 'bg-white/50'
                }`}
              />
            ))}
          </div>

          <button
            onClick={handleNext}
            disabled={currentIndex === words.length - 1}
            className={`p-3 rounded-full transition-all duration-200 ${
              currentIndex === words.length - 1
                ? 'bg-white/20 text-white/50 cursor-not-allowed'
                : 'bg-white/90 text-gray-700 hover:bg-white shadow-lg'
            }`}
          >
            <ChevronRight size={24} />
          </button>
        </div>

        <div
          className="card mb-6 cursor-pointer perspective-1000"
          onClick={handleFlip}
        >
          <div
            className={`relative w-full h-64 transition-transform duration-500 ${
              isFlipped ? 'rotate-y-180' : ''
            }`}
            style={{
              transformStyle: 'preserve-3d',
              transform: isFlipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
            }}
          >
            <div
              className="absolute w-full h-full flex flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-primary-500 to-primary-600 text-white"
              style={{ backfaceVisibility: 'hidden' }}
            >
              <div className="text-4xl font-bold mb-4">{currentWord.word}</div>
              {currentWord.phonetic && (
                <div className="text-white/80 text-lg">{currentWord.phonetic}</div>
              )}
              <button
                className="mt-4 p-2 bg-white/20 rounded-full hover:bg-white/30 transition-colors"
                onClick={(e) => {
                  e.stopPropagation();
                  const utterance = new SpeechSynthesisUtterance(currentWord.word);
                  utterance.lang = 'en-US';
                  speechSynthesis.speak(utterance);
                }}
              >
                <Volume2 size={24} />
              </button>
            </div>

            <div
              className="absolute w-full h-full flex flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-green-400 to-green-600 text-white"
              style={{
                backfaceVisibility: 'hidden',
                transform: 'rotateY(180deg)',
              }}
            >
              <div className="text-3xl font-bold mb-4">{currentWord.meaning}</div>
              {currentWord.example && (
                <div className="text-white/80 text-center px-4">
                  <p className="text-sm italic">例句：{currentWord.example}</p>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-center gap-4">
          <button
            onClick={handleFlip}
            className="btn-primary flex items-center gap-2"
          >
            <BookOpen size={20} />
            <span>翻转卡片</span>
          </button>
          <button
            onClick={handleMarkKnown}
            className={`btn-secondary flex items-center gap-2 ${
              knownWords.has(currentWord.id) ? 'bg-green-100 border-green-500 text-green-700' : ''
            }`}
          >
            {knownWords.has(currentWord.id) ? (
              <>
                <Check size={20} />
                <span>已掌握</span>
              </>
            ) : (
              <>
                <Star size={20} />
                <span>标记掌握</span>
              </>
            )}
          </button>
        </div>

        <div className="card mt-6">
          <h3 className="font-bold text-gray-800 mb-3">📖 当前进度</h3>
          <div className="flex items-center justify-between mb-2">
            <span className="text-gray-600">已学习</span>
            <span className="font-semibold text-gray-800">{currentIndex + 1}/{words.length}</span>
          </div>
          <div className="h-2 bg-gray-200 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-primary-500 to-primary-600 transition-all duration-500"
              style={{ width: `${((currentIndex + 1) / words.length) * 100}%` }}
            />
          </div>
          <div className="flex items-center justify-between mt-3 text-sm">
            <span className="text-gray-500">已掌握单词</span>
            <span className="font-semibold text-green-600">{knownWords.size} 个</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Study;