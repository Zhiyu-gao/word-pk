import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight, Camera, CheckCircle, Plus, RefreshCw, Sparkles, Trash2, Upload,
} from 'lucide-react';
import { mistakeApi } from '../services/api';
import { useGame } from '../context/GameContext';
import HandwritingImport from '../components/HandwritingImport';
import type { GeneratedMistakeBank, MistakeListData, UserMistakeItem, VocabBook } from '../types';
import { getErrorResponseData } from '../services/errors';

interface MistakesProps {
  onNavigate: (page: string) => void;
}

const levelOptions = [
  { id: 1, label: 'Lv.1 CET-4 基础' },
  { id: 2, label: 'Lv.2 CET-4 核心' },
  { id: 3, label: 'Lv.3 CET-6' },
  { id: 4, label: 'Lv.4 TOEFL' },
  { id: 5, label: 'Lv.5 IELTS/GRE' },
];

const emptyStats: MistakeListData['stats'] = { total: 0, active: 0, mastered: 0, by_level: {}, master_streak: 2 };

const Mistakes: React.FC<MistakesProps> = ({ onNavigate }) => {
  const { user, setNotification } = useGame();
  const [statusFilter, setStatusFilter] = useState<'active' | 'mastered' | 'all'>('active');
  const [mistakes, setMistakes] = useState<UserMistakeItem[]>([]);
  const [stats, setStats] = useState(emptyStats);
  const [books, setBooks] = useState<VocabBook[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);

  const [showAdd, setShowAdd] = useState(false);
  const [addForm, setAddForm] = useState({ word: '', meaning: '', phonetic: '', level: 2 });
  const [showImport, setShowImport] = useState(false);
  const [importText, setImportText] = useState('');
  const [showOcr, setShowOcr] = useState(false);
  const [showGenerate, setShowGenerate] = useState(false);
  const [genSize, setGenSize] = useState(30);
  const [genRatio, setGenRatio] = useState(0.4);
  const [generating, setGenerating] = useState(false);
  const [generated, setGenerated] = useState<GeneratedMistakeBank | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadList = useCallback(async (status: 'active' | 'mastered' | 'all' = statusFilter) => {
    try {
      const response = await mistakeApi.list(status);
      if (response.success) {
        setMistakes(response.data.mistakes);
        setStats(response.data.stats);
      }
    } catch (err) {
      setError(getErrorResponseData(err).detail || '加载错题本失败');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  const loadBooks = useCallback(async () => {
    try {
      const response = await mistakeApi.generatedBooks();
      if (response.success) setBooks(response.data);
    } catch {
      // 忽略列表加载失败
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    loadList(statusFilter);
  }, [user, statusFilter, loadList]);

  useEffect(() => {
    if (user) loadBooks();
  }, [user, loadBooks]);

  const refresh = async () => {
    await Promise.all([loadList(statusFilter), loadBooks()]);
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addForm.word.trim() || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const response = await mistakeApi.add({
        word: addForm.word.trim(),
        meaning: addForm.meaning.trim() || undefined,
        phonetic: addForm.phonetic.trim() || undefined,
        level: addForm.level,
      });
      if (response.success) {
        setNotification('已记入错题本');
        setAddForm({ word: '', meaning: '', phonetic: '', level: 2 });
        setShowAdd(false);
        await refresh();
      }
    } catch (err) {
      setError(getErrorResponseData(err).detail || '添加失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleImport = async () => {
    if (!importText.trim() || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const response = await mistakeApi.importText(importText);
      if (response.success) {
        const failed = response.data.failed.length;
        setNotification(`已导入 ${response.data.added} 个错词${failed ? `，${failed} 个未识别` : ''}`);
        setImportText('');
        setShowImport(false);
        await refresh();
      }
    } catch (err) {
      setError(getErrorResponseData(err).detail || '导入失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleMaster = async (item: UserMistakeItem) => {
    if (busyId) return;
    setBusyId(item.id);
    try {
      const response = await mistakeApi.setMaster(item.id, !item.mastered);
      if (response.success) {
        setNotification(item.mastered ? '已移回待巩固' : '已标记为掌握');
        await refresh();
      }
    } catch (err) {
      setError(getErrorResponseData(err).detail || '操作失败');
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (item: UserMistakeItem) => {
    if (busyId) return;
    setBusyId(item.id);
    try {
      const response = await mistakeApi.remove(item.id);
      if (response.success) {
        setNotification('已从错题本移除');
        await refresh();
      }
    } catch (err) {
      setError(getErrorResponseData(err).detail || '删除失败');
    } finally {
      setBusyId(null);
    }
  };

  const handleGenerate = async () => {
    if (generating) return;
    setGenerating(true);
    setError('');
    try {
      const response = await mistakeApi.generateBank({ size: genSize, fresh_ratio: genRatio });
      if (response.success) {
        setGenerated(response.data);
        setNotification('AI 强化词库已生成');
        await loadBooks();
      }
    } catch (err) {
      setError(getErrorResponseData(err).detail || '生成失败，请先在错题本里放几道题');
    } finally {
      setGenerating(false);
    }
  };

  if (!user) {
    return (
      <div className="min-h-screen py-3 md:py-8 px-3 md:px-4">
        <div className="card max-w-md mx-auto text-center">
          <p className="text-gray-700 mb-4">登录后即可使用个人错题本</p>
          <button onClick={() => onNavigate('login')} className="btn-primary">去登录</button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen py-3 md:py-8 px-3 md:px-4">
      <div className="max-w-4xl mx-auto">
        <div className="text-center mb-6">
          <h1 className="text-2xl md:text-4xl font-bold text-white mb-2 drop-shadow-lg">📕 错题本</h1>
          <p className="text-white/80">答错自动收录，连续答对 {stats.master_streak} 次自动掌握；可生成专属词库和好友 PK</p>
        </div>

        {/* 统计概览 */}
        <div className="card mb-6">
          <div className="grid grid-cols-3 gap-3 mb-4 text-center">
            <div className="p-3 bg-orange-50 rounded-xl">
              <div className="text-2xl font-bold text-orange-600">{stats.active}</div>
              <div className="text-xs text-gray-500 mt-1">待巩固</div>
            </div>
            <div className="p-3 bg-green-50 rounded-xl">
              <div className="text-2xl font-bold text-green-600">{stats.mastered}</div>
              <div className="text-xs text-gray-500 mt-1">已掌握</div>
            </div>
            <div className="p-3 bg-primary-50 rounded-xl">
              <div className="text-2xl font-bold text-primary-600">{stats.total}</div>
              <div className="text-xs text-gray-500 mt-1">累计收录</div>
            </div>
          </div>
          {Object.keys(stats.by_level).length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-gray-500">待巩固难度分布：</span>
              {levelOptions.map((lv) => (
                stats.by_level[String(lv.id)] ? (
                  <span key={lv.id} className="px-2 py-1 rounded-full bg-gray-100 text-gray-600">
                    {lv.label.split(' ')[0]} × {stats.by_level[String(lv.id)]}
                  </span>
                ) : null
              ))}
            </div>
          )}
          <div className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-2">
            <button
              onClick={() => { setShowAdd((v) => !v); setShowImport(false); setShowOcr(false); }}
              className="py-3 rounded-xl bg-primary-500 text-white font-semibold hover:bg-primary-600 transition-colors flex items-center justify-center gap-2"
            >
              <Plus size={18} /> 记一道错题
            </button>
            <button
              onClick={() => { setShowImport((v) => !v); setShowAdd(false); setShowOcr(false); }}
              className="py-3 rounded-xl bg-white border border-gray-200 text-gray-700 font-semibold hover:bg-gray-50 transition-colors flex items-center justify-center gap-2"
            >
              <Upload size={18} /> 批量导入
            </button>
            <button
              onClick={() => { setShowOcr((v) => !v); setShowAdd(false); setShowImport(false); setShowGenerate(false); }}
              className="py-3 rounded-xl bg-white border border-primary-300 text-primary-700 font-semibold hover:bg-primary-50 transition-colors flex items-center justify-center gap-2"
            >
              <Camera size={18} /> 拍照上传手写本
            </button>
            <button
              onClick={() => setShowGenerate((v) => !v)}
              className="py-3 rounded-xl bg-gradient-to-r from-orange-500 to-red-500 text-white font-semibold hover:opacity-95 transition-opacity flex items-center justify-center gap-2"
            >
              <Sparkles size={18} /> AI 生成强化词库
            </button>
          </div>

          {showOcr && (
            <div className="mt-4">
              <HandwritingImport mode="mistakes" onImported={refresh} />
            </div>
          )}

          {error && <div className="mt-3 text-sm text-red-600 bg-red-50 rounded-lg p-2">{error}</div>}

          {showAdd && (
            <form onSubmit={handleAdd} className="mt-4 p-4 rounded-xl bg-gray-50 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  value={addForm.word}
                  onChange={(e) => setAddForm((f) => ({ ...f, word: e.target.value }))}
                  placeholder="英文单词（必填），如 abandon"
                  className="px-3 py-2.5 rounded-lg border border-gray-200 focus:outline-none focus:border-primary-500 bg-white"
                />
                <input
                  value={addForm.meaning}
                  onChange={(e) => setAddForm((f) => ({ ...f, meaning: e.target.value }))}
                  placeholder="中文释义（词库已有可留空）"
                  className="px-3 py-2.5 rounded-lg border border-gray-200 focus:outline-none focus:border-primary-500 bg-white"
                />
                <input
                  value={addForm.phonetic}
                  onChange={(e) => setAddForm((f) => ({ ...f, phonetic: e.target.value }))}
                  placeholder="音标（选填），如 /əˈbændən/"
                  className="px-3 py-2.5 rounded-lg border border-gray-200 focus:outline-none focus:border-primary-500 bg-white"
                />
                <select
                  value={addForm.level}
                  onChange={(e) => setAddForm((f) => ({ ...f, level: Number(e.target.value) }))}
                  className="px-3 py-2.5 rounded-lg border border-gray-200 focus:outline-none focus:border-primary-500 bg-white"
                >
                  {levelOptions.map((lv) => <option key={lv.id} value={lv.id}>{lv.label}</option>)}
                </select>
              </div>
              <div className="text-xs text-gray-500">提示：词库（5000 词）里已有的单词只填单词即可；自定义词需要同时填写中文释义。</div>
              <button type="submit" disabled={submitting || !addForm.word.trim()} className="w-full py-2.5 rounded-lg bg-primary-500 text-white font-semibold disabled:opacity-50">
                {submitting ? '保存中...' : '保存到错题本'}
              </button>
            </form>
          )}

          {showImport && (
            <div className="mt-4 p-4 rounded-xl bg-gray-50 space-y-3">
              <textarea
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                rows={5}
                placeholder={'每行一个，支持以下格式：\nabandon,放弃\nbanana 香蕉\n1. orange,柑橘'}
                className="w-full px-3 py-2.5 rounded-lg border border-gray-200 focus:outline-none focus:border-primary-500 bg-white text-sm"
              />
              <button onClick={handleImport} disabled={submitting || !importText.trim()} className="w-full py-2.5 rounded-lg bg-primary-500 text-white font-semibold disabled:opacity-50">
                {submitting ? '导入中...' : '开始导入'}
              </button>
            </div>
          )}

          {showGenerate && (
            <div className="mt-4 p-4 rounded-xl bg-orange-50/70 border border-orange-100 space-y-3">
              <div className="text-sm font-semibold text-gray-800">✨ AI 根据错题生成强化词库</div>
              <p className="text-xs text-gray-600">
                先分析你的错题难度分布（本地 Qwen3.5-4B），再把「原错题 + 同难度/形近同根强化词」组成一个新词库，保存到「我的词汇本」，可以直接拿去和好友 PK、排位赛或 AI 陪练。
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-gray-500">词库总词数</label>
                  <select value={genSize} onChange={(e) => setGenSize(Number(e.target.value))} className="mt-1 w-full px-3 py-2.5 rounded-lg border border-gray-200 bg-white">
                    {[20, 30, 50, 80, 100].map((n) => <option key={n} value={n}>{n} 词</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-gray-500">组成方式</label>
                  <select value={genRatio} onChange={(e) => setGenRatio(Number(e.target.value))} className="mt-1 w-full px-3 py-2.5 rounded-lg border border-gray-200 bg-white">
                    <option value={0}>只用我的错题</option>
                    <option value={0.4}>错题为主 + 40% 同难度强化词（推荐）</option>
                    <option value={0.6}>错题 + 60% 同难度强化词</option>
                  </select>
                </div>
              </div>
              <button
                onClick={handleGenerate}
                disabled={generating || stats.total === 0}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-orange-500 to-red-500 text-white font-bold disabled:opacity-50 flex items-center justify-center gap-2"
              >
                <Sparkles size={18} /> {generating ? 'AI 分析错题并组卷中...' : stats.total === 0 ? '先往错题本里加几道题' : '生成强化词库'}
              </button>

              {generated && (
                <div className="p-4 rounded-xl bg-white border border-orange-100">
                  <div className="font-bold text-gray-800 mb-1">{generated.book.name}</div>
                  <div className="text-xs text-gray-500 mb-2">{generated.book.description}</div>
                  <div className="flex flex-wrap gap-2 mb-3 text-xs">
                    <span className="px-2 py-1 rounded-full bg-orange-100 text-orange-700">错题 {generated.composition.mistake_count} 个</span>
                    <span className="px-2 py-1 rounded-full bg-primary-50 text-primary-700">同难度强化词 {generated.composition.fresh_count} 个</span>
                    <span className="px-2 py-1 rounded-full bg-gray-100 text-gray-600">共 {generated.composition.total} 词</span>
                    <span className="px-2 py-1 rounded-full bg-green-50 text-green-600">{generated.composition.ai_used ? 'AI 诊断已生成' : '规则诊断（模型离线）'}</span>
                  </div>
                  {generated.composition.comment && (
                    <div className="text-sm text-gray-700 bg-orange-50 rounded-lg p-3 mb-3">🤖 {generated.composition.comment}</div>
                  )}
                  <div className="flex flex-wrap gap-1.5 mb-3">
                    {generated.words.slice(0, 16).map((w) => (
                      <span key={w.id} className="px-2 py-1 rounded bg-gray-100 text-gray-700 text-xs">{w.word}</span>
                    ))}
                    {generated.words.length > 16 && <span className="text-xs text-gray-500">等 {generated.words.length} 词</span>}
                  </div>
                  <button
                    onClick={() => onNavigate('home')}
                    className="w-full py-2.5 rounded-lg bg-primary-500 text-white font-semibold flex items-center justify-center gap-2"
                  >
                    去好友对战 / 排位赛用它 <ArrowRight size={16} />
                  </button>
                  <div className="text-xs text-gray-500 mt-2">
                    用法：回首页 → 好友列表点「好友对战」，词库来源选「我的错题本」或「我的词汇本」并勾选这本 AI 词库即可。
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 错题列表 */}
        <div className="card mb-6">
          <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
            <h2 className="text-xl font-bold text-gray-800">我的错题</h2>
            <div className="flex bg-gray-100 rounded-lg p-1 text-sm">
              {([
                ['active', `待巩固 ${stats.active}`],
                ['mastered', `已掌握 ${stats.mastered}`],
                ['all', `全部 ${stats.total}`],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setStatusFilter(key)}
                  className={`px-3 py-1.5 rounded-md transition-colors ${
                    statusFilter === key ? 'bg-white text-primary-600 font-semibold shadow-sm' : 'text-gray-500'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="text-center text-gray-500 py-8">加载中...</div>
          ) : mistakes.length === 0 ? (
            <div className="text-center py-10">
              <div className="text-5xl mb-3">📭</div>
              <p className="text-gray-600 mb-1">
                {statusFilter === 'mastered' ? '还没有已掌握的错词' : '错题本还是空的'}
              </p>
              <p className="text-sm text-gray-500">
                在排位赛、AI 陪练、单词闯关、好友对战、单人练习里答错的词会自动出现在这里，也可以点上面的「记一道错题」手动添加
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {mistakes.map((item) => (
                <div key={item.id} className={`p-4 rounded-xl border ${item.mastered ? 'bg-green-50/40 border-green-100' : 'bg-gray-50 border-gray-100'}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xl font-bold text-gray-800">{item.word}</span>
                        {item.phonetic && <span className="text-sm text-gray-500">{item.phonetic}</span>}
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-white border border-gray-200 text-gray-500">{item.level_name}</span>
                        {item.mastered && (
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-green-100 text-green-700 inline-flex items-center gap-1">
                            <CheckCircle size={12} /> 已掌握
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 text-gray-700">{item.meaning}</div>
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
                        <span className="text-red-500 font-medium">错 {item.wrong_count} 次</span>
                        <span>最近来源：{item.last_source_label}</span>
                        {item.last_wrong_answer && !item.mastered && (
                          <span className="truncate max-w-[260px]">上次选了：{item.last_wrong_answer}</span>
                        )}
                        {!item.mastered && (
                          <span>掌握进度：连续答对 {Math.min(item.correct_streak, stats.master_streak)}/{stats.master_streak}</span>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-col gap-2 shrink-0">
                      <button
                        onClick={() => handleToggleMaster(item)}
                        disabled={busyId === item.id}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                          item.mastered ? 'bg-white text-orange-600 border border-orange-200' : 'bg-green-500 text-white hover:bg-green-600'
                        }`}
                      >
                        {item.mastered ? '移回待巩固' : '标记已掌握'}
                      </button>
                      <button
                        onClick={() => handleRemove(item)}
                        disabled={busyId === item.id}
                        className="px-3 py-1.5 rounded-lg text-xs text-gray-500 hover:text-red-600 hover:bg-red-50 inline-flex items-center justify-center gap-1"
                      >
                        <Trash2 size={13} /> 删除
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* AI 生成词库记录 */}
        <div className="card">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-bold text-gray-800">AI 已生成的强化词库</h2>
            <button onClick={loadBooks} className="text-xs text-gray-500 hover:text-primary-600 inline-flex items-center gap-1">
              <RefreshCw size={13} /> 刷新
            </button>
          </div>
          {books.length === 0 ? (
            <p className="text-sm text-gray-500">还没有生成记录。先点上方「AI 生成强化词库」，之后和好友 PK 时在「我的词汇本」里勾选它即可。</p>
          ) : (
            <div className="space-y-3">
              {books.map((book) => (
                <div key={book.id} className="p-3 rounded-xl bg-gray-50 border border-gray-100">
                  <div className="flex items-center justify-between gap-3">
                    <div className="font-semibold text-gray-800">{book.name}</div>
                    <span className="text-xs text-primary-600 whitespace-nowrap">{book.word_count} 词</span>
                  </div>
                  {book.description && <div className="text-xs text-gray-500 mt-1">{book.description}</div>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Mistakes;
