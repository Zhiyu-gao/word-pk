const { authApi } = require('../../utils/api');
const session = require('../../utils/session');
const { getBaseUrl, setBaseUrl, DEFAULT_BASE_URL } = require('../../utils/config');

Page({
  data: {
    mode: 'login',
    account: '',
    password: '',
    email: '',
    nickname: '',
    serverUrl: DEFAULT_BASE_URL,
    defaultServerUrl: DEFAULT_BASE_URL,
    showServer: false,
    submitting: false,
    error: '',
  },

  onLoad() {
    this.setData({ serverUrl: getBaseUrl() });
    if (session.getToken() && session.getUser()) {
      wx.reLaunch({ url: '/pages/index/index' });
    }
  },

  onFieldInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ [field]: e.detail.value, error: '' });
  },

  switchMode(e) {
    this.setData({ mode: e.currentTarget.dataset.mode, error: '' });
  },

  toggleServer() {
    this.setData({ showServer: !this.data.showServer });
  },

  saveServer() {
    const saved = setBaseUrl(this.data.serverUrl);
    this.setData({ serverUrl: saved });
    wx.showToast({ title: '服务器地址已保存', icon: 'none' });
  },

  resetServer() {
    setBaseUrl('');
    this.setData({ serverUrl: getBaseUrl() });
  },

  async handleSubmit() {
    if (this.data.submitting) return;
    const { mode, account, password, email, nickname, serverUrl } = this.data;
    const trimmedAccount = (account || '').trim();
    if (mode === 'login' && (!trimmedAccount || !password)) {
      this.setData({ error: '请填写账号和密码' });
      return;
    }
    if (mode === 'register') {
      if (!password) {
        this.setData({ error: '请填写密码' });
        return;
      }
      if (!(nickname || '').trim()) {
        this.setData({ error: '注册需要填写昵称' });
        return;
      }
      if (password.length < 6) {
        this.setData({ error: '密码至少 6 位' });
        return;
      }
    }
    // 输入框里的服务器地址没点“保存”也顺手存下来，避免真机调试白填
    const savedUrl = setBaseUrl(serverUrl);
    this.setData({ serverUrl: savedUrl, submitting: true, error: '' });
    try {
      const payload = mode === 'login'
        ? { account: trimmedAccount, password }
        : { email: (email || '').trim() || undefined, password, nickname: (nickname || '').trim() };
      const response = mode === 'login'
        ? await authApi.login(payload)
        : await authApi.register(payload);
      const auth = response.data;
      const app = getApp();
      if (app && app.afterLogin) {
        app.afterLogin(auth);
      } else {
        session.saveSession(auth);
      }
      wx.showToast({ title: mode === 'login' ? '登录成功' : '注册成功', icon: 'success' });
      wx.reLaunch({ url: '/pages/index/index' });
    } catch (err) {
      this.setData({ error: err.message || '操作失败，请稍后再试' });
    } finally {
      this.setData({ submitting: false });
    }
  },
});