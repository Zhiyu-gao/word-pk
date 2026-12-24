/**
 * 小程序端 API 清单：与 Web 端 frontend/src/services/api.ts 一一对应，
 * 两端打的是同一个后端、同一个数据库、同一套账号。
 */
const { request, upload } = require('./request');

const authApi = {
  login: (data) => request('/api/auth/login', { method: 'POST', data, auth: false }),
  register: (data) => request('/api/auth/register', { method: 'POST', data, auth: false }),
  me: () => request('/api/auth/me'),
};

const wordApi = {
  randomBySource: (payload = {}) => request('/api/words/random/source', {
    params: {
      count: payload.count,
      level: payload.level,
      source_mode: payload.source_mode,
      book_ids: payload.book_ids,
      review: payload.review ? 'true' : undefined,
    },
  }),
};

const vocabBookApi = {
  list: () => request('/api/vocab-books/'),
  create: (data) => request('/api/vocab-books/', { method: 'POST', data }),
  get: (bookId) => request(`/api/vocab-books/${bookId}`),
  addWord: (bookId, data) => request(`/api/vocab-books/${bookId}/words`, { method: 'POST', data }),
};

const gameApi = {
  ranking: (limit = 50) => request('/api/game/ranking', { params: { limit } }),
};

const checkInApi = {
  status: () => request('/api/check-in/status'),
  sign: () => request('/api/check-in/', { method: 'POST' }),
};

const friendApi = {
  add: (friendId) => request('/api/friend/add', { method: 'POST', params: { friend_id: friendId } }),
  accept: (requestId) => request(`/api/friend/accept/${requestId}`, { method: 'POST' }),
  reject: (requestId) => request(`/api/friend/reject/${requestId}`, { method: 'POST' }),
  remove: (friendId) => request(`/api/friend/${friendId}`, { method: 'DELETE' }),
  list: () => request('/api/friend/list'),
  requests: () => request('/api/friend/requests'),
  search: (keyword) => request('/api/friend/search', { params: { keyword } }),
};

const duelApi = {
  challenge: (friendId, settings) => request(`/api/duel/challenge/${friendId}`, { method: 'POST', data: settings || {} }),
  accept: (duelId) => request(`/api/duel/accept/${duelId}`, { method: 'POST' }),
  reject: (duelId) => request(`/api/duel/reject/${duelId}`, { method: 'POST' }),
  cancel: (duelId) => request(`/api/duel/cancel/${duelId}`, { method: 'POST' }),
  forfeit: (duelId) => request(`/api/duel/forfeit/${duelId}`, { method: 'POST' }),
  start: (duelId) => request(`/api/duel/start/${duelId}`, { method: 'POST' }),
  answer: (duelId, roundNumber, answer, timeLeft = 0) => request(`/api/duel/answer/${duelId}`, {
    method: 'POST',
    data: { round_number: roundNumber, answer: answer || null, time_left: timeLeft },
  }),
  status: (duelId) => request(`/api/duel/status/${duelId}`),
  history: () => request('/api/duel/history'),
  pending: () => request('/api/duel/pending'),
};

const aiApi = {
  status: () => request('/api/ai/status'),
  startBattle: (payload) => request('/api/ai/battle/start', { method: 'POST', data: payload }),
  answerBattle: (battleId, roundNumber, answer, timeLeft = 0) => request(`/api/ai/battle/${battleId}/answer`, {
    method: 'POST',
    data: { round_number: roundNumber, answer: answer || null, time_left: timeLeft },
  }),
  getBattle: (battleId) => request(`/api/ai/battle/${battleId}`),
  activeBattle: () => request('/api/ai/battle/active'),
  battleHistory: () => request('/api/ai/battle/history'),
  stages: () => request('/api/ai/challenge/stages'),
  startStage: (stageId) => request(`/api/ai/challenge/stages/${stageId}/start`, { method: 'POST' }),
  answerStage: (runId, roundNumber, answer, timeLeft = 0) => request(`/api/ai/challenge/runs/${runId}/answer`, {
    method: 'POST',
    data: { round_number: roundNumber, answer: answer || null, time_left: timeLeft },
  }),
  getRun: (runId) => request(`/api/ai/challenge/runs/${runId}`),
  latestRun: () => request('/api/ai/challenge/runs/latest/current'),
};

const mistakeApi = {
  list: (status = 'all') => request('/api/mistakes/', { params: { status } }),
  add: (payload) => request('/api/mistakes/', { method: 'POST', data: payload }),
  importText: (text, source = 'import') => request('/api/mistakes/import', { method: 'POST', data: { text, source } }),
  setMaster: (mistakeId, mastered) => request(`/api/mistakes/${mistakeId}/master`, { method: 'POST', data: { mastered } }),
  remove: (mistakeId) => request(`/api/mistakes/${mistakeId}`, { method: 'DELETE' }),
  generateBank: (payload) => request('/api/mistakes/generate-bank', { method: 'POST', data: payload }),
  generatedBooks: () => request('/api/mistakes/generated-books'),
};

const ocrApi = {
  status: () => request('/api/ocr/status'),
  recognize: (filePath) => upload('/api/ocr/handwriting', filePath),
};

module.exports = {
  authApi,
  wordApi,
  vocabBookApi,
  gameApi,
  checkInApi,
  friendApi,
  duelApi,
  aiApi,
  mistakeApi,
  ocrApi,
};