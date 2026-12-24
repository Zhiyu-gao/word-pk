const { aiApi, duelApi, friendApi, vocabBookApi, mistakeApi } = require('../../utils/api');
const { LEVELS, AI_LEVELS_FALLBACK, SOURCE_LABELS } = require('../../utils/constants');
const session = require('../../utils/session');
const ws = require('../../utils/ws');
const { winRateText } = require('../../utils/format');

const AI_SOURCES = [
  { value: 'official', label: '官方词库', hint: '使用上方所选难度' },
  { value: 'mistakes', label: '我的错题本', hint: '用待巩固错词对战' },
  { value: 'custom', label: '我的词汇本', hint: '选一本自建 / AI 词库' },
];

Page({
  data: {
    user: null,
    winRateText: '0%',
    levels: LEVELS,
    selectedLevel: 1,
    aiLevels: AI_LEVELS_FALLBACK,
    aiLevel: 1,
    aiLevelDesc: '',
    aiSources: AI_SOURCES,
    aiSourceMode: 'official',
    vocabBooks: [],
    aiBookId: null,
    mistakesActive: 0,
    mistakesTotal: 0,
    pendingChallenges: [],
    friendRequests: [],
    friendsCount: 0,
    aiStatusText: 'AI 状态检测中...',
    error: '',
    canStartAi: true,
  },

  onLoad() {
    this._offHandlers = [
      ws.on('challenge_received', () => this.loadPending()),
      ws.on('challenge_accepted', () => this.loadPending()),
      ws.on('challenge_cancelled', () => this.loadPending()),
      ws.on('friend_request_received', () => this.loadPending()),
      ws.on('friend_request_accepted', () => this.loadPending()),
    ];
    this.syncAiLevelDesc();
  },

  onUnload() {
    (this._offHandlers || []).forEach((off) => off());
    this._offHandlers = [];
  },

  onShow() {
    if (!session.ensureLogin()) return;
    const storedLevel = wx.getStorageSync('selectedLevel');
    if (storedLevel) {
      this.setData({ selectedLevel: Number(storedLevel) || 1 });
    }
    const user = session.getUser();
    this.setData({ user, winRateText: winRateText(user) });
    this.refreshAiStatus();
    this.loadPending();
    this.loadVocabAndMistakes();
    const app = getApp();
    if (app && app.refreshMe) {
      app.refreshMe().then((fresh) => {
        if (fresh) {
          this.setData({ user: fresh, winRateText: winRateText(fresh) });
        }
      });
    }
  },

  async refreshAiStatus() {
    try {
      const response = await aiApi.status();
      if (response.success && response.data) {
        const data = response.data;
        const levels = (data.levels && data.levels.length) ? data.levels : AI_LEVELS_FALLBACK;
        const modelName = String(data.model || 'Qwen3.5-0.8B').split('/').pop();
        const aiStatusText = data.online
          ? `本地模型在线：${modelName}`
          : '模型离线，AI 由规则引擎兜底（仍可对战）';
        this.setData({ aiLevels: levels, aiStatusText });
        this.syncAiLevelDesc();
      }
    } catch (err) {
      this.setData({ aiStatusText: 'AI 状态获取失败，不影响对战' });
    }
  },

  syncAiLevelDesc() {
    const current = (this.data.aiLevels || []).find((item) => item.level === this.data.aiLevel);
    this.setData({ aiLevelDesc: current ? `${current.title} · ${current.desc}` : '' });
  },

  async loadPending() {
    try {
      const [pendingRes, requestsRes, friendsRes] = await Promise.all([
        duelApi.pending(),
        friendApi.requests(),
        friendApi.list(),
      ]);
      const pendingChallenges = (pendingRes.data || []).map((item) => ({
        ...item,
        sourceLabel: SOURCE_LABELS[(item.settings && item.settings.source_mode) || 'official'] || '官方词库',
      }));
      this.setData({
        pendingChallenges,
        friendRequests: requestsRes.data || [],
        friendsCount: (friendsRes.data || []).length,
      });
    } catch (err) {
      // 首页次要数据，加载失败不阻塞
    }
  },

  async loadVocabAndMistakes() {
    try {
      const [booksRes, mistakesRes] = await Promise.all([
        vocabBookApi.list(),
        mistakeApi.list('active'),
      ]);
      const books = (booksRes.data || []).map((book) => ({
        ...book,
        displayName: (book.kind === 'ai_generated' ? '✨ ' : '') + book.name,
      }));
      const stats = (mistakesRes.data && mistakesRes.data.stats) || { active: 0, total: 0 };
      const aiBookId = books.some((book) => book.id === this.data.aiBookId) ? this.data.aiBookId : null;
      this.setData({
        vocabBooks: books,
        aiBookId,
        mistakesActive: stats.active,
        mistakesTotal: stats.total,
      });
      this.updateCanStartAi();
    } catch (err) {
      // 忽略
    }
  },

  updateCanStartAi() {
    const { aiSourceMode, selectedLevel, aiBookId } = this.data;
    let canStartAi = true;
    if (aiSourceMode === 'official') canStartAi = selectedLevel !== null && selectedLevel !== undefined;
    if (aiSourceMode === 'custom') canStartAi = !!aiBookId;
    this.setData({ canStartAi });
  },

  selectLevel(e) {
    const levelId = Number(e.currentTarget.dataset.id);
    wx.setStorageSync('selectedLevel', levelId);
    this.setData({ selectedLevel: levelId, error: '' });
    this.updateCanStartAi();
  },

  selectAiLevel(e) {
    const aiLevel = Number(e.currentTarget.dataset.level);
    this.setData({ aiLevel });
    this.syncAiLevelDesc();
  },

  selectAiSource(e) {
    const mode = e.currentTarget.dataset.mode;
    this.setData({ aiSourceMode: mode, error: '' });
    this.updateCanStartAi();
  },

  selectAiBook(e) {
    const aiBookId = Number(e.currentTarget.dataset.id);
    this.setData({ aiBookId, error: '' });
    this.updateCanStartAi();
  },

  startAiBattle() {
    if (!session.ensureLogin()) return;
    const { aiSourceMode, selectedLevel, aiBookId, aiLevel, mistakesTotal, canStartAi, vocabBooks } = this.data;
    if (!canStartAi) {
      wx.showToast({ title: aiSourceMode === 'custom' ? '请先选一本词汇本' : '请先选择词库难度', icon: 'none' });
      return;
    }
    if (aiSourceMode === 'mistakes' && mistakesTotal === 0) {
      wx.showToast({ title: '错题本还是空的，先去记录错题', icon: 'none' });
      return;
    }
    let config;
    if (aiSourceMode === 'mistakes') {
      config = { ai_level: aiLevel, source_mode: 'mistakes', official_levels: [], book_ids: [] };
    } else if (aiSourceMode === 'custom') {
      const book = vocabBooks.find((item) => item.id === aiBookId);
      if (!book) {
        wx.showToast({ title: '请先选一本词汇本', icon: 'none' });
        return;
      }
      config = { ai_level: aiLevel, source_mode: 'custom', official_levels: [], book_ids: [aiBookId] };
    } else {
      config = { ai_level: aiLevel, source_mode: 'official', official_levels: [selectedLevel], book_ids: [] };
    }
    wx.setStorageSync('aiBattleConfig', config);
    wx.navigateTo({ url: '/pages/ai-battle/ai-battle' });
  },

  goAiChallenge() {
    wx.navigateTo({ url: '/pages/ai-challenge/ai-challenge' });
  },

  goDuel() {
    wx.switchTab({ url: '/pages/duel/duel' });
  },

  goMistakes() {
    wx.switchTab({ url: '/pages/mistakes/mistakes' });
  },

  goVocabBooks() {
    wx.navigateTo({ url: '/pages/vocab-books/vocab-books' });
  },

  goStudy() {
    wx.navigateTo({ url: '/pages/study/study' });
  },

  goRanking() {
    wx.navigateTo({ url: '/pages/ranking/ranking' });
  },

  async acceptChallenge(e) {
    const duelId = Number(e.currentTarget.dataset.id);
    try {
      const response = await duelApi.accept(duelId);
      if (response.success) {
        wx.setStorageSync('activeDuelId', duelId);
        wx.navigateTo({ url: '/pages/duel-battle/duel-battle' });
      }
    } catch (err) {
      wx.showToast({ title: err.message || '接受挑战失败', icon: 'none' });
      this.loadPending();
    }
  },

  async rejectChallenge(e) {
    const duelId = Number(e.currentTarget.dataset.id);
    try {
      await duelApi.reject(duelId);
      wx.showToast({ title: '已拒绝挑战', icon: 'none' });
      this.loadPending();
    } catch (err) {
      wx.showToast({ title: err.message || '操作失败', icon: 'none' });
    }
  },

  async acceptFriendRequest(e) {
    const requestId = Number(e.currentTarget.dataset.id);
    try {
      await friendApi.accept(requestId);
      wx.showToast({ title: '已添加好友', icon: 'success' });
      this.loadPending();
    } catch (err) {
      wx.showToast({ title: err.message || '操作失败', icon: 'none' });
    }
  },

  async rejectFriendRequest(e) {
    const requestId = Number(e.currentTarget.dataset.id);
    try {
      await friendApi.reject(requestId);
      this.loadPending();
    } catch (err) {
      wx.showToast({ title: err.message || '操作失败', icon: 'none' });
    }
  },
});