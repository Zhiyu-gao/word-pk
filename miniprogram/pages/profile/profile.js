const { checkInApi, duelApi } = require('../../utils/api');
const { getBaseUrl } = require('../../utils/config');
const { winRateText, formatDateTime } = require('../../utils/format');
const session = require('../../utils/session');

Page({
  data: {
    user: null,
    initial: '?',
    winRateText: '0%',
    checkin: null,
    checkinTip: '',
    signing: false,
    history: [],
    serverUrl: '',
    error: '',
  },

  onShow() {
    if (!session.ensureLogin()) return;
    const user = session.getUser();
    this.applyUser(user);
    this.setData({ serverUrl: getBaseUrl(), error: '' });
    const app = getApp();
    if (app && app.refreshMe) {
      app.refreshMe().then((fresh) => {
        if (fresh) this.applyUser(fresh);
      });
    }
    this.loadCheckin();
    this.loadHistory();
  },

  applyUser(user) {
    if (!user) return;
    this.setData({
      user,
      initial: user.nickname ? String(user.nickname).slice(0, 1).toUpperCase() : '?',
      winRateText: winRateText(user),
    });
  },

  async loadCheckin() {
    try {
      const response = await checkInApi.status();
      this.applyCheckin(response.data || {});
    } catch (err) {
      // 忽略
    }
  },

  applyCheckin(status) {
    const checked = !!status.checked_today;
    const tip = checked
      ? `今天已签到，已连续签到 ${status.current_streak || 0} 天`
      : `今天签到可领 +${status.today_reward || 0} 积分（连续第 ${status.next_streak || 1} 天）`;
    this.setData({ checkin: status, checkinTip: tip });
  },

  async handleCheckIn() {
    if (this.data.signing) return;
    if (this.data.checkin && this.data.checkin.checked_today) {
      wx.showToast({ title: '今天已经签到过啦', icon: 'none' });
      return;
    }
    this.setData({ signing: true });
    try {
      const response = await checkInApi.sign();
      const data = response.data || {};
      wx.showToast({ title: `签到成功 +${data.reward_score || 0} 积分`, icon: 'success' });
      if (data.user) {
        session.saveUser(data.user);
        this.applyUser(data.user);
        const app = getApp();
        if (app) app.globalData.user = data.user;
      }
      this.applyCheckin(data);
    } catch (err) {
      wx.showToast({ title: err.message || '签到失败', icon: 'none' });
      this.loadCheckin();
    } finally {
      this.setData({ signing: false });
    }
  },

  async loadHistory() {
    try {
      const response = await duelApi.history();
      const history = (response.data || []).slice(0, 8).map((item) => {
        const isDraw = item.your_score === item.opponent_score;
        return {
          ...item,
          resultText: item.is_winner ? '胜' : (isDraw ? '平' : '负'),
          resultClass: item.is_winner ? 'tag-green' : (isDraw ? 'tag' : 'tag-red'),
          scoreText: `${item.your_score} : ${item.opponent_score}`,
          dateText: formatDateTime(item.completed_at),
        };
      });
      this.setData({ history });
    } catch (err) {
      // 忽略
    }
  },

  goRanking() {
    wx.navigateTo({ url: '/pages/ranking/ranking' });
  },

  goVocabBooks() {
    wx.navigateTo({ url: '/pages/vocab-books/vocab-books' });
  },

  goStudy() {
    wx.navigateTo({ url: '/pages/study/study' });
  },

  goMistakes() {
    wx.switchTab({ url: '/pages/mistakes/mistakes' });
  },

  goDuel() {
    wx.switchTab({ url: '/pages/duel/duel' });
  },

  logout() {
    wx.showModal({
      title: '退出登录',
      content: '退出后本机将清除登录状态，下次需要重新输入账号密码。',
      confirmText: '退出',
      success: (res) => {
        if (!res.confirm) return;
        const app = getApp();
        if (app && app.afterLogout) app.afterLogout();
        else session.clearSession();
        wx.reLaunch({ url: '/pages/login/login' });
      },
    });
  },
});