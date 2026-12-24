/**
 * 多端统一配置：小程序直接连 FastAPI 后端（默认 8001 端口）。
 * - 开发者工具里默认 http://127.0.0.1:8001 即可（需在详情→本地设置里勾选“不校验合法域名”）
 * - 真机预览/调试：在登录页“服务器设置”里改成电脑的局域网 IP，例如 http://192.168.2.13:8001
 * - 正式上线：改成已备案的 https 域名，并在微信公众平台配置 request 与 socket 合法域名
 */
const DEFAULT_BASE_URL = 'http://127.0.0.1:8001';
const STORAGE_SERVER_URL = 'serverUrl';

function getBaseUrl() {
  let saved = '';
  try {
    saved = wx.getStorageSync(STORAGE_SERVER_URL) || '';
  } catch (e) {
    saved = '';
  }
  return String(saved || DEFAULT_BASE_URL).trim().replace(/\/+$/, '');
}

function setBaseUrl(url) {
  const cleaned = String(url || '').trim().replace(/\/+$/, '');
  if (cleaned) {
    wx.setStorageSync(STORAGE_SERVER_URL, cleaned);
  } else {
    wx.removeStorageSync(STORAGE_SERVER_URL);
  }
  return getBaseUrl();
}

function apiUrl(path) {
  return getBaseUrl() + path;
}

function wsUrl(token) {
  const base = getBaseUrl().replace(/^http/i, 'ws');
  return `${base}/ws?token=${encodeURIComponent(token)}`;
}

module.exports = {
  DEFAULT_BASE_URL,
  getBaseUrl,
  setBaseUrl,
  apiUrl,
  wsUrl,
};