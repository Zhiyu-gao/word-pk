const { gameApi } = require('../../utils/api');
const session = require('../../utils/session');

Page({
  data: {
    loading: true,
    error: '',
    ranking: [],
    myRank: null,
  },

  onShow() {
    if (!session.ensureLogin()) return;
    this.loadRanking();
  },

  async loadRanking() {
    this.setData({ loading: true, error: '' });
    try {
      const response = await gameApi.ranking(50);
      const me = session.getUser() || {};
      const list = (response.data || []).map((item) => {
        let medal = String(item.rank);
        if (item.rank === 1) medal = '🥇';
        else if (item.rank === 2) medal = '🥈';
        else if (item.rank === 3) medal = '🥉';
        return {
          ...item,
          medal,
          initial: item.nickname ? String(item.nickname).slice(0, 1).toUpperCase() : '?',
          winRatePercent: `${Math.round((item.win_rate || 0) * 100)}%`,
          isMe: item.user_id === me.id,
        };
      });
      const myRank = list.find((item) => item.isMe) || null;
      this.setData({ loading: false, ranking: list, myRank });
    } catch (err) {
      this.setData({ loading: false, error: err.message || '加载排行榜失败' });
    }
  },

  goIndex() {
    wx.switchTab({ url: '/pages/index/index' });
  },
});