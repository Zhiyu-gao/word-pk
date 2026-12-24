/**
 * WebSocket 实时连接封装（对应 Web 端 App.tsx 里的 WebSocket 逻辑）
 * 后端协议：连接 /ws?token=JWT；心跳发 {"type":"ping"} 收 {"type":"pong"}；业务事件 {type, data}
 * 注意：
 * - 小程序用 wx.connectSocket 返回的 SocketTask（与浏览器 WebSocket 不同，不用 new WebSocket）
 * - 小程序切后台/锁屏后连接会被系统断开，所以断线后自动重连，app.onShow 时也会补连接
 */
const { wsUrl } = require('./config');

let socketTask = null;
let listeners = {};
let pingTimer = null;
let reconnectTimer = null;
let shouldReconnect = false;
let connected = false;
let lastPongAt = 0;

function on(type, handler) {
  if (!listeners[type]) listeners[type] = [];
  listeners[type].push(handler);
  return () => off(type, handler);
}

function off(type, handler) {
  const list = listeners[type];
  if (!list) return;
  listeners[type] = list.filter((item) => item !== handler);
}

function emit(type, data, raw) {
  const handlers = (listeners[type] || []).concat(listeners['*'] || []);
  handlers.forEach((handler) => {
    try {
      handler(data, raw);
    } catch (error) {
      console.error('[ws] handler error', error);
    }
  });
}

function clearTimers() {
  if (pingTimer) {
    clearInterval(pingTimer);
    pingTimer = null;
  }
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function detach(task) {
  if (!task) return;
  try {
    task.close({ code: 1000, reason: 'client close' });
  } catch (e) {
    // 忽略关闭异常
  }
}

function close() {
  shouldReconnect = false;
  connected = false;
  clearTimers();
  const task = socketTask;
  socketTask = null;
  if (task) detach(task);
  emit('_close', {});
}

function scheduleReconnect(token) {
  if (!shouldReconnect || reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    if (!shouldReconnect) return;
    const current = wx.getStorageSync('token') || token;
    if (current) connect(current);
  }, 2000);
}

function connect(token) {
  if (!token) return;
  shouldReconnect = true;
  clearTimers();

  const oldTask = socketTask;
  socketTask = null;
  if (oldTask) detach(oldTask);

  const task = wx.connectSocket({
    url: wsUrl(token),
    fail() {
      if (socketTask === task) {
        socketTask = null;
      }
      scheduleReconnect(token);
    },
  });
  socketTask = task;
  if (!task) return;

  task.onOpen(() => {
    if (socketTask !== task) return;
    connected = true;
    lastPongAt = Date.now();
    emit('_open', {});
    pingTimer = setInterval(() => {
      if (socketTask !== task) return;
      // 超过 65 秒没有收到任何 pong，说明是假连接（常见于 iOS 切后台后），主动重建
      if (Date.now() - lastPongAt > 65000) {
        socketTask = null;
        connected = false;
        clearTimers();
        detach(task);
        emit('_close', {});
        scheduleReconnect(token);
        return;
      }
      try {
        task.send({ data: JSON.stringify({ type: 'ping' }) });
      } catch (e) {
        // 发送失败交给 onClose/onError 重连
      }
    }, 25000);
  });

  task.onMessage((res) => {
    if (socketTask !== task) return;
    let message = null;
    try {
      message = JSON.parse(res.data);
    } catch (e) {
      return;
    }
    if (!message || !message.type) return;
    if (message.type === 'pong') {
      lastPongAt = Date.now();
      return;
    }
    if (message.type === 'connected') {
      lastPongAt = Date.now();
      emit('connected', message.data || {});
      return;
    }
    emit(message.type, message.data || {}, message);
  });

  task.onClose(() => {
    if (socketTask !== task) return;
    socketTask = null;
    connected = false;
    clearTimers();
    emit('_close', {});
    if (shouldReconnect) scheduleReconnect(token);
  });

  task.onError(() => {
    if (socketTask !== task) return;
    socketTask = null;
    connected = false;
    clearTimers();
    emit('_close', {});
    if (shouldReconnect) scheduleReconnect(token);
  });
}

function isConnected() {
  return connected;
}

module.exports = {
  connect,
  close,
  on,
  off,
  isConnected,
};