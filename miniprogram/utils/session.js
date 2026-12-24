/** 登录态存取：token + 用户信息放本地缓存（对应 Web 端的 sessionStorage） */
const STORAGE_TOKEN = 'token';
const STORAGE_USER = 'user';

function getToken() {
  try {
    return wx.getStorageSync(STORAGE_TOKEN) || '';
  } catch (e) {
    return '';
  }
}

function getUser() {
  try {
    return wx.getStorageSync(STORAGE_USER) || null;
  } catch (e) {
    return null;
  }
}

function saveSession(data) {
  wx.setStorageSync(STORAGE_TOKEN, data.access_token);
  wx.setStorageSync(STORAGE_USER, data.user);
}

function saveUser(user) {
  wx.setStorageSync(STORAGE_USER, user);
}

function clearSession() {
  wx.removeStorageSync(STORAGE_TOKEN);
  wx.removeStorageSync(STORAGE_USER);
}

/** 页面 onShow 时调用：没登录就跳登录页，返回是否已登录 */
function ensureLogin() {
  if (!getToken() || !getUser()) {
    wx.reLaunch({ url: '/pages/login/login' });
    return false;
  }
  return true;
}

module.exports = {
  getToken,
  getUser,
  saveSession,
  saveUser,
  clearSession,
  ensureLogin,
};