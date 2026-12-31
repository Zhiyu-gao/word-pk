import React, { useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Brain,
  CheckCircle,
  Gauge,
  Info,
  Play,
  RefreshCw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { vocabTestApi } from '../services/api';
import { useGame } from '../context/GameContext';
import type {
  VocabTestBookResult,
  VocabTestQuestion,
  VocabTestResult,
} from '../types';
import { getErrorResponseData } from '../services/errors';

interface VocabTestProps {
  onNavigate: (page: string) => void;
}

const LENGTH_OPTIONS = [
  { value: 10, label: '10 题 · 快速测', desc: '约 1 分钟，快速估算' },
  { value: 15, label: '15 题 · 标准测', desc: '约 1-2 分钟，推荐' },
  { value: 20, label: '20 题 · 精准测', desc: '约 2-3 分钟，区间更窄' },
];

const BOOK_SIZES = [30, 50, 80];

const LEVEL_BAR_COLORS = ['bg-emerald-500', 'bg-sky-500', 'bg-amber-500', 'bg-orange-500', 'bg-red-500'];

interface Feedback {
  correct: boolean;
  correct_meaning: string;
  selected: string;
  word: string;
}

const VocabTest: React.FC<VocabTestProps> = ({ onNavigate }) => {
  const { user, setNotification } = useGame();
  const [phase, setPhase] = useState<'intro' | 'testing' | 'result'>('intro');
  const [length, setLength] = useState(15);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [question, setQuestion] = useState<VocabTestQuestion | null>(null);
  const [pendingQuestion, setPendingQuestion] = useState<VocabTestQuestion | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [answered, setAnswered] = useState(0);
  const [total, setTotal] = useState(15);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<VocabTestResult | null>(null);
  const [bookSize, setBookSize] = useState(50);
  const [generating, setGenerating] = useState(false);
  const [generatedBook, setGeneratedBook] = useState<VocabTestBookResult | null>(null);

  if (!user) {
    return (
      <div className="min-h-screen py-3 md:py-8 px-3 md:px-4">
        <div className="max-w-3xl mx-auto card text-center py-10">
          <Gauge className="mx-auto text-primary-500 mb-3" size={48} />
          <h1 className="text-2xl font-bold text-gray-800 mb-2">📊 词汇量测试</h1>
          <p className="text-gray-500 mb-5">登录后测一测你的词汇量，并生成对应难度的专属词库</p>
          <button
            onClick={() => onNavigate('login')}
            className="px-6 py-3 rounded-xl bg-primary-500 text-white font-semibold hover:bg-primary-600"
          >
            去登录
          </button>
        </div>
      </div>
    );
  }

  const handleStart = async () => {
    setStarting(true);
    setError('');
    setGeneratedBook(null);
    try {
      const response = await vocabTestApi.start(length);
      if (response.success) {
        const data = response.data;
        setSessionId(data.session_id);
        setQuestion(data.question);
        setPendingQuestion(null);
        setFeedback(null);
        setAnswered(0);
        setTotal(data.total);
        setResult(null);
        setPhase('testing');
      } else {
        setError('开始测试失败，请稍后重试');
      }
    } catch (err) {
      setError(getErrorResponseData(err).detail || '开始测试失败，请稍后重试');
    } finally {
      setStarting(false);
    }
  };

  const handleAnswer = async (option: string) => {
    if (!question || sessionId === null || submitting || feedback) return;
    setSubmitting(true);
    setError('');
    try {
      const response = await vocabTestApi.answer(sessionId, question.word_id, option);
      if (response.success) {
        const data = response.data;
        setFeedback({
          correct: data.correct,
          correct_meaning: data.correct_meaning,
          selected: data.selected,
          word: data.word,
        });
        setAnswered(data.answered);
        setTotal(data.total);
        setPendingQuestion(data.next_question);
        if (data.is_complete && data.result) {
          setResult(data.result);
        }
      } else {
        setError('提交答案失败，请重试');
      }
    } catch (err) {
      setError(getErrorResponseData(err).detail || '提交答案失败，请重试');
    } finally {
      setSubmitting(false);
    }
  };

  const handleNext = () => {
    if (pendingQuestion) {
      setQuestion(pendingQuestion);
      setPendingQuestion(null);
      setFeedback(null);
      return;
    }
    if (result) {
      setFeedback(null);
      setPhase('result');
    }
  };

  const handleGenerateBook = async () => {
    if (!result || generating) return;
    setGenerating(true);
    setError('');
    try {
      const response = await vocabTestApi.generateBook(result.session_id, bookSize);
      if (response.success) {
        setGeneratedBook(response.data);
        setNotification('专属难度词库已生成');
      }
    } catch (err) {
      setError(getErrorResponseData(err).detail || '生成专属词库失败，请重试');
    } finally {
      setGenerating(false);
    }
  };

  const resetTest = () => {
    setPhase('intro');
    setSessionId(null);
    setQuestion(null);
    setPendingQuestion(null);
    setFeedback(null);
    setResult(null);
    setGeneratedBook(null);
    setError('');
    setAnswered(0);
  };

  if (phase === 'intro') {
    return (
      <div className="min-h-screen py-3 md:py-8 px-3 md:px-4">
        <div className="max-w-3xl mx-auto">
          <div className="text-center mb-6">
            <h1 className="text-2xl md:text-4xl font-bold text-white mb-2 drop-shadow-lg">📊 词汇量测试</h1>
            <p className="text-white/85">做几道四选一词汇题，预测你在本平台词库里的词汇量，并生成匹配你当前难度的专属词库</p>
          </div>

          <div className="card mb-4">
            <h2 className="text-lg font-bold text-gray-800 mb-3 flex items-center gap-2">
              <Brain size={20} className="text-primary-500" />
              这个测试怎么估算你的词汇量？
            </h2>
            <div className="space-y-3 text-sm text-gray-600 leading-relaxed">
              <div className="flex gap-2">
                <span className="shrink-0 w-6 h-6 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center text-xs font-bold">1</span>
                <p><b className="text-gray-800">自适应抽词：</b>每答一题，算法都会根据对错更新你的能力估计，下一题自动挑当前最能区分你水平的词频位置，而不是固定抽 10 个词。</p>
              </div>
              <div className="flex gap-2">
                <span className="shrink-0 w-6 h-6 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center text-xs font-bold">2</span>
                <p><b className="text-gray-800">扣除猜中概率：</b>每题有 4 个中文选项，不会的题也有 25% 概率蒙对；模型会把“猜对”的部分扣掉，再估计你真正认识这个词的概率。</p>
              </div>
              <div className="flex gap-2">
                <span className="shrink-0 w-6 h-6 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center text-xs font-bold">3</span>
                <p><b className="text-gray-800">换算成词汇量：</b>用词频难度模型推算你对每个官方词的认识概率，再对所有官方词求和，得到预计掌握词数，并给出 95% 参考区间。</p>
              </div>
              <div className="flex gap-2">
                <span className="shrink-0 w-6 h-6 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center text-xs font-bold">4</span>
                <p><b className="text-gray-800">生成 i+1 专属词库：</b>优先收录本次答错词，其余挑“认识概率约 42%”的临界难度词，生成一本词汇本，可直接学习或带进挑战 AI。</p>
              </div>
            </div>
          </div>

          <div className="card mb-4">
            <div className="text-sm font-semibold text-gray-700 mb-3">选择测试长度</div>
            <div className="grid sm:grid-cols-3 gap-3">
              {LENGTH_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  onClick={() => setLength(option.value)}
                  className={`p-4 rounded-xl text-left border transition-all ${
                    length === option.value
                      ? 'border-primary-500 bg-primary-50 text-primary-700 shadow-sm'
                      : 'border-gray-200 bg-gray-50 text-gray-600 hover:bg-gray-100'
                  }`}
                >
                  <div className="font-bold">{option.label}</div>
                  <div className="text-xs opacity-75 mt-1">{option.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {error && <div className="mb-3 text-center text-sm text-red-100 bg-red-500/80 rounded-lg py-2 px-3">{error}</div>}

          <button
            onClick={handleStart}
            disabled={starting}
            className="w-full py-4 rounded-xl font-bold text-lg flex items-center justify-center gap-2 bg-gradient-to-r from-primary-500 to-indigo-600 text-white hover:opacity-95 shadow-lg disabled:opacity-60"
          >
            <Play size={20} />
            {starting ? '正在生成第一题…' : `开始词汇量测试（${length} 题）`}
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
  }

  if (phase === 'testing' && question) {
    const progress = total ? Math.min(100, Math.round((answered / total) * 100)) : 0;
    return (
      <div className="min-h-screen py-3 md:py-8 px-3 md:px-4">
        <div className="max-w-2xl mx-auto">
          <div className="text-center mb-5">
            <h1 className="text-2xl md:text-3xl font-bold text-white mb-1">📊 词汇量测试</h1>
            <p className="text-white/80 text-sm">凭第一印象选择最接近的中文释义，不确定也可以合理排除</p>
          </div>

          <div className="card mb-4">
            <div className="flex items-center justify-between text-sm text-gray-500 mb-2">
              <span>第 {question.index} 题 / 共 {question.total} 题</span>
              <span>已完成 {answered} / {total}</span>
            </div>
            <div className="w-full h-2 rounded-full bg-gray-100 overflow-hidden">
              <div className="h-full bg-primary-500 transition-all duration-300" style={{ width: `${progress}%` }} />
            </div>
          </div>

          <div className="card mb-4">
            <div className="text-center py-5">
              <div className="text-sm text-gray-400 mb-2">这个单词最接近的意思是？</div>
              <div className="text-4xl md:text-5xl font-extrabold tracking-wide text-gray-800 break-all">
                {question.word}
              </div>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3 mb-4">
            {question.options.map((option) => {
              const isSelected = feedback?.selected === option;
              const isCorrectOption = feedback && option === feedback.correct_meaning;
              let cls = 'bg-white border-gray-200 text-gray-700 hover:border-primary-400 hover:bg-primary-50';
              if (feedback) {
                if (isCorrectOption) cls = 'bg-emerald-50 border-emerald-500 text-emerald-700';
                else if (isSelected) cls = 'bg-red-50 border-red-400 text-red-700';
                else cls = 'bg-gray-50 border-gray-200 text-gray-400';
              }
              return (
                <button
                  key={option}
                  onClick={() => handleAnswer(option)}
                  disabled={submitting || Boolean(feedback)}
                  className={`p-4 rounded-xl border text-left font-medium transition-all ${cls} disabled:cursor-default`}
                >
                  {option}
                </button>
              );
            })}
          </div>

          {feedback && (
            <div
              className={`card mb-4 border-2 ${
                feedback.correct ? 'border-emerald-400 bg-emerald-50/70' : 'border-red-300 bg-red-50/70'
              }`}
            >
              <div className={`flex items-center gap-2 font-bold mb-1 ${feedback.correct ? 'text-emerald-700' : 'text-red-700'}`}>
                {feedback.correct ? <CheckCircle size={20} /> : <XCircle size={20} />}
                {feedback.correct ? '回答正确' : '回答错误'}
              </div>
              <div className="text-sm text-gray-700">
                <b>{feedback.word}</b> 的正确释义：{feedback.correct_meaning}
              </div>
              {!feedback.correct && (
                <div className="text-xs text-gray-500 mt-1">你选择了：{feedback.selected}</div>
              )}
            </div>
          )}

          {error && <div className="mb-3 text-center text-sm text-red-100 bg-red-500/80 rounded-lg py-2 px-3">{error}</div>}

          {feedback && (
            <button
              onClick={handleNext}
              className="w-full py-4 rounded-xl font-bold text-lg flex items-center justify-center gap-2 bg-gradient-to-r from-primary-500 to-indigo-600 text-white hover:opacity-95 shadow-lg"
            >
              {pendingQuestion ? '下一题' : '查看词汇量报告'}
              <ArrowLeft size={18} className="rotate-180" />
            </button>
          )}

          <div className="mt-4 text-center">
            <button
              onClick={() => {
                resetTest();
                onNavigate('home');
              }}
              className="inline-flex items-center gap-2 text-white/75 hover:text-white text-sm"
            >
              <ArrowLeft size={16} />
              暂时退出测试
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (phase === 'result' && result) {
    const levels = result.breakdown;
    return (
      <div className="min-h-screen py-3 md:py-8 px-3 md:px-4">
        <div className="max-w-3xl mx-auto">
          <div className="text-center mb-6">
            <h1 className="text-2xl md:text-4xl font-bold text-white mb-2 drop-shadow-lg">📊 你的词汇量报告</h1>
            <p className="text-white/80">基于 {result.total_questions} 道自适应题目的贝叶斯能力估计</p>
          </div>

          <div className="card mb-4 text-center">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary-700 bg-primary-50 px-3 py-1 rounded-full mb-3">
              <Gauge size={14} />
              {result.level_label}
            </div>
            <div className="text-sm text-gray-500 mb-1">预计你在本平台官方词库中认识</div>
            <div className="text-5xl md:text-6xl font-extrabold text-primary-600 mb-2">
              {result.estimated_vocabulary.toLocaleString()}
              <span className="text-xl font-bold text-gray-500 ml-1">词</span>
            </div>
            <div className="text-sm text-gray-500 mb-3">
              95% 参考区间：{result.ci_low.toLocaleString()} ~ {result.ci_high.toLocaleString()} 词
            </div>
            <div className="flex flex-wrap justify-center gap-2 text-xs text-gray-500">
              <span className="px-2.5 py-1 rounded-full bg-gray-100">答对 {result.correct_count} / {result.total_questions} 题</span>
              <span className="px-2.5 py-1 rounded-full bg-gray-100">正确率 {Math.round(result.accuracy * 100)}%</span>
              <span className="px-2.5 py-1 rounded-full bg-gray-100">能力 θ = {result.theta.toFixed(2)} ± {result.theta_sd.toFixed(2)}</span>
            </div>
            <div className="mt-3 text-xs text-gray-400 flex items-start justify-center gap-1 text-left max-w-xl mx-auto">
              <Info size={14} className="shrink-0 mt-0.5" />
              <span>θ 是模型里的“词汇能力值”，越大代表认识词越多；± 后面是估计的不确定度。题量越多，参考区间越窄。</span>
            </div>
          </div>

          <div className="card mb-4">
            <h2 className="text-lg font-bold text-gray-800 mb-3">📚 五级官方词库掌握分布</h2>
            <div className="space-y-3">
              {levels.map((item, index) => {
                const percent = Math.round(item.rate * 100);
                return (
                  <div key={item.level}>
                    <div className="flex items-center justify-between text-sm mb-1">
                      <span className="font-semibold text-gray-700">Lv.{item.level} · {item.name}</span>
                      <span className="text-gray-500">
                        预计认识 {item.estimated_known.toLocaleString()} / {item.total.toLocaleString()} 词（{percent}%）
                      </span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-gray-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${LEVEL_BAR_COLORS[index % LEVEL_BAR_COLORS.length]}`}
                        style={{ width: `${Math.max(2, Math.min(100, percent))}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="mt-4 rounded-xl bg-primary-50 border border-primary-100 p-3 text-sm text-primary-800">
              建议主攻难度：<b>Lv.{result.recommended_level} · {result.recommended_level_name}</b>
              <span className="text-xs opacity-80 block mt-1">
                这一档的预计认识率最接近 50%，属于“跳一跳够得着”的临界难度，最适合作为当前提升重点。
              </span>
            </div>
          </div>

          {result.wrong_words.length > 0 && (
            <div className="card mb-4">
              <h2 className="text-lg font-bold text-gray-800 mb-2">📝 本次答错的词（{result.wrong_words.length} 个）</h2>
              <div className="flex flex-wrap gap-2">
                {result.wrong_words.map((item, index) => (
                  <span key={`${item.word}-${index}`} className="px-3 py-1.5 rounded-lg bg-red-50 border border-red-100 text-sm text-gray-700">
                    <b>{item.word}</b> · {item.meaning}
                  </span>
                ))}
              </div>
              <p className="text-xs text-gray-400 mt-2">生成专属词库时，这些答错词会优先收录。</p>
            </div>
          )}

          <div className="card mb-4">
            <h2 className="text-lg font-bold text-gray-800 mb-2 flex items-center gap-2">
              <Sparkles size={20} className="text-amber-500" />
              生成对应难度的专属词库
            </h2>
            <p className="text-sm text-gray-500 mb-3">
              优先放入本次答错词，其余从全词库挑选“认识概率约 42%”的 i+1 临界难度词。生成后会保存到「我的词汇本」，可用于学习、挑战 AI，也可以拿来和好友 PK。
            </p>
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <span className="text-sm text-gray-600 font-medium">词库规模：</span>
              {BOOK_SIZES.map((size) => (
                <button
                  key={size}
                  onClick={() => setBookSize(size)}
                  className={`px-3 py-1.5 rounded-lg border text-sm font-semibold transition-colors ${
                    bookSize === size
                      ? 'border-primary-500 bg-primary-50 text-primary-700'
                      : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  {size} 词
                </button>
              ))}
            </div>
            <button
              onClick={handleGenerateBook}
              disabled={generating}
              className="w-full py-3.5 rounded-xl font-bold text-white bg-gradient-to-r from-amber-500 to-orange-500 hover:opacity-95 shadow-md disabled:opacity-60 flex items-center justify-center gap-2"
            >
              <Sparkles size={19} />
              {generating ? '正在生成专属词库…' : `生成 ${bookSize} 词的专属难度词库`}
            </button>
          </div>

          {generatedBook && (
            <div className="card mb-4 border-2 border-emerald-200 bg-emerald-50/70">
              <div className="flex items-center gap-2 font-bold text-emerald-700 mb-2">
                <CheckCircle size={20} />
                专属词库已生成：{generatedBook.book.name}
              </div>
              <div className="text-sm text-gray-600 mb-3">
                共 {generatedBook.book.word_count} 个词：本次答错词 {generatedBook.composition.wrong_count} 个 + i+1 临界难度词 {generatedBook.composition.frontier_count} 个。
              </div>
              <div className="flex flex-wrap gap-2 mb-3">
                {generatedBook.words.slice(0, 8).map((word) => (
                  <span key={word.id} className="px-2.5 py-1 rounded-lg bg-white border border-emerald-100 text-xs text-gray-700">
                    {word.word}
                  </span>
                ))}
                {generatedBook.words.length > 8 && (
                  <span className="px-2.5 py-1 rounded-lg bg-white border border-emerald-100 text-xs text-gray-400">
                    等 {generatedBook.words.length} 个词
                  </span>
                )}
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  onClick={() => onNavigate('vocab-books')}
                  className="flex-1 py-2.5 rounded-xl bg-primary-500 text-white font-semibold hover:bg-primary-600 flex items-center justify-center gap-2"
                >
                  <BookOpen size={17} />
                  查看我的词汇本
                </button>
                <button
                  onClick={() => onNavigate('challenge-ai')}
                  className="flex-1 py-2.5 rounded-xl bg-indigo-500 text-white font-semibold hover:bg-indigo-600 flex items-center justify-center gap-2"
                >
                  <Sparkles size={17} />
                  去挑战 AI
                </button>
              </div>
            </div>
          )}

          {error && <div className="mb-3 text-center text-sm text-red-100 bg-red-500/80 rounded-lg py-2 px-3">{error}</div>}

          <div className="flex flex-col sm:flex-row gap-3 mb-6">
            <button
              onClick={resetTest}
              className="flex-1 py-3 rounded-xl bg-white text-primary-700 font-semibold hover:bg-primary-50 flex items-center justify-center gap-2"
            >
              <RefreshCw size={18} />
              再测一次
            </button>
            <button
              onClick={() => onNavigate('home')}
              className="flex-1 py-3 rounded-xl bg-white/15 border border-white/30 text-white font-semibold hover:bg-white/25 flex items-center justify-center gap-2"
            >
              <ArrowLeft size={18} />
              返回首页
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
};

export default VocabTest;
