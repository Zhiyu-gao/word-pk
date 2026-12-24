/**
 * 统一网络请求层：和 Web 端 services/api.ts 的拦截器对齐
 * - 自动拼接服务器地址与 JWT（Authorization: Bearer xxx）
 * - 401 且确实是当前 token 失效时，清理登录态并回到登录页
 * - 把 FastAPI 的 detail（字符串或校验错误数组）转成可读的中文提示
 */
const { apiUrl, getBaseUrl } = require('./config');

let redirectingToLogin = false;

function buildQuery(params) {
  if (!params) return '';
  const parts = [];
  Object.keys(params).forEach((key) => {
    const value = params[key];
    if (value === undefined || value === null || value === '') return;
    const text = Array.isArray(value) ? value.join(',') : String(value);
    if (text === '') return;
    parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(text)}`);
  });
  return parts.length ? `?${parts.join('&')}` : '';
}

function extractDetail(body, statusCode) {
  const detail = body && body.detail;
  if (!detail) return `请求失败（HTTP ${statusCode}）`;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((item) => (item && item.msg ? item.msg : JSON.stringify(item)))
      .join('；');
  }
  return String(detail);
}

function handleAuthExpired(detail, sentToken) {
  const currentToken = wx.getStorageSync('token') || '';
  if ((detail === '无效的认证令牌' || detail === '用户不存在') && sentToken && sentToken === currentToken) {
    wx.removeStorageSync('token');
    wx.removeStorageSync('user');
    if (!redirectingToLogin) {
      redirectingToLogin = true;
      wx.showToast({ title: '登录已过期，请重新登录', icon: 'none' });
      setTimeout(() => {
        redirectingToLogin = false;
        wx.reLaunch({ url: '/pages/login/login' });
      }, 300);
    }
  }
}

/**
 * @param {string} path 以 /api 开头的路径
 * @param {object} options { method, data, params, auth, timeout }
 * @returns {Promise<any>} 后端返回的 JSON
 */
function request(path, options = {}) {
  const {
    method = 'GET',
    data,
    params,
    auth = true,
    timeout = 15000,
  } = options;

  return new Promise((resolve, reject) => {
    const header = { 'Content-Type': 'application/json' };
    const token = auth ? (wx.getStorageSync('token') || '') : '';
    if (token) header.Authorization = `Bearer ${token}`;

    const finalUrl = apiUrl(path + buildQuery(params));
    wx.request({
      url: finalUrl,
      method,
      data: method === 'GET' ? undefined : (data || {}),
      header,
      timeout,
      success(res) {
        const statusCode = res.statusCode;
        const body = res.data;
        if (statusCode >= 200 && statusCode < 300) {
          resolve(body);
          return;
        }
        const detail = extractDetail(body, statusCode);
        if (statusCode === 401 && auth) {
          handleAuthExpired(detail, token);
        }
        const error = new Error(detail);
        error.statusCode = statusCode;
        error.detail = detail;
        error.body = body;
        reject(error);
      },
      fail(err) {
        const errMsg = (err && err.errMsg) || '未知网络错误';
        let message = `连不上服务器（${getBaseUrl()}）`;
        if (errMsg.indexOf('domain list') >= 0 || errMsg.indexOf('not in domain') >= 0) {
          message = '域名未加入合法域名列表：开发工具请勾选“不校验合法域名”，上线需配置 HTTPS 域名';
        } else if (errMsg.indexOf('url not in domain list') >= 0) {
          message = '域名未加入合法域名列表，请在开发者工具里勾选“不校验合法域名”';
        } else if (errMsg.indexOf('timeout') >= 0) {
          message = '请求超时，请检查电脑后端是否已启动、手机和电脑是否在同一 Wi-Fi';
        }
        const error = new Error(message);
        error.raw = err;
        reject(error);
      },
    });
  });
}

/**
 * 上传文件（multipart/form-data）：用于手写本照片识别
 * @param {string} path 以 /api 开头的路径
 * @param {string} filePath wx.chooseMedia 得到的本地临时文件路径
 * @param {object} options { name, formData, timeout }
 * @returns {Promise<any>} 后端返回的 JSON
 */
function upload(path, filePath, options = {}) {
  const { name = 'file', formData = {}, timeout = 120000 } = options;
  return new Promise((resolve, reject) => {
    const header = {};
    const token = wx.getStorageSync('token') || '';
    if (token) header.Authorization = `Bearer ${token}`;
    wx.uploadFile({
      url: apiUrl(path),
      filePath,
      name,
      header,
      formData,
      timeout,
      success(res) {
        const statusCode = res.statusCode;
        let body = res.data;
        if (typeof body === 'string') {
          try { body = JSON.parse(body); } catch (e) { /* 保留原字符串 */ }
        }
        if (statusCode >= 200 && statusCode < 300) {
          resolve(body);
          return;
        }
        const detail = extractDetail(body, statusCode);
        if (statusCode === 401) handleAuthExpired(detail, token);
        const error = new Error(detail);
        error.statusCode = statusCode;
        error.detail = detail;
        error.body = body;
        reject(error);
      },
      fail(err) {
        const errMsg = (err && err.errMsg) || '未知网络错误';
        let message = `上传失败，连不上服务器（${getBaseUrl()}）`;
        if (errMsg.indexOf('timeout') >= 0) {
          message = '上传或识别超时，请检查手写识别模型（8082 端口）是否启动后重试';
        } else if (errMsg.indexOf('domain list') >= 0) {
          message = '域名未加入合法域名列表：开发工具请勾选“不校验合法域名”，上线需配置 HTTPS 域名';
        }
        const error = new Error(message);
        error.raw = err;
        reject(error);
      },
    });
  });
}

module.exports = {
  request,
  upload,
  buildQuery,
  extractDetail,
};