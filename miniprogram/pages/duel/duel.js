const { friendApi, duelApi, vocabBookApi, mistakeApi } = require('../../utils/api');
const { LEVELS, LEVEL_NAMES, SOURCE_MODES, SOURCE_LABELS } = require('../../utils/constants');
const { formatDateTime } = require('../../utils/format');
const session = require('../../utils/session');
const ws = require('../../utils/ws');

const DEFAULT_SETTINGS = {
  source_mode: 'official',
  official_levels: [1],
  book_ids: [],
};

Page({
  data: {
    loading: false,
    error: '',
    friends: [],
    requests: [],
    pendingDuels: [],
    history: [],
    vocabBooks: [],
    showSearch: false,
    searchKeyword: '',
    searchResults: [],
    searching: false,
    // 发起挑战弹窗
    challengeTarget: null,
    sourceModes: SOURCE_MODES,
    settings: DEFAULT_SETTINGS,
    levelOptions: [],
    bookOptions: [],
    settingsHint: '',
    canSubmit: true,
    sending: false,
  },

  onLoad() {
    this._openingDuel = false;
    this._lastOpenedDuelId = null;
    const refresh = () => this.loadAll();
    this._offHandlers = [
      ws.on('challenge_received', refresh),
      ws.on('challenge_cancelled', refresh),
      ws.on('challenge_rejected', refresh),
      ws.on('duel_started', refresh),
      ws.on('online_status_changed', refresh),
      ws.on('friend_request_received', refresh),
      ws.on('friend_request_accepted', refresh),
      ws.on('challenge_accepted', (data) => {
        // 自己点“接受”时由 acceptPending 负责跳转，这里只处理“对方接受了我的挑战”
        if (this._openingDuel) {
          refresh();
          return;
        }
        refresh();
        const duelId = data && data.duel_id;
        if (duelId && this._lastOpenedDuelId !== duelId) {
          this.openDuelBattle(duelId);
        }
      }),
    ];
  },

  onUnload() {
    (this._offHandlers || []).forEach((off) => off());
    this._offHandlers = [];
  },

  onShow() {
    if (!session.ensureLogin()) return;
    this.loadAll();
  },

  async loadAll() {
    this.setData({ loading: true, error: '' });
    try {
      const [friendsRes, requestsRes, pendingRes, historyRes, booksRes] = await Promise.all([
        friendApi.list(),
        friendApi.requests(),
        duelApi.pending(),
        duelApi.history(),
        vocabBookApi.list(),
      ]);
      const myId = (session.getUser() || {}).id;
      const friends = (friendsRes.data || []).map((item) => ({
        ...item,
        isOnline: !!item.is_online,
        initial: item.nickname ? String(item.nickname).slice(0, 1).toUpperCase() : '?',
      }));
      const pendingDuels = (pendingRes.data || []).map((item) => ({
        ...item,
        settingsText: this.describeSettings(item.settings || {}),
      }));
      const history = (historyRes.data || []).slice(0, 10).map((item) => {
        const isDraw = item.your_score === item.opponent_score;
        return {
          ...item,
          isDraw,
          resultText: item.is_winner ? '胜' : (isDraw ? '平' : '负'),
          resultClass: item.is_winner ? 'tag-green' : (isDraw ? 'tag' : 'tag-red'),
          scoreText: `${item.your_score} : ${item.opponent_score}`,
          completedAtText: formatDateTime(item.completed_at),
        };
      });
      const vocabBooks = (booksRes.data || []).map((book) => ({
        ...book,
        displayName: (book.kind === 'ai_generated' ? '✨ ' : '') + book.name,
      }));
      this._myId = myId;
      this.setData({
        loading: false,
        friends,
        requests: requestsRes.data || [],
        pendingDuels,
        history,
        vocabBooks,
      });
    } catch (err) {
      this.setData({ loading: false, error: err.message || '加载失败' });
    }
  },

  describeSettings(settings) {
    const mode = settings.source_mode || 'official';
    const parts = [SOURCE_LABELS[mode] || '官方词库'];
    if ((mode === 'official' || mode === 'mixed') && settings.official_levels && settings.official_levels.length) {
      parts.push(settings.official_levels.map((lv) => LEVEL_NAMES[lv] || `Lv.${lv}`).join(' / '));
    }
    if ((mode === 'custom' || mode === 'mixed') && settings.book_names && settings.book_names.length) {
      parts.push(settings.book_names.join('、'));
    }
    if (mode === 'mistakes') parts.push('挑战者的错题本');
    return parts.join(' · ');
  },

  // ---------- 收到的挑战 ----------
  async acceptPending(e) {
    const duelId = Number(e.currentTarget.dataset.id);
    if (this._openingDuel) return;
    this._openingDuel = true;
    try {
      const response = await duelApi.accept(duelId);
      if (response.success) {
        this.openDuelBattle(duelId);
      }
    } catch (err) {
      wx.showToast({ title: err.message || '接受挑战失败', icon: 'none' });
      this.loadAll();
    } finally {
      this._openingDuel = false;
    }
  },

  async rejectPending(e) {
    const duelId = Number(e.currentTarget.dataset.id);
    try {
      await duelApi.reject(duelId);
      wx.showToast({ title: '已拒绝挑战', icon: 'none' });
      this.loadAll();
    } catch (err) {
      wx.showToast({ title: err.message || '操作失败', icon: 'none' });
    }
  },

  openDuelBattle(duelId) {
    this._lastOpenedDuelId = duelId;
    wx.setStorageSync('activeDuelId', duelId);
    wx.navigateTo({ url: '/pages/duel-battle/duel-battle' });
  },

  // ---------- 好友申请 ----------
  async acceptRequest(e) {
    const requestId = Number(e.currentTarget.dataset.id);
    try {
      await friendApi.accept(requestId);
      wx.showToast({ title: '已添加好友', icon: 'success' });
      this.loadAll();
    } catch (err) {
      wx.showToast({ title: err.message || '操作失败', icon: 'none' });
    }
  },

  async rejectRequest(e) {
    const requestId = Number(e.currentTarget.dataset.id);
    try {
      await friendApi.reject(requestId);
      this.loadAll();
    } catch (err) {
      wx.showToast({ title: err.message || '操作失败', icon: 'none' });
    }
  },

  // ---------- 添加好友 ----------
  toggleSearch() {
    this.setData({ showSearch: !this.data.showSearch });
  },

  noop() {
    // 阻止点击弹窗内容时冒泡到遮罩关闭弹窗
  },

  onSearchInput(e) {
    this.setData({ searchKeyword: e.detail.value });
  },

  async doSearch() {
    const keyword = (this.data.searchKeyword || '').trim();
    if (!keyword) {
      wx.showToast({ title: '输入昵称或邮箱搜索', icon: 'none' });
      return;
    }
    this.setData({ searching: true });
    try {
      const response = await friendApi.search(keyword);
      const statusLabels = { none: '', pending: '已申请', received: '对方已申请', friend: '已是好友' };
      const results = (response.data || []).map((item) => ({
        ...item,
        statusLabel: statusLabels[item.status] || '',
        initial: item.nickname ? String(item.nickname).slice(0, 1).toUpperCase() : '?',
      }));
      this.setData({ searchResults: results });
    } catch (err) {
      wx.showToast({ title: err.message || '搜索失败', icon: 'none' });
    } finally {
      this.setData({ searching: false });
    }
  },

  async addFriend(e) {
    const friendId = Number(e.currentTarget.dataset.id);
    try {
      const response = await friendApi.add(friendId);
      const status = response.data && response.data.status;
      wx.showToast({ title: status === 'accepted' ? '已添加为好友' : '好友申请已发送', icon: 'success' });
      await this.loadAll();
      await this.doSearch();
    } catch (err) {
      wx.showToast({ title: err.message || '添加失败', icon: 'none' });
    }
  },

  async acceptSearchItem(e) {
    const requestId = Number(e.currentTarget.dataset.requestId);
    if (!requestId) return;
    try {
      await friendApi.accept(requestId);
      wx.showToast({ title: '已添加为好友', icon: 'success' });
      await this.loadAll();
      await this.doSearch();
    } catch (err) {
      wx.showToast({ title: err.message || '操作失败', icon: 'none' });
    }
  },

  // ---------- 发起挑战 ----------
  challengeFriend(e) {
    const friendId = Number(e.currentTarget.dataset.id);
    const friend = this.data.friends.find((item) => item.id === friendId);
    if (!friend) return;
    const settings = {
      source_mode: DEFAULT_SETTINGS.source_mode,
      official_levels: DEFAULT_SETTINGS.official_levels.slice(),
      book_ids: [],
    };
    this.setData({
      challengeTarget: friend,
      settings,
      settingsHint: '',
    });
    this.refreshSettingsView();
  },

  closeChallenge() {
    this.setData({ challengeTarget: null, settingsHint: '' });
  },

  refreshSettingsView() {
    const { settings, vocabBooks } = this.data;
    const mode = settings.source_mode;
    const levelOptions = LEVELS.map((lv) => ({
      ...lv,
      active: settings.official_levels.indexOf(lv.id) >= 0,
    }));
    const bookOptions = vocabBooks.map((book) => ({
      ...book,
      picked: settings.book_ids.indexOf(book.id) >= 0,
    }));
    let settingsHint = '';
    let canSubmit = true;
    if (mode === 'mistakes') {
      settingsHint = '将用你的错题本出题（优先待巩固的错词，最多 10 题），对方答同一套题。';
    } else if (mode === 'official') {
      settingsHint = '从官方词库按所选难度抽题。';
      canSubmit = settings.official_levels.length > 0;
    } else if (mode === 'custom') {
      settingsHint = '从你勾选的词汇本（含 AI 错题强化词库）里抽题。';
      canSubmit = settings.book_ids.length > 0;
    } else if (mode === 'mixed') {
      settingsHint = '官方难度 + 你的词汇本混合抽题。';
      canSubmit = settings.official_levels.length > 0 && settings.book_ids.length > 0;
    }
    this.setData({ levelOptions, bookOptions, settingsHint, canSubmit });
  },

  chooseSource(e) {
    const mode = e.currentTarget.dataset.mode;
    const prev = this.data.settings;
    const settings = {
      source_mode: mode,
      official_levels: (mode === 'custom' || mode === 'mistakes') ? [] : (prev.official_levels.length ? prev.official_levels : [1]),
      book_ids: (mode === 'official' || mode === 'mistakes') ? [] : prev.book_ids,
    };
    this.setData({ settings });
    this.refreshSettingsView();
  },

  toggleLevel(e) {
    const levelId = Number(e.currentTarget.dataset.id);
    const current = this.data.settings.official_levels.slice();
    const index = current.indexOf(levelId);
    if (index >= 0) current.splice(index, 1);
    else current.push(levelId);
    this.setData({ 'settings.official_levels': current });
    this.refreshSettingsView();
  },

  toggleBook(e) {
    const bookId = Number(e.currentTarget.dataset.id);
    const current = this.data.settings.book_ids.slice();
    const index = current.indexOf(bookId);
    if (index >= 0) current.splice(index, 1);
    else current.push(bookId);
    this.setData({ 'settings.book_ids': current });
    this.refreshSettingsView();
  },

  async confirmChallenge() {
    const { challengeTarget, settings, canSubmit, sending } = this.data;
    if (!challengeTarget || sending) return;
    if (!canSubmit) {
      wx.showToast({ title: settings.source_mode === 'official' ? '至少选一个难度' : '请按提示完成选择', icon: 'none' });
      return;
    }
    this.setData({ sending: true });
    try {
      if (settings.source_mode === 'mistakes') {
        const listRes = await mistakeApi.list('all');
        const total = (listRes.data && listRes.data.stats && listRes.data.stats.total) || 0;
        if (total === 0) {
          wx.showToast({ title: '你的错题本还是空的，先记录错题或换来源', icon: 'none' });
          this.setData({ sending: false });
          return;
        }
      }
      const payload = {
        source_mode: settings.source_mode,
        official_levels: settings.official_levels,
        book_ids: settings.book_ids,
      };
      const response = await duelApi.challenge(challengeTarget.id, payload);
      const data = response.data || {};
      const myId = (session.getUser() || {}).id;
      if (data.status === 'accepted' || data.status === 'in_progress') {
        this.setData({ challengeTarget: null });
        this.openDuelBattle(data.duel_id);
        return;
      }
      if (data.status === 'pending' && data.challenger_id !== myId) {
        this.setData({ challengeTarget: null });
        wx.showToast({ title: '对方已向你发起挑战，请先接受邀请', icon: 'none' });
        this.loadAll();
        return;
      }
      this.setData({ challengeTarget: null });
      wx.showToast({ title: data.existing ? '已有未完成的对战' : '挑战已发送，等待对方接受', icon: 'none', duration: 2500 });
      this.loadAll();
    } catch (err) {
      wx.showToast({ title: err.message || '发起挑战失败', icon: 'none' });
    } finally {
      this.setData({ sending: false });
    }
  },
});