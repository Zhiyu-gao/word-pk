const ws = require('./utils/ws');
const session = require('./utils/session');
const { authApi } = require('./utils/api');

App({
  globalData: {
    user: null,
    wsConnected: false,
  },

  onLaunch() {
    this.globalData.user = session.getUser();
    this.registerGlobalWsListeners();
  },

  onShow() {
    // 小程序切后台再回来时，WS 可能已被系统断开，这里补一次连接
    const token = session.getToken();
    if (token && !ws.isConnected()) {
      ws.connect(token);
    }
  },

  registerGlobalWsListeners() {
    ws.on('_open', () => {
      this.globalData.wsConnected = true;
    });
    ws.on('_close', () => {
      this.globalData.wsConnected = false;
    });
    ws.on('challenge_received', (data) => {
      wx.showToast({ title: `${data.challenger_nickname || '好友'} 向你发起挑战`, icon: 'none', duration: 2500 });
    });
    ws.on('challenge_accepted', () => {
      wx.showToast({ title: '对方已接受挑战，去对战页开始吧', icon: 'none', duration: 2500 });
    });
    ws.on('challenge_rejected', () => {
      wx.showToast({ title: '对方拒绝了挑战', icon: 'none' });
    });
    ws.on('challenge_cancelled', () => {
      wx.showToast({ title: '挑战已取消或已过期', icon: 'none' });
    });
    ws.on('duel_forfeited', (data) => {
      const me = session.getUser();
      if (me && data && data.forfeiter_id !== me.id) {
        wx.showToast({ title: '对方已退出，本场你获胜', icon: 'none', duration: 2500 });
      }
    });
    ws.on('friend_request_received', () => {
      wx.showToast({ title: '收到新的好友申请', icon: 'none' });
    });
  },

  /** 登录/注册成功后调用：保存会话 + 建立实时连接 */
  afterLogin(authData) {
    session.saveSession(authData);
    this.globalData.user = authData.user;
    ws.connect(authData.access_token);
  },

  afterLogout() {
    ws.close();
    session.clearSession();
    this.globalData.user = null;
    this.globalData.wsConnected = false;
  },

  /** 拉取最新用户信息（积分/连胜可能被答题、签到修改） */
  refreshMe() {
    return authApi.me()
      .then((res) => {
        if (res && res.success && res.data) {
          session.saveUser(res.data);
          this.globalData.user = res.data;
          return res.data;
        }
        return this.globalData.user;
      })
      .catch(() => this.globalData.user);
  },
});