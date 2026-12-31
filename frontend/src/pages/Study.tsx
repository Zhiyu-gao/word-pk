import React, { useState, useEffect, useCallback } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, Volume2, Star, Check, RefreshCw, Keyboard } from 'lucide-react';
import { vocabBookApi, wordApi } from '../services/api';
import { useGame } from '../context/GameContext';
import type { ChallengeSourceMode, VocabBook, Word } from '../types';
import { getErrorResponseData } from '../services/errors';

interface StudyProps {
  onNavigate?: (page: string) => void;
}

type StudyStage = 'cards' | 'spelling';

interface SpellingResult {
  correct: boolean;
  answer: string;
}

const Study: React.FC<StudyProps> = () => {
  const { user, setNotification } = useGame();
  const [words, setWords] = useState<Word[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [knownWords, setKnownWords] = useState<Set<number>>(new Set());
  const [studyStage, setStudyStage] = useState<StudyStage>('cards');
  const [spellingIndex, setSpellingIndex] = useState(0);
  const [spellingInput, setSpellingInput] = useState('');
  const [spellingResults, setSpellingResults] = useState<Record<number, SpellingResult>>({});
  const [spellingFeedback, setSpellingFeedback] = useState<{ correct: boolean; expected: string } | null>(null);
  const [sourceMode, setSourceMode] = useState<ChallengeSourceMode>('official');
  const [selectedLevel, setSelectedLevel] = useState(1);
  const [reviewMode, setReviewMode] = useState(false);
  const [vocabBooks, setVocabBooks] = useState<VocabBook[]>([]);
  const [selectedBookIds, setSelectedBookIds] = useState<number[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const fetchWords = useCallback(async () => {
    setIsLoading(true);
    try {
      const response = user
        ? await wordApi.getRandomWordsBySource({
            count: 20,
            level: sourceMode === 'custom' ? undefined : selectedLevel,
            source_mode: sourceMode,
            book_ids: selectedBookIds,
            review: reviewMode,
          })
        : await wordApi.getRandomWords({ count: 20, level: selectedLevel });
      if (response.success) {
        setWords(response.data);
        setCurrentIndex(0);
        setIsFlipped(false);
        setKnownWords(new Set());
        setStudyStage('cards');
        setSpellingIndex(0);
        setSpellingInput('');
        setSpellingResults({});
        setSpellingFeedback(null);
      }
    } catch (error) {
      setNotification(getErrorResponseData(error).detail || '加载单词失败');
      setWords([]);
      setStudyStage('cards');
    } finally {
      setIsLoading(false);
    }
  }, [user, sourceMode, selectedLevel, selectedBookIds, reviewMode, setNotification]);

  useEffect(() => {
    fetchWords();
  }, [fetchWords]);

  useEffect(() => {
    const fetchBooks = async () => {
      if (!user) {
        setVocabBooks([]);
        setSelectedBookIds([]);
        return;
      }
      const response = await vocabBookApi.list();
      if (response.success) {
        setVocabBooks(response.data);
      }
    };
    fetchBooks();
  }, [user]);

  const currentWord = words[currentIndex];
  const currentSpellingWord = words[spellingIndex];
  const spellingDoneCount = Object.keys(spellingResults).length;
  const spellingCorrectCount = Object.values(spellingResults).filter(result => result.correct).length;
  const wrongSpellingWords = words
    .map((word, index) => ({ word, result: spellingResults[index] }))
    .filter(item => item.result && !item.result.correct);

  const normalizeSpellingAnswer = (value: string) =>
    value.trim().toLowerCase().replace(/\s+/g, ' ');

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
    if (!currentWord) return;
    const newKnown = new Set(knownWords);
    if (newKnown.has(currentWord.id)) {
      newKnown.delete(currentWord.id);
    } else {
      newKnown.add(currentWord.id);
    }
    setKnownWords(newKnown);
  };

  const startSpellingReview = () => {
    setStudyStage('spelling');
    setSpellingIndex(0);
    setSpellingInput('');
    setSpellingResults({});
    setSpellingFeedback(null);
  };

  const handleSpellingSubmit = () => {
    if (!currentSpellingWord || spellingFeedback) return;
    const answer = spellingInput.trim();
    if (!answer) {
      setNotification('先输入英文单词，或者点击跳过');
      return;
    }

    const correct = normalizeSpellingAnswer(answer) === normalizeSpellingAnswer(currentSpellingWord.word);
    setSpellingResults(current => ({
      ...current,
      [spellingIndex]: { correct, answer },
    }));
    setSpellingFeedback({ correct, expected: currentSpellingWord.word });
  };

  const handleSpellingSkip = () => {
    if (!currentSpellingWord || spellingFeedback) return;
    setSpellingResults(current => ({
      ...current,
      [spellingIndex]: { correct: false, answer: '' },
    }));
    setSpellingFeedback({ correct: false, expected: currentSpellingWord.word });
  };

  const handleSpellingNext = () => {
    if (spellingIndex < words.length - 1) {
      setSpellingIndex(current => current + 1);
    } else {
      setSpellingIndex(words.length);
    }
    setSpellingInput('');
    setSpellingFeedback(null);
  };

  const toggleBook = (bookId: number) => {
    setSelectedBookIds(current =>
      current.includes(bookId) ? current.filter(id => id !== bookId) : [...current, bookId]
    );
  };

  const levels = [
    { id: 1, label: 'CET-4 基础' },
    { id: 2, label: 'CET-4 核心' },
    { id: 3, label: 'CET-6' },
    { id: 4, label: 'TOEFL' },
    { id: 5, label: 'IELTS/GRE' },
  ];

  const reviewToggle = user ? (
    <label className="mt-4 flex items-center justify-between gap-3 p-3 bg-gray-50 rounded-lg cursor-pointer">
      <div>
        <div className="font-semibold text-gray-700">复习已刷过</div>
        <div className="text-sm text-gray-500">
          {reviewMode ? '当前只抽之前刷过的词' : '当前只抽没有刷过的新词'}
        </div>
      </div>
      <input
        type="checkbox"
        checked={reviewMode}
        onChange={(event) => setReviewMode(event.target.checked)}
        className="w-5 h-5"
      />
    </label>
  ) : null;

  if (!currentWord) {
    return (
      <div className="min-h-screen py-3 md:py-8 px-3 md:px-4">
        <div className="max-w-2xl mx-auto space-y-4">
          <div className="card">
            <div className="grid md:grid-cols-3 gap-3">
              <label className="block">
                <span className="text-sm font-semibold text-gray-700">学习来源</span>
                <select
                  value={sourceMode}
                  onChange={(event) => setSourceMode(event.target.value as ChallengeSourceMode)}
                  disabled={!user}
                  className="mt-1 w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:border-primary-500"
                >
                  <option value="official">官方词库</option>
                  <option value="custom">我的词汇本</option>
                  <option value="mixed">官方 + 我的词汇本</option>
                </select>
              </label>

              {sourceMode !== 'custom' && (
                <label className="block">
                  <span className="text-sm font-semibold text-gray-700">官方等级</span>
                  <select
                    value={selectedLevel}
                    onChange={(event) => setSelectedLevel(Number(event.target.value))}
                    className="mt-1 w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:border-primary-500"
                  >
                    {levels.map(level => (
                      <option key={level.id} value={level.id}>{level.label}</option>
                    ))}
                  </select>
                </label>
              )}

              <div className="flex items-end">
                <button onClick={fetchWords} className="btn-secondary w-full flex items-center justify-center gap-2">
                  <RefreshCw size={18} />
                  重新加载
                </button>
              </div>
            </div>

            {reviewToggle}

            {user && sourceMode !== 'official' && (
              <div className="mt-4">
                <div className="text-sm font-semibold text-gray-700 mb-2">选择词汇本</div>
                {vocabBooks.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {vocabBooks.map(book => (
                      <button
                        key={book.id}
                        onClick={() => toggleBook(book.id)}
                        className={`px-3 py-2 rounded-lg border text-sm transition-colors ${
                          selectedBookIds.includes(book.id)
                            ? 'border-primary-500 bg-primary-50 text-primary-700'
                            : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                        }`}
                      >
                        {book.name} ({book.word_count})
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="text-sm text-gray-500">还没有词汇本，可以先到“词汇本”页面创建。</div>
                )}
              </div>
            )}
          </div>

          <div className="card text-center">
            <BookOpen className="mx-auto text-primary-500 mb-3" size={48} />
            <h1 className="text-2xl font-bold text-gray-800 mb-2">单词学习</h1>
            <p className="text-gray-500">
              {isLoading ? '加载中...' : reviewMode ? '当前还没有可复习的已刷单词' : '当前设置下没有新的生词'}
            </p>
            {!user && <p className="text-sm text-gray-400 mt-3">登录后可以选择自己的词汇本。</p>}
          </div>
        </div>
      </div>
    );
  }

  if (studyStage === 'spelling') {
    const isSpellingComplete = spellingIndex >= words.length;

    return (
      <div className="min-h-screen py-3 md:py-8 px-3 md:px-4">
        <div className="max-w-2xl mx-auto">
          <div className="text-center mb-6">
            <h1 className="text-3xl font-bold text-white mb-2">拼写复习</h1>
            <p className="text-white/80">看中文释义，写出对应英文</p>
          </div>

          {isSpellingComplete ? (
            <div className="card">
              <div className="text-center mb-6">
                <div className="w-16 h-16 rounded-full bg-primary-100 text-primary-600 flex items-center justify-center mx-auto mb-4">
                  <Check size={34} />
                </div>
                <h2 className="text-2xl font-bold text-gray-800 mb-2">这一组复习完成</h2>
                <p className="text-gray-500">
                  拼对 {spellingCorrectCount}/{words.length} 个，正确率 {Math.round((spellingCorrectCount / words.length) * 100)}%
                </p>
              </div>

              {wrongSpellingWords.length > 0 ? (
                <div className="mb-6">
                  <h3 className="font-bold text-gray-800 mb-3">需要再看一眼的词</h3>
                  <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                    {wrongSpellingWords.map(({ word, result }) => (
                      <div key={`${word.id}-${word.word}`} className="p-3 bg-red-50 border border-red-100 rounded-lg">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="font-bold text-gray-800">{word.word}</div>
                            <div className="text-sm text-gray-600 mt-1">{word.meaning}</div>
                          </div>
                          <div className="text-right text-sm text-red-600 shrink-0">
                            {result?.answer ? `你写：${result.answer}` : '已跳过'}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="p-4 bg-green-50 border border-green-100 rounded-lg text-center text-green-700 font-semibold mb-6">
                  全部拼对了，很稳。
                </div>
              )}

              <div className="grid sm:grid-cols-3 gap-3">
                <button onClick={startSpellingReview} className="btn-primary flex items-center justify-center gap-2">
                  <Keyboard size={20} />
                  再练一遍
                </button>
                <button onClick={fetchWords} className="btn-secondary flex items-center justify-center gap-2">
                  <RefreshCw size={20} />
                  换一组
                </button>
                <button
                  onClick={() => {
                    setStudyStage('cards');
                    setCurrentIndex(0);
                    setIsFlipped(false);
                  }}
                  className="btn-secondary flex items-center justify-center gap-2"
                >
                  <BookOpen size={20} />
                  回到卡片
                </button>
              </div>
            </div>
          ) : (
            <div className="card">
              <div className="flex items-center justify-between gap-4 mb-5">
                <div>
                  <h2 className="text-xl font-bold text-gray-800">第 {spellingIndex + 1}/{words.length} 题</h2>
                  <p className="text-sm text-gray-500 mt-1">中文给你，英文你来写</p>
                </div>
                <button
                  onClick={() => {
                    setStudyStage('cards');
                    setSpellingFeedback(null);
                  }}
                  className="px-4 py-2 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 transition-colors"
                >
                  返回卡片
                </button>
              </div>

              <div className="h-2 bg-gray-200 rounded-full overflow-hidden mb-6">
                <div
                  className="h-full bg-gradient-to-r from-primary-500 to-primary-600 transition-all duration-500"
                  style={{ width: `${(spellingDoneCount / words.length) * 100}%` }}
                />
              </div>

              <div className="p-5 bg-primary-50 border border-primary-100 rounded-xl mb-5">
                <div className="text-sm font-semibold text-primary-700 mb-2">中文释义</div>
                <div className="text-2xl font-bold text-gray-800 leading-snug">{currentSpellingWord.meaning}</div>
              </div>

              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  if (spellingFeedback) {
                    handleSpellingNext();
                  } else {
                    handleSpellingSubmit();
                  }
                }}
                className="space-y-4"
              >
                <input
                  type="text"
                  value={spellingInput}
                  onChange={(event) => setSpellingInput(event.target.value)}
                  disabled={Boolean(spellingFeedback)}
                  autoFocus
                  autoCapitalize="none"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  inputMode="text"
                  placeholder="输入英文单词"
                  className="w-full px-4 py-4 text-xl border-2 border-gray-200 rounded-xl focus:outline-none focus:border-primary-500 disabled:bg-gray-50 disabled:text-gray-500"
                />

                {spellingFeedback && (
                  <div
                    className={`p-4 rounded-xl border ${
                      spellingFeedback.correct
                        ? 'bg-green-50 border-green-100 text-green-700'
                        : 'bg-red-50 border-red-100 text-red-700'
                    }`}
                  >
                    <div className="font-bold">{spellingFeedback.correct ? '拼对了' : '这题没拼对'}</div>
                    <div className="text-sm mt-1">
                      正确答案：<span className="font-semibold">{spellingFeedback.expected}</span>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  {spellingFeedback ? (
                    <button type="submit" className="btn-primary col-span-2 flex items-center justify-center gap-2">
                      <ChevronRight size={20} />
                      {spellingIndex === words.length - 1 ? '完成复习' : '下一题'}
                    </button>
                  ) : (
                    <>
                      <button type="submit" className="btn-primary flex items-center justify-center gap-2">
                        <Check size={20} />
                        提交
                      </button>
                      <button type="button" onClick={handleSpellingSkip} className="btn-secondary">
                        跳过
                      </button>
                    </>
                  )}
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen py-3 md:py-8 px-3 md:px-4">
      <div className="max-w-2xl mx-auto">
        <div className="text-center mb-6">
          <h1 className="text-3xl font-bold text-white mb-2">单词学习</h1>
          <p className="text-white/80">轻松背单词，掌握更多词汇</p>
        </div>

        <div className="card mb-6">
          <div className="grid md:grid-cols-3 gap-3">
            <label className="block">
              <span className="text-sm font-semibold text-gray-700">学习来源</span>
              <select
                value={sourceMode}
                onChange={(event) => setSourceMode(event.target.value as ChallengeSourceMode)}
                disabled={!user}
                className="mt-1 w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:border-primary-500"
              >
                <option value="official">官方词库</option>
                <option value="custom">我的词汇本</option>
                <option value="mixed">官方 + 我的词汇本</option>
              </select>
            </label>

            {sourceMode !== 'custom' && (
              <label className="block">
                <span className="text-sm font-semibold text-gray-700">官方等级</span>
                <select
                  value={selectedLevel}
                  onChange={(event) => setSelectedLevel(Number(event.target.value))}
                  className="mt-1 w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:border-primary-500"
                >
                  {levels.map(level => (
                    <option key={level.id} value={level.id}>{level.label}</option>
                  ))}
                </select>
              </label>
            )}

            <div className="flex items-end">
              <button onClick={fetchWords} className="btn-secondary w-full flex items-center justify-center gap-2">
                <RefreshCw size={18} />
                换一组
              </button>
            </div>
          </div>

          {reviewToggle}

          {user && sourceMode !== 'official' && (
            <div className="mt-4">
              <div className="text-sm font-semibold text-gray-700 mb-2">选择词汇本</div>
              {vocabBooks.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {vocabBooks.map(book => (
                    <button
                      key={book.id}
                      onClick={() => toggleBook(book.id)}
                      className={`px-3 py-2 rounded-lg border text-sm transition-colors ${
                        selectedBookIds.includes(book.id)
                          ? 'border-primary-500 bg-primary-50 text-primary-700'
                          : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                      }`}
                    >
                      {book.name} ({book.word_count})
                    </button>
                  ))}
                </div>
              ) : (
                <div className="text-sm text-gray-500">还没有词汇本，可以先到“词汇本”页面创建。</div>
              )}
            </div>
          )}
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

        {currentIndex === words.length - 1 && (
          <div className="card mb-6 border-2 border-primary-200">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-gray-800">这一组 20 个词学完了</h2>
                <p className="text-gray-500 mt-1">现在可以看中文释义，手动拼写英文巩固一遍。</p>
              </div>
              <button onClick={startSpellingReview} className="btn-primary flex items-center justify-center gap-2">
                <Keyboard size={20} />
                开始拼写复习
              </button>
            </div>
          </div>
        )}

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
          <button
            onClick={startSpellingReview}
            className="mt-4 w-full px-4 py-3 rounded-xl bg-primary-50 text-primary-700 font-semibold hover:bg-primary-100 transition-colors flex items-center justify-center gap-2"
          >
            <Keyboard size={20} />
            进入拼写复习
          </button>
        </div>
      </div>
    </div>
  );
};

export default Study;
