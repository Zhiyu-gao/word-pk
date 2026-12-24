const { aiApi } = require('../../utils/api');
const { withLetters, SOURCE_LABELS } = require('../../utils/constants');
const session = require('../../utils/session');

const DEFAULT_TIME_LIMIT = 13;

Page({
  data: {
    loading: true,
    error: '',
    battle: null,
    settingsLabel: '',
    currentIndex: 0,
    roundNumber: 0,
    word: '',
    phonetic: '',
    options: [],
    timeLimit: DEFAULT_TIME_LIMIT,
    timeLeft: DEFAULT_TIME_LIMIT,
    answering: false,
    feedback: null,
    userScore: 0,
    aiScore: 0,
    questionCount: 0,
    isLast: false,
    finished: false,
    summary: null,
  },

  onLoad() {
    if (!session.ensureLogin()) return;
    const config = wx.getStorageSync('aiBattleConfig');
    wx.removeStorageSync('aiBattleConfig');
    this._config = config || null;
    this._roundLog = [];
    this._correctCount = 0;
    this._timer = null;
    if (config) {
      this.startBattle(config);
    } else {
      this.resumeActiveBattle();
    }
  },

  onShow() {
    if (this.data.battle && !this.data.finished && !this.data.feedback && !this.data.answering) {
      this.startTimer();
    }
  },

  onHide() {
    this.clearTimer();
  },

  onUnload() {
    this.clearTimer();
  },

  clearTimer() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
  },

  async resumeActiveBattle() {
    try {
      const response = await aiApi.activeBattle();
      if (response.success && response.data) {
        this._config = {
          ai_level: response.data.ai_level,
          source_mode: response.data.settings.source_mode,
          official_levels: response.data.settings.official_levels,
          book_ids: response.data.settings.book_ids,
        };
        this.applyBattle(response.data);
      } else {
        this.setData({ loading: false, error: '没有找到进行中的 AI 对战，请回首页选择词库和 AI 强度开始' });
      }
    } catch (err) {
      this.setData({ loading: false, error: err.message || '加载 AI 对战失败' });
    }
  },

  async startBattle(config) {
    this.clearTimer();
    this.setData({ loading: true, error: '', finished: false, summary: null, feedback: null });
    this._roundLog = [];
    this._correctCount = 0;
    try {
      const response = await aiApi.startBattle(config);
      this.applyBattle(response.data);
    } catch (err) {
      this.setData({ loading: false, error: err.message || '开局失败，请回首页重试' });
    }
  },

  applyBattle(battle) {
    const rounds = battle.rounds || [];
    const settings = battle.settings || {};
    const settingsLabel = SOURCE_LABELS[settings.source_mode] || '官方词库';
    const firstUnanswered = rounds.findIndex((item) => !item.answered);

    if (battle.status === 'completed') {
      this._roundLog = rounds.map((item) => ({
        word: item.word,
        userCorrect: item.user_correct,
        userScore: item.user_score,
        aiCorrect: item.ai_correct,
        aiScore: item.ai_score,
        aiLatencyMs: item.ai_latency_ms,
      }));
      this._correctCount = rounds.filter((item) => item.user_correct).length;
      this.setData({
        loading: false,
        battle,
        settingsLabel,
        userScore: battle.user_score || 0,
        aiScore: battle.ai_score || 0,
        questionCount: battle.question_count || rounds.length,
        finished: true,
        summary: this.buildSummary({
          winner: battle.winner,
          userScore: battle.user_score || 0,
          aiScore: battle.ai_score || 0,
          aiComment: battle.ai_comment,
        }, rounds.length),
      });
      return;
    }

    this.setData({
      loading: false,
      battle,
      settingsLabel,
      userScore: battle.user_score || 0,
      aiScore: battle.ai_score || 0,
      questionCount: battle.question_count || rounds.length,
      finished: false,
      summary: null,
    });
    // 恢复对局时，已答过的回合补进战绩列表，保证结算面板完整
    if (firstUnanswered > 0) {
      this._roundLog = rounds.slice(0, firstUnanswered).map((item) => ({
        word: item.word,
        userCorrect: item.user_correct,
        userScore: item.user_score,
        aiCorrect: item.ai_correct,
        aiScore: item.ai_score,
        aiLatencyMs: item.ai_latency_ms,
      }));
      this._correctCount = this._roundLog.filter((item) => item.userCorrect).length;
    }
    this.prepareRound(battle, firstUnanswered < 0 ? 0 : firstUnanswered);
  },

  prepareRound(battle, index) {
    const rounds = battle.rounds || [];
    const round = rounds[index];
    if (!round) {
      this.setData({ error: '题目数据缺失' });
      return;
    }
    const timeLimit = battle.time_limit || DEFAULT_TIME_LIMIT;
    this.setData({
      currentIndex: index,
      roundNumber: round.round_number,
      word: round.word,
      phonetic: round.phonetic || '',
      options: withLetters(round.options),
      timeLimit,
      timeLeft: timeLimit,
      feedback: null,
      answering: false,
      isLast: index >= rounds.length - 1,
    });
    this.startTimer();
  },

  startTimer() {
    this.clearTimer();
    this._timer = setInterval(() => {
      const next = this.data.timeLeft - 1;
      if (next <= 0) {
        this.setData({ timeLeft: 0 });
        this.submitAnswer(null);
      } else {
        this.setData({ timeLeft: next });
      }
    }, 1000);
  },

  selectOption(e) {
    if (this.data.answering || this.data.feedback) return;
    const index = Number(e.currentTarget.dataset.index);
    const option = this.data.options[index];
    if (!option) return;
    this.submitAnswer(option.text);
  },

  async submitAnswer(answerText) {
    const { battle, roundNumber, timeLeft, answering, feedback, options } = this.data;
    if (!battle || answering || feedback) return;
    this.clearTimer();
    this.setData({ answering: true });
    try {
      const response = await aiApi.answerBattle(battle.battle_id, roundNumber, answerText, answerText ? timeLeft : 0);
      const data = response.data;
      const correctMeaning = data.correct_meaning;
      const nextOptions = options.map((item) => {
        let state = '';
        if (item.text === correctMeaning) state = 'correct';
        else if (answerText && item.text === answerText) state = 'wrong';
        return { text: item.text, letter: item.letter, state };
      });
      const userCorrect = !!data.user.correct;
      if (userCorrect) this._correctCount += 1;
      this._roundLog.push({
        word: this.data.word,
        userCorrect,
        userScore: data.user.score,
        aiCorrect: !!data.ai.correct,
        aiScore: data.ai.score,
        aiLatencyMs: data.ai.latency_ms,
      });
      const feedbackNext = {
        userCorrect,
        timedOut: !!data.user.timed_out,
        userScore: data.user.score,
        correctMeaning,
        example: data.example || '',
        aiCorrect: !!data.ai.correct,
        aiAnswer: data.ai.answer || '未作答',
        aiScoreGain: data.ai.score,
        aiLatencyMs: data.ai.latency_ms || 0,
        aiSource: data.ai.source || '',
        selectedText: answerText || '',
      };

      const patch = {
        options: nextOptions,
        answering: false,
        feedback: feedbackNext,
        userScore: data.user_score,
        aiScore: data.ai_score,
      };

      if (data.is_completed) {
        patch.summary = this.buildSummary({
          winner: data.winner,
          userScore: data.user_score,
          aiScore: data.ai_score,
          aiComment: data.ai_comment,
        }, this.data.questionCount);
        const app = getApp();
        if (app && app.refreshMe) app.refreshMe();
      }
      this.setData(patch);
    } catch (err) {
      this.setData({ answering: false, error: err.message || '提交答案失败' });
      this.startTimer();
    }
  },

  buildSummary(info, totalOverride) {
    let winnerText = '平局';
    if (info.winner === 'user') winnerText = '你赢了！';
    if (info.winner === 'ai') winnerText = 'AI 获胜';
    const total = totalOverride
      || (this.data.battle && this.data.battle.rounds && this.data.battle.rounds.length)
      || this.data.questionCount
      || this._roundLog.length;
    const roundLog = this._roundLog.map((item, index) => ({ ...item, key: `${index}-${item.word}` }));
    return {
      winner: info.winner,
      winnerText,
      userScore: info.userScore,
      aiScore: info.aiScore,
      aiComment: info.aiComment || '',
      correctCount: this._correctCount,
      total,
      roundLog,
    };
  },

  onNext() {
    if (this.data.isLast) {
      this.setData({ finished: true });
      return;
    }
    const battle = this.data.battle;
    if (!battle) return;
    this.prepareRound(battle, this.data.currentIndex + 1);
  },

  restart() {
    const config = this._config;
    if (!config) {
      this.goHome();
      return;
    }
    this.startBattle(config);
  },

  handleBack() {
    if (this.data.finished) {
      this.goHome();
      return;
    }
    wx.showModal({
      title: '退出对战',
      content: '退出后本局不结算，可以回首页重新开始。确定退出吗？',
      confirmText: '退出',
      success: (res) => {
        if (res.confirm) {
          this.clearTimer();
          wx.navigateBack({ delta: 1, fail: () => this.goHome() });
        }
      },
    });
  },

  goHome() {
    wx.switchTab({ url: '/pages/index/index' });
  },
});