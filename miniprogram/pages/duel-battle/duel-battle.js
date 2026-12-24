const { duelApi } = require('../../utils/api');
const { withLetters } = require('../../utils/constants');
const session = require('../../utils/session');
const ws = require('../../utils/ws');

const DEFAULT_TIME_LIMIT = 13;

Page({
  data: {
    loading: true,
    error: '',
    duelId: 0,
    duel: null,
    myId: 0,
    isChallenger: false,
    myName: '',
    opponentName: '对方',
    currentIndex: 0,
    roundNumber: 0,
    word: '',
    phonetic: '',
    options: [],
    timeLimit: DEFAULT_TIME_LIMIT,
    timeLeft: DEFAULT_TIME_LIMIT,
    submitting: false,
    result: null,
    myScore: 0,
    opponentScore: 0,
    myAnsweredCurrent: false,
    bothAnsweredCurrent: false,
    waitingOpponent: false,
    status: null,
    completed: false,
    summary: null,
  },

  onLoad() {
    if (!session.ensureLogin()) return;
    this._timer = null;
    this._pollTimer = null;
    this._advanceTimer = null;
    this._refreshing = false;
    this._offWs = [];
    const duelId = Number(wx.getStorageSync('activeDuelId'));
    if (!duelId) {
      this.setData({ loading: false, error: '没有找到对战信息，请回对战页重新发起' });
      return;
    }
    this.setData({ duelId });
    const onWs = (data) => {
      if (data && data.duel_id === this.data.duelId) {
        this.refreshStatus();
      }
    };
    this._offWs.push(ws.on('duel_answered', onWs));
    this._offWs.push(ws.on('duel_forfeited', onWs));
    this._offWs.push(ws.on('duel_started', onWs));
    this.startDuel();
  },

  onShow() {
    if (this.data.duel && !this.data.completed) {
      this.startPolling();
      if (!this.data.result && !this.data.myAnsweredCurrent) {
        this.startTimer();
      }
    }
  },

  onHide() {
    this.clearTimer();
    this.stopPolling();
  },

  onUnload() {
    this.clearTimer();
    this.stopPolling();
    this.clearAdvance();
    if (this._initRetryTimer) {
      clearTimeout(this._initRetryTimer);
      this._initRetryTimer = null;
    }
    (this._offWs || []).forEach((off) => off());
    this._offWs = [];
  },

  clearTimer() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
  },

  clearAdvance() {
    if (this._advanceTimer) {
      clearTimeout(this._advanceTimer);
      this._advanceTimer = null;
    }
  },

  startPolling() {
    if (this._pollTimer) return;
    // 兜底轮询：WS 偶发丢包 / 对方在 Web 端作答时，2.5 秒内同步一次比分与进度
    this._pollTimer = setInterval(() => {
      if (!this.data.completed) this.refreshStatus();
    }, 2500);
  },

  stopPolling() {
    if (this._pollTimer) {
      clearInterval(this._pollTimer);
      this._pollTimer = null;
    }
  },

  async startDuel() {
    const duelId = this.data.duelId;
    try {
      const response = await duelApi.start(duelId);
      const duel = response.data;
      const me = session.getUser() || {};
      const myId = me.id;
      const isChallenger = duel.challenger.id === myId;
      const opponentName = isChallenger ? duel.challenged.nickname : duel.challenger.nickname;
      const myName = isChallenger ? duel.challenger.nickname : duel.challenged.nickname;
      this.setData({ duel, myId, isChallenger, opponentName, myName, loading: false });
      await this.refreshStatus(true);
      if (!this.data.completed) this.startPolling();
    } catch (err) {
      this.setData({ loading: false, error: err.message || '进入对战失败' });
    }
  },

  roundFlags(status, index) {
    const round = (status && status.rounds && status.rounds[index]) || {};
    const myAnswered = this.data.isChallenger ? !!round.challenger_answered : !!round.challenged_answered;
    const oppAnswered = this.data.isChallenger ? !!round.challenged_answered : !!round.challenger_answered;
    return { myAnswered, oppAnswered, bothAnswered: myAnswered && oppAnswered };
  },

  buildSummary(status, myScore, opponentScore) {
    const myId = this.data.myId;
    const isChallenger = this.data.isChallenger;
    const winner = status.winner;
    let resultText = '平局';
    if (winner === myId) resultText = '你赢了！';
    else if (winner) resultText = '惜败';
    const rounds = (status.rounds || []).map((item, index) => {
      const myAnswered = isChallenger ? item.challenger_answered : item.challenged_answered;
      const oppAnswered = isChallenger ? item.challenged_answered : item.challenger_answered;
      const myCorrect = isChallenger ? item.challenger_correct : item.challenged_correct;
      const oppCorrect = isChallenger ? item.challenged_correct : item.challenger_correct;
      return {
        key: `${index}-${item.word}`,
        round_number: item.round_number,
        word: item.word,
        myLabel: myCorrect ? '你答对' : (myAnswered ? '你答错' : '你未作答'),
        myClass: myCorrect ? 'tag-green' : 'tag-red',
        oppLabel: oppCorrect ? '对方答对' : (oppAnswered ? '对方答错' : '对方未作答'),
        oppClass: oppCorrect ? 'tag-green' : 'tag',
      };
    });
    return {
      resultText,
      isWin: winner === myId,
      myScore,
      opponentScore,
      rounds,
    };
  },

  async refreshStatus(fromInit = false) {
    if (this._refreshing) {
      // 初始化刷新可能被 WS 推送触发的普通刷新“抢跑”，这里稍后补一次初始化定位，
      // 否则页面会一直停在“准备中”不出题。
      if (fromInit) {
        clearTimeout(this._initRetryTimer);
        this._initRetryTimer = setTimeout(() => {
          if (!this.data.completed) this.refreshStatus(true);
        }, 60);
      }
      return;
    }
    const duelId = this.data.duelId;
    if (!duelId) return;
    this._refreshing = true;
    try {
      const response = await duelApi.status(duelId);
      const status = response.data;
      const isChallenger = this.data.isChallenger;
      const myScore = isChallenger ? status.challenger.score : status.challenged.score;
      const opponentScore = isChallenger ? status.challenged.score : status.challenger.score;
      if (status.status === 'completed') {
        this.clearTimer();
        this.clearAdvance();
        this.stopPolling();
        this.setData({
          status,
          myScore,
          opponentScore,
          completed: true,
          waitingOpponent: false,
          summary: this.buildSummary(status, myScore, opponentScore),
        });
        const app = getApp();
        if (app && app.refreshMe) app.refreshMe();
        return;
      }
      this.setData({ status, myScore, opponentScore });
      const rounds = (this.data.duel && this.data.duel.rounds) || [];
      if (!rounds.length) return;
      if (fromInit) {
        const roundsStatus = status.rounds || [];
        let index = roundsStatus.findIndex((item, i) => {
          const mine = isChallenger ? !!item.challenger_answered : !!item.challenged_answered;
          return !mine && i < rounds.length;
        });
        if (index < 0) index = rounds.length - 1;
        this.gotoRound(index, status);
        return;
      }
      const index = this.data.currentIndex;
      const flags = this.roundFlags(status, index);
      this.setData({
        myAnsweredCurrent: flags.myAnswered,
        bothAnsweredCurrent: flags.bothAnswered,
        waitingOpponent: flags.myAnswered && !flags.bothAnswered,
      });
      if (flags.bothAnswered) {
        this.clearTimer();
        if (index < rounds.length - 1) this.scheduleAdvance(index + 1);
      }
    } catch (err) {
      if (fromInit) this.setData({ error: err.message || '获取对战状态失败' });
    } finally {
      this._refreshing = false;
    }
  },

  gotoRound(index, statusArg) {
    const status = statusArg || this.data.status;
    const duel = this.data.duel;
    if (!duel || !status) return;
    const round = duel.rounds[index];
    if (!round) return;
    this.clearTimer();
    this.clearAdvance();
    const flags = this.roundFlags(status, index);
    const timeLimit = round.time_limit || DEFAULT_TIME_LIMIT;
    this.setData({
      currentIndex: index,
      roundNumber: round.round_number,
      word: round.word,
      phonetic: round.phonetic || '',
      options: withLetters(round.options),
      timeLimit,
      timeLeft: timeLimit,
      result: null,
      submitting: false,
      myAnsweredCurrent: flags.myAnswered,
      bothAnsweredCurrent: flags.bothAnswered,
      waitingOpponent: flags.myAnswered && !flags.bothAnswered,
    });
    if (flags.bothAnswered) {
      if (index < duel.rounds.length - 1) this.scheduleAdvance(index + 1);
    } else if (!flags.myAnswered) {
      this.startTimer();
    }
  },

  scheduleAdvance(nextIndex) {
    if (this._advanceTimer) return;
    this._advanceTimer = setTimeout(() => {
      this._advanceTimer = null;
      if (this.data.completed) return;
      this.gotoRound(nextIndex);
    }, 900);
  },

  startTimer() {
    this.clearTimer();
    this._timer = setInterval(() => {
      const next = this.data.timeLeft - 1;
      if (next <= 0) {
        this.setData({ timeLeft: 0 });
        this.handleAnswer(null);
      } else {
        this.setData({ timeLeft: next });
      }
    }, 1000);
  },

  selectOption(e) {
    if (this.data.result || this.data.submitting || this.data.myAnsweredCurrent || this.data.completed) return;
    const index = Number(e.currentTarget.dataset.index);
    const option = this.data.options[index];
    if (!option) return;
    this.handleAnswer(option.text);
  },

  async handleAnswer(optionText) {
    const { duel, currentIndex, timeLeft, result, submitting, myAnsweredCurrent, completed } = this.data;
    if (!duel || result || submitting || myAnsweredCurrent || completed) return;
    const round = duel.rounds[currentIndex];
    if (!round) return;
    this.clearTimer();
    this.setData({ submitting: true, error: '' });
    try {
      const response = await duelApi.answer(duel.duel_id, round.round_number, optionText, optionText ? timeLeft : 0);
      const data = response.data;
      const correctMeaning = round.meaning;
      const options = this.data.options.map((item) => {
        let state = '';
        if (item.text === correctMeaning) state = 'correct';
        else if (optionText && item.text === optionText) state = 'wrong';
        return { text: item.text, letter: item.letter, state };
      });
      const isChallenger = this.data.isChallenger;
      const myScore = isChallenger ? data.challenger_score : data.challenged_score;
      const opponentScore = isChallenger ? data.challenged_score : data.challenger_score;
      this.setData({
        options,
        result: {
          isCorrect: !!data.is_correct,
          timedOut: !optionText,
          selectedText: optionText || '',
          correctMeaning,
          score: data.score || 0,
          timeBonus: data.time_bonus || 0,
        },
        submitting: false,
        myAnsweredCurrent: true,
        myScore,
        opponentScore,
      });
      await this.refreshStatus();
    } catch (err) {
      this.setData({ submitting: false, error: err.message || '提交答案失败' });
      this.startTimer();
    }
  },

  forfeit() {
    if (!this.data.duelId) return;
    wx.showModal({
      title: '退出对战',
      content: '退出会直接判负，确定要退出吗？',
      confirmText: '退出判负',
      success: (res) => {
        if (!res.confirm) return;
        duelApi.forfeit(this.data.duelId)
          .then(() => this.refreshStatus())
          .catch((err) => {
            wx.showToast({ title: err.message || '退出失败', icon: 'none' });
            this.refreshStatus();
          });
      },
    });
  },

  handleBack() {
    if (this.data.completed) {
      wx.removeStorageSync('activeDuelId');
      wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/duel/duel' }) });
      return;
    }
    this.forfeit();
  },

  goDuelHome() {
    wx.removeStorageSync('activeDuelId');
    wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/duel/duel' }) });
  },
});