const { aiApi } = require('../../utils/api');
const { withLetters } = require('../../utils/constants');
const { starsText } = require('../../utils/format');
const session = require('../../utils/session');

const DEFAULT_TIME_LIMIT = 13;

Page({
  data: {
    loading: true,
    error: '',
    stage: null,
    runId: 0,
    questionCount: 0,
    currentIndex: 0,
    roundNumber: 0,
    word: '',
    phonetic: '',
    options: [],
    timeLeft: DEFAULT_TIME_LIMIT,
    answering: false,
    feedback: null,
    score: 0,
    correctCount: 0,
    aiScore: 0,
    isLast: false,
    finished: false,
    summary: null,
  },

  onLoad() {
    if (!session.ensureLogin()) return;
    const run = wx.getStorageSync('aiStageRun');
    wx.removeStorageSync('aiStageRun');
    this._roundLog = [];
    this._timer = null;
    if (run && run.run_id) {
      this.applyRun(run);
    } else {
      this.setData({ loading: false, error: '没有找到本次闯关数据，请返回关卡列表重新开始' });
    }
  },

  onShow() {
    if (this.data.stage && !this.data.finished && !this.data.feedback && !this.data.answering) {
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

  applyRun(run) {
    const stage = run.stage;
    const rounds = run.rounds || [];
    this._stageId = stage.id;
    if (run.status === 'completed') {
      this._roundLog = rounds.map((item) => ({
        word: item.word,
        userCorrect: item.user_correct,
        userScore: item.user_score,
        aiCorrect: item.ai_correct,
        aiScore: item.ai_score,
        aiLatencyMs: item.ai_latency_ms,
      }));
      this.setData({
        loading: false,
        stage,
        runId: run.run_id,
        questionCount: stage.question_count || rounds.length,
        score: run.score || 0,
        correctCount: run.correct_count || 0,
        aiScore: run.ai_score || 0,
        finished: true,
        summary: this.buildSummary({
          cleared: !!run.cleared,
          stars: run.stars || 0,
          score: run.score || 0,
          correctCount: run.correct_count || 0,
          aiScore: run.ai_score || 0,
          total: stage.question_count || rounds.length,
          passCorrect: stage.pass_correct,
          rewardGranted: run.reward_granted || 0,
          firstClear: (run.reward_granted || 0) > 0,
          aiComment: run.ai_comment,
        }),
      });
      return;
    }

    this._initialRounds = rounds;
    this.setData({
      loading: false,
      stage,
      runId: run.run_id,
      questionCount: rounds.length,
      score: run.score || 0,
      correctCount: run.correct_count || 0,
      aiScore: run.ai_score || 0,
      finished: false,
      summary: null,
    });
    this.prepareRound(rounds, 0, stage);
  },

  prepareRound(rounds, index, stage) {
    const round = rounds[index];
    if (!round) {
      this.setData({ error: '关卡题目数据缺失' });
      return;
    }
    const timeLimit = (stage && stage.time_limit) || DEFAULT_TIME_LIMIT;
    this.setData({
      currentIndex: index,
      roundNumber: round.round_number,
      word: round.word,
      phonetic: round.phonetic || '',
      options: withLetters(round.options),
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
    const { runId, roundNumber, timeLeft, answering, feedback, options, questionCount } = this.data;
    if (!runId || answering || feedback) return;
    this.clearTimer();
    this.setData({ answering: true });
    try {
      const response = await aiApi.answerStage(runId, roundNumber, answerText, answerText ? timeLeft : 0);
      const data = response.data;
      const correctMeaning = data.correct_meaning;
      const nextOptions = options.map((item) => {
        let state = '';
        if (item.text === correctMeaning) state = 'correct';
        else if (answerText && item.text === answerText) state = 'wrong';
        return { text: item.text, letter: item.letter, state };
      });
      const userCorrect = !!data.user.correct;
      this._roundLog.push({
        word: this.data.word,
        userCorrect,
        userScore: data.user.score,
        aiCorrect: !!data.ai.correct,
        aiScore: data.ai.score,
        aiLatencyMs: data.ai.latency_ms,
      });

      const patch = {
        options: nextOptions,
        answering: false,
        score: data.score,
        correctCount: data.correct_count,
        aiScore: data.ai_score,
        feedback: {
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
        },
      };

      if (data.is_completed) {
        const progress = data.progress || {};
        patch.summary = this.buildSummary({
          cleared: !!data.cleared,
          stars: data.stars || 0,
          score: data.score,
          correctCount: data.correct_count,
          aiScore: data.ai_score,
          total: progress.question_count || questionCount,
          passCorrect: progress.pass_correct,
          rewardGranted: progress.reward_granted || 0,
          firstClear: !!progress.first_clear,
          aiComment: data.ai_comment,
        });
        const app = getApp();
        if (app && app.refreshMe) app.refreshMe();
      }
      this.setData(patch);
    } catch (err) {
      this.setData({ answering: false, error: err.message || '提交答案失败' });
      this.startTimer();
    }
  },

  buildSummary(info) {
    const roundLog = this._roundLog.map((item, index) => ({ ...item, key: `${index}-${item.word}` }));
    return {
      cleared: !!info.cleared,
      winnerText: info.cleared ? '闯关成功！' : '闯关失败',
      stars: info.stars || 0,
      starsText: starsText(info.stars || 0),
      score: info.score || 0,
      correctCount: info.correctCount || 0,
      aiScore: info.aiScore || 0,
      total: info.total || roundLog.length,
      passCorrect: info.passCorrect || 0,
      rewardGranted: info.rewardGranted || 0,
      firstClear: !!info.firstClear,
      aiComment: info.aiComment || '',
      roundLog,
    };
  },

  onNext() {
    if (this.data.isLast) {
      this.setData({ finished: true });
      return;
    }
    const stage = this.data.stage;
    // 用当前关卡重新开始的本地题列表：从初始 run 里保留的 rounds 取
    const rounds = (this._initialRounds || []);
    const nextIndex = this.data.currentIndex + 1;
    if (!rounds[nextIndex]) {
      this.setData({ finished: true });
      return;
    }
    this.prepareRound(rounds, nextIndex, stage);
  },

  restart() {
    if (!this._stageId) return;
    this.setData({ loading: true, error: '', finished: false, summary: null, feedback: null });
    this._roundLog = [];
    aiApi.startStage(this._stageId)
      .then((response) => this.applyRun(response.data))
      .catch((err) => this.setData({ loading: false, error: err.message || '重新开始失败' }));
  },

  handleBack() {
    if (this.data.finished) {
      wx.navigateBack({ delta: 1, fail: () => this.goStages() });
      return;
    }
    wx.showModal({
      title: '退出闯关',
      content: '退出后本次闯关不结算，确定退出吗？',
      confirmText: '退出',
      success: (res) => {
        if (res.confirm) {
          this.clearTimer();
          wx.navigateBack({ delta: 1, fail: () => this.goStages() });
        }
      },
    });
  },

  goStages() {
    wx.redirectTo({ url: '/pages/ai-challenge/ai-challenge' });
  },

  goHome() {
    wx.switchTab({ url: '/pages/index/index' });
  },
});