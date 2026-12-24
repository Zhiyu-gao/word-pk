const { aiApi } = require('../../utils/api');
const { LEVEL_NAMES } = require('../../utils/constants');
const { starsText } = require('../../utils/format');
const session = require('../../utils/session');

Page({
  data: {
    loading: true,
    error: '',
    aiText: '',
    stages: [],
    startingId: 0,
  },

  onShow() {
    if (!session.ensureLogin()) return;
    this.loadStages();
  },

  async loadStages() {
    this.setData({ loading: true, error: '' });
    try {
      const response = await aiApi.stages();
      const data = response.data || {};
      const ai = data.ai || {};
      const modelName = String(ai.model || 'Qwen3.5-0.8B').split('/').pop();
      const stages = (data.stages || []).map((stage) => {
        const progress = stage.progress || {};
        return {
          ...stage,
          aiName: (stage.ai && stage.ai.name) || '',
          levelName: LEVEL_NAMES[stage.word_level] || `Lv.${stage.word_level}`,
          starsText: starsText(progress.stars || 0),
          cleared: !!progress.cleared,
          bestScore: progress.best_score || 0,
          attempts: progress.attempts || 0,
          actionText: progress.cleared ? '再次挑战' : '开始闯关',
          statusText: progress.cleared
            ? `已通关 · 最佳 ${progress.best_score || 0} 分`
            : (stage.unlocked ? '尚未通关' : '未解锁'),
        };
      });
      this.setData({
        loading: false,
        stages,
        aiText: ai.online ? `本地模型在线：${modelName}` : '模型离线，AI 由规则引擎兜底',
      });
    } catch (err) {
      this.setData({ loading: false, error: err.message || '加载关卡失败' });
    }
  },

  async startStage(e) {
    const stageId = Number(e.currentTarget.dataset.id);
    const unlocked = e.currentTarget.dataset.unlocked;
    if (!unlocked) {
      wx.showToast({ title: '先通关上一关才能解锁', icon: 'none' });
      return;
    }
    if (this.data.startingId) return;
    this.setData({ startingId: stageId, error: '' });
    try {
      const response = await aiApi.startStage(stageId);
      wx.setStorageSync('aiStageRun', response.data);
      wx.navigateTo({ url: '/pages/ai-run/ai-run' });
    } catch (err) {
      this.setData({ error: err.message || '开始闯关失败' });
      wx.showToast({ title: err.message || '开始闯关失败', icon: 'none' });
    } finally {
      this.setData({ startingId: 0 });
    }
  },

  goHome() {
    wx.switchTab({ url: '/pages/index/index' });
  },
});