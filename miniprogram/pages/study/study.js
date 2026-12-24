const { wordApi, vocabBookApi, mistakeApi } = require('../../utils/api');
const { LEVELS, SOURCE_MODES } = require('../../utils/constants');
const session = require('../../utils/session');

Page({
  data: {
    levels: LEVELS,
    level: 1,
    sourceModes: SOURCE_MODES,
    sourceMode: 'official',
    vocabBooks: [],
    bookId: null,
    review: false,
    loadingWords: false,
    error: '',
    stage: 'setup',
    words: [],
    index: 0,
    total: 0,
    showMeaning: false,
    knownCount: 0,
    unknownCount: 0,
    current: null,
    unknownWords: [],
  },

  onShow() {
    if (!session.ensureLogin()) return;
    const storedLevel = wx.getStorageSync('selectedLevel');
    if (storedLevel) this.setData({ level: Number(storedLevel) || 1 });
    this.loadBooks();
  },

  async loadBooks() {
    try {
      const response = await vocabBookApi.list();
      const vocabBooks = (response.data || []).map((book) => ({
        ...book,
        displayName: (book.kind === 'ai_generated' ? '✨ ' : '') + book.name,
      }));
      const stillExists = vocabBooks.some((book) => book.id === this.data.bookId);
      this.setData({ vocabBooks, bookId: stillExists ? this.data.bookId : null });
    } catch (err) {
      // 忽略
    }
  },

  chooseLevel(e) {
    this.setData({ level: Number(e.currentTarget.dataset.id), error: '' });
  },

  chooseSource(e) {
    this.setData({ sourceMode: e.currentTarget.dataset.mode, error: '' });
  },

  chooseBook(e) {
    this.setData({ bookId: Number(e.currentTarget.dataset.id), error: '' });
  },

  toggleReview(e) {
    this.setData({ review: !!e.detail.value });
  },

  async startStudy() {
    const { sourceMode, level, bookId, review, loadingWords } = this.data;
    if (loadingWords) return;
    if (sourceMode === 'custom' && !bookId) {
      wx.showToast({ title: '请先选一本词汇本', icon: 'none' });
      return;
    }
    this.setData({ loadingWords: true, error: '' });
    try {
      const response = await wordApi.randomBySource({
        count: 20,
        level: (sourceMode === 'official' || sourceMode === 'mixed') ? level : undefined,
        source_mode: sourceMode,
        book_ids: (sourceMode === 'custom' || sourceMode === 'mixed') && bookId ? [bookId] : [],
        review,
      });
      const words = response.data || [];
      if (!words.length) {
        this.setData({ loadingWords: false, error: '这个来源里暂时没有可用单词（比如错题本为空，或已学词都复习完了）' });
        return;
      }
      this.setData({
        loadingWords: false,
        stage: 'cards',
        words,
        total: words.length,
        index: 0,
        current: words[0],
        showMeaning: false,
        knownCount: 0,
        unknownCount: 0,
        unknownWords: [],
      });
    } catch (err) {
      this.setData({ loadingWords: false, error: err.message || '获取单词失败' });
    }
  },

  reveal() {
    this.setData({ showMeaning: true });
  },

  markUnknown() {
    const current = this.data.current;
    const unknownWords = this.data.unknownWords.slice();
    if (current) {
      unknownWords.push(current);
      // 学习模式里标记“不认识”的词自动记入错题本，方便之后用错题本出题 / 生成 AI 强化词库
      mistakeApi.add({
        word: current.word,
        meaning: current.meaning,
        phonetic: current.phonetic || undefined,
        level: current.level || 1,
      }).catch(() => {});
    }
    this.setData({ unknownCount: this.data.unknownCount + 1, unknownWords });
    this.nextCard();
  },

  markKnown() {
    this.setData({ knownCount: this.data.knownCount + 1 });
    this.nextCard();
  },

  nextCard() {
    const nextIndex = this.data.index + 1;
    if (nextIndex >= this.data.words.length) {
      this.setData({ stage: 'done', showMeaning: false });
      return;
    }
    this.setData({
      index: nextIndex,
      current: this.data.words[nextIndex],
      showMeaning: false,
    });
  },

  restart() {
    this.setData({ stage: 'setup', words: [], current: null, error: '' });
  },

  studyAgain() {
    this.startStudy();
  },

  goIndex() {
    wx.switchTab({ url: '/pages/index/index' });
  },
});