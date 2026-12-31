import axios from 'axios';
import type {
  Word,
  User,
  GameStartResponse,
  GameAnswerResponse,
  DuelStartResponse,
  ChallengeSettings,
  GameRecord,
  RankingItem,
  LoginRequest,
  RegisterRequest,
  AuthResponse,
  ApiResponse,
  VocabBook,
  VocabBookDetail,
  CheckInStatus,
  CheckInResult,
  RewardPrize,
  RewardPrizeList,
  RewardPrizeMutation,
  RewardRedeemResult,
  RewardRedemption,
  BoardMessage,
  BoardMessageList,
  AIStatus,
  AIBattleInfo,
  AIBattleAnswerResult,
  AIStage,
  AIStageRun,
  AIStageAnswerResult,
  MistakeListData,
  UserMistakeItem,
  GeneratedMistakeBank,
  OcrResult,
  VocabTestStartResponse,
  VocabTestAnswerResponse,
  VocabTestResult,
  VocabTestBookResult,
} from '../types';
import { getErrorResponseData } from '../services/errors';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = sessionStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      const detail = getErrorResponseData(error).detail;
      const sentAuth = error.config?.headers?.Authorization || error.config?.headers?.authorization;
      const sentToken = typeof sentAuth === 'string' ? sentAuth.replace('Bearer ', '') : '';
      const currentToken = sessionStorage.getItem('token');
      if (detail === '无效的认证令牌' && sentToken && sentToken === currentToken) {
        sessionStorage.removeItem('token');
        sessionStorage.removeItem('user');
        window.dispatchEvent(new CustomEvent('auth-expired', { detail }));
      }
    }
    return Promise.reject(error);
  }
);

export const authApi = {
  login: async (data: LoginRequest): Promise<AuthResponse> => {
    const response = await api.post('/auth/login', data);
    return response.data;
  },

  register: async (data: RegisterRequest): Promise<AuthResponse> => {
    const response = await api.post('/auth/register', data);
    return response.data;
  },

  getMe: async (): Promise<ApiResponse<User>> => {
    const token = sessionStorage.getItem('token');
    const response = await api.get('/auth/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    return response.data;
  },
};

export const wordApi = {
  getWords: async (params?: {
    page?: number;
    limit?: number;
    level?: number;
    category?: string;
  }): Promise<ApiResponse<{ words: Word[]; total: number; page: number; limit: number }>> => {
    const response = await api.get('/words', { params });
    return response.data;
  },

  getRandomWords: async (params?: { count?: number; level?: number }): Promise<ApiResponse<Word[]>> => {
    const response = await api.get('/words/random', { params });
    return response.data;
  },

  getRandomWordsBySource: async (params?: {
    count?: number;
    level?: number;
    source_mode?: string;
    book_ids?: number[];
    review?: boolean;
  }): Promise<ApiResponse<Word[]>> => {
    const response = await api.get('/words/random/source', {
      params: {
        count: params?.count,
        level: params?.level,
        source_mode: params?.source_mode,
        book_ids: params?.book_ids?.join(','),
        review: params?.review,
      },
    });
    return response.data;
  },
};

export const vocabBookApi = {
  list: async (): Promise<ApiResponse<VocabBook[]>> => {
    const response = await api.get('/vocab-books/');
    return response.data;
  },

  create: async (data: { name: string; description?: string }): Promise<ApiResponse<VocabBook>> => {
    const response = await api.post('/vocab-books/', data);
    return response.data;
  },

  get: async (bookId: number): Promise<ApiResponse<VocabBookDetail>> => {
    const response = await api.get(`/vocab-books/${bookId}`);
    return response.data;
  },

  addWord: async (bookId: number, data: { word: string; meaning: string; phonetic?: string; example?: string }): Promise<ApiResponse<Word>> => {
    const response = await api.post(`/vocab-books/${bookId}/words`, data);
    return response.data;
  },
};

export const ocrApi = {
  status: async (): Promise<ApiResponse<{ online: boolean; model: string; base_url: string; engine: string }>> => {
    const response = await api.get('/ocr/status');
    return response.data;
  },

  recognize: async (file: File): Promise<ApiResponse<OcrResult>> => {
    // 上传用原生 fetch + FormData：axios 实例默认带 application/json，和 multipart 冲突会报 422
    const form = new FormData();
    form.append('file', file);
    const token = sessionStorage.getItem('token');
    const res = await fetch(`${API_BASE_URL}/ocr/handwriting`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: form,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const errorData = data as { detail?: string };
      const err = new Error(errorData.detail || `图片识别失败（HTTP ${res.status}）`) as Error & {
        response: { data: { detail?: string }; status: number };
      };
      err.response = { data: errorData, status: res.status };
      throw err;
    }
    return data as ApiResponse<OcrResult>;
  },
};

export const gameApi = {
  startGame: async (mode: string, level?: number): Promise<ApiResponse<GameStartResponse>> => {
    const response = await api.post('/game/start', { mode, level });
    return response.data;
  },

  submitAnswer: async (gameId: string, wordId: number, selectedIndex: number): Promise<ApiResponse<GameAnswerResponse>> => {
    const response = await api.post('/game/answer', {
      game_id: gameId,
      word_id: wordId,
      selected_index: selectedIndex,
    });
    return response.data;
  },

  getRecords: async (userId: number, limit?: number): Promise<ApiResponse<GameRecord[]>> => {
    const response = await api.get('/game/records', { params: { user_id: userId, limit } });
    return response.data;
  },

  getRanking: async (limit?: number): Promise<ApiResponse<RankingItem[]>> => {
    const response = await api.get('/game/ranking', { params: { limit } });
    return response.data;
  },
};

export const checkInApi = {
  status: async (): Promise<ApiResponse<CheckInStatus>> => {
    const response = await api.get('/check-in/status');
    return response.data;
  },

  sign: async (): Promise<ApiResponse<CheckInResult>> => {
    const response = await api.post('/check-in/');
    return response.data;
  },
};

export const rewardApi = {
  prizes: async (): Promise<ApiResponse<RewardPrizeList>> => {
    const response = await api.get('/rewards/prizes');
    return response.data;
  },

  history: async (): Promise<ApiResponse<RewardRedemption[]>> => {
    const response = await api.get('/rewards/history');
    return response.data;
  },

  redeem: async (prizeId: string): Promise<ApiResponse<RewardRedeemResult>> => {
    const response = await api.post(`/rewards/redeem/${prizeId}`);
    return response.data;
  },

  adminPrizes: async (): Promise<ApiResponse<RewardPrize[]>> => {
    const response = await api.get('/rewards/admin/prizes');
    return response.data;
  },

  createPrize: async (data: RewardPrizeMutation): Promise<ApiResponse<RewardPrize>> => {
    const response = await api.post('/rewards/admin/prizes', data);
    return response.data;
  },

  updatePrizeStatus: async (prizeId: string, isActive: boolean): Promise<ApiResponse<RewardPrize>> => {
    const response = await api.put(`/rewards/admin/prizes/${prizeId}/status`, { is_active: isActive });
    return response.data;
  },
};

export const boardApi = {
  list: async (params?: { page?: number; limit?: number }): Promise<ApiResponse<BoardMessageList>> => {
    const response = await api.get('/board/messages', { params });
    return response.data;
  },

  create: async (content: string): Promise<ApiResponse<BoardMessage>> => {
    const response = await api.post('/board/messages', { content });
    return response.data;
  },

  delete: async (messageId: number): Promise<ApiResponse<{ id: number }>> => {
    const response = await api.delete(`/board/messages/${messageId}`);
    return response.data;
  },
};

export const friendApi = {
  addFriend: async (friendId: number): Promise<ApiResponse<{ request_id: number; friend_id: number; status: string }>> => {
    const response = await api.post(`/friend/add?friend_id=${friendId}`);
    return response.data;
  },

  acceptRequest: async (requestId: number): Promise<ApiResponse<{ friend: User }>> => {
    const response = await api.post(`/friend/accept/${requestId}`);
    return response.data;
  },

  rejectRequest: async (requestId: number): Promise<ApiResponse<{ request_id: number }>> => {
    const response = await api.post(`/friend/reject/${requestId}`);
    return response.data;
  },

  removeFriend: async (friendId: number): Promise<ApiResponse<{ message: string }>> => {
    const response = await api.delete(`/friend/${friendId}`);
    return response.data;
  },

  getFriends: async (): Promise<ApiResponse<User[]>> => {
    const response = await api.get('/friend/list');
    return response.data;
  },

  getRequests: async (): Promise<ApiResponse<{ id: number; user_id: number; nickname: string; email?: string | null; avatar: string | null; created_at: string }[]>> => {
    const response = await api.get('/friend/requests');
    return response.data;
  },

  searchUsers: async (keyword: string): Promise<ApiResponse<{ id: number; nickname: string; email?: string | null; status: string; is_online?: boolean; request_id?: number | null }[]>> => {
    const response = await api.get(`/friend/search?keyword=${keyword}`);
    return response.data;
  },
};

export const duelApi = {
  challenge: async (friendId: number, settings?: ChallengeSettings): Promise<ApiResponse<{ duel_id: number; challenger_id: number; challenger_nickname: string; challenged_id: number; challenged_nickname: string; status: string; created_at: string; settings?: ChallengeSettings; existing?: boolean }>> => {
    const response = await api.post(`/duel/challenge/${friendId}`, settings || {});
    return response.data;
  },

  accept: async (duelId: number): Promise<ApiResponse<{ duel_id: number; status: string; settings?: ChallengeSettings }>> => {
    const response = await api.post(`/duel/accept/${duelId}`);
    return response.data;
  },

  reject: async (duelId: number): Promise<ApiResponse<{ duel_id: number; status: string }>> => {
    const response = await api.post(`/duel/reject/${duelId}`);
    return response.data;
  },

  cancel: async (duelId: number): Promise<ApiResponse<{ duel_id: number; status: string }>> => {
    const response = await api.post(`/duel/cancel/${duelId}`);
    return response.data;
  },

  forfeit: async (duelId: number): Promise<ApiResponse<{ duel_id: number; status: string; winner: number | null }>> => {
    const response = await api.post(`/duel/forfeit/${duelId}`);
    return response.data;
  },

  start: async (duelId: number): Promise<ApiResponse<DuelStartResponse>> => {
    const response = await api.post(`/duel/start/${duelId}`);
    return response.data;
  },

  answer: async (duelId: number, roundNumber: number, answer?: string): Promise<ApiResponse<{ duel_id: number; round_number: number; is_correct: boolean; correct_meaning: string; score: number; time_bonus: number; challenger_score: number; challenged_score: number; status: string; is_completed: boolean }>> => {
    const response = await api.post(`/duel/answer/${duelId}`, { round_number: roundNumber, answer });
    return response.data;
  },

  status: async (duelId: number): Promise<ApiResponse<{ duel_id: number; challenger: { id: number; nickname: string; score: number }; challenged: { id: number; nickname: string; score: number }; status: string; winner: number | null; rounds: { round_number: number; word: string; challenger_answered: boolean; challenged_answered: boolean; challenger_correct: boolean; challenged_correct: boolean }[] }>> => {
    const response = await api.get(`/duel/status/${duelId}`);
    return response.data;
  },

  history: async (): Promise<ApiResponse<{ duel_id: number; opponent_id: number; opponent_nickname: string; your_score: number; opponent_score: number; is_winner: boolean; completed_at: string }[]>> => {
    const response = await api.get('/duel/history');
    return response.data;
  },

  pending: async (): Promise<ApiResponse<{ duel_id: number; challenger_id: number; challenger_nickname: string; created_at: string; settings?: ChallengeSettings }[]>> => {
    const response = await api.get('/duel/pending');
    return response.data;
  },
};

export interface MatchProfile {
  user_id: number;
  rating: number;
  tier: { name: string; key: string };
  games: number;
  wins: number;
  losses: number;
  draws: number;
  win_rate: number;
  highest_rating: number;
}

export interface MatchStatus {
  status: 'idle' | 'searching' | 'matched';
  matched?: boolean;
  duel_id?: number;
  opponent?: { id: number; nickname: string; rating: number; tier: { name: string; key: string } };
  my_rating?: number;
  opponent_rating?: number;
  rating_diff?: number;
  source_mode?: string;
  rounds?: number;
  elapsed_seconds?: number;
  window?: number;
  queue_size?: number;
  tier?: { name: string; key: string };
  ai_fallback_ready?: boolean;
  suggested_ai_level?: number;
}

export const matchApi = {
  profile: async (): Promise<ApiResponse<MatchProfile>> => {
    const response = await api.get('/match/profile');
    return response.data;
  },

  queue: async (payload: { source_mode: string; official_levels: number[]; book_ids: number[] }): Promise<ApiResponse<MatchStatus>> => {
    const response = await api.post('/match/queue', payload);
    return response.data;
  },

  status: async (): Promise<ApiResponse<MatchStatus>> => {
    const response = await api.get('/match/status');
    return response.data;
  },

  cancel: async (): Promise<ApiResponse<{ status: string }>> => {
    const response = await api.post('/match/cancel');
    return response.data;
  },

  leaderboard: async (limit = 20): Promise<ApiResponse<{ rank: number; user_id: number; nickname: string; rating: number; tier: { name: string; key: string }; games: number; wins: number; win_rate: number }[]>> => {
    const response = await api.get(`/match/leaderboard?limit=${limit}`);
    return response.data;
  },
};

export const aiApi = {
  status: async (): Promise<ApiResponse<AIStatus>> => {
    const response = await api.get('/ai/status');
    return response.data;
  },

  startBattle: async (payload: {
    ai_level: number;
    source_mode: string;
    official_levels: number[];
    book_ids: number[];
  }): Promise<ApiResponse<AIBattleInfo>> => {
    const response = await api.post('/ai/battle/start', payload);
    return response.data;
  },

  answerBattle: async (
    battleId: number,
    roundNumber: number,
    answer?: string,
    timeLeft = 0
  ): Promise<ApiResponse<AIBattleAnswerResult>> => {
    const response = await api.post(`/ai/battle/${battleId}/answer`, {
      round_number: roundNumber,
      answer,
      time_left: timeLeft,
    });
    return response.data;
  },

  getBattle: async (battleId: number): Promise<ApiResponse<AIBattleInfo>> => {
    const response = await api.get(`/ai/battle/${battleId}`);
    return response.data;
  },

  activeBattle: async (): Promise<ApiResponse<AIBattleInfo | null>> => {
    const response = await api.get('/ai/battle/active');
    return response.data;
  },

  battleHistory: async (): Promise<ApiResponse<{
    battle_id: number;
    ai_level: number;
    ai_name: string;
    ai_title: string;
    user_score: number;
    ai_score: number;
    winner: string;
    completed_at: string;
  }[]>> => {
    const response = await api.get('/ai/battle/history');
    return response.data;
  },

  stages: async (): Promise<ApiResponse<{ ai: AIStatus; stages: AIStage[] }>> => {
    const response = await api.get('/ai/challenge/stages');
    return response.data;
  },

  startStage: async (stageId: number): Promise<ApiResponse<AIStageRun>> => {
    const response = await api.post(`/ai/challenge/stages/${stageId}/start`);
    return response.data;
  },

  answerStage: async (
    runId: number,
    roundNumber: number,
    answer?: string,
    timeLeft = 0
  ): Promise<ApiResponse<AIStageAnswerResult>> => {
    const response = await api.post(`/ai/challenge/runs/${runId}/answer`, {
      round_number: roundNumber,
      answer,
      time_left: timeLeft,
    });
    return response.data;
  },

  getRun: async (runId: number): Promise<ApiResponse<AIStageRun>> => {
    const response = await api.get(`/ai/challenge/runs/${runId}`);
    return response.data;
  },
};

export const mistakeApi = {
  list: async (status: 'all' | 'active' | 'mastered' = 'all'): Promise<ApiResponse<MistakeListData>> => {
    const response = await api.get('/mistakes/', { params: { status } });
    return response.data;
  },

  add: async (payload: {
    word: string;
    meaning?: string;
    phonetic?: string;
    example?: string;
    level?: number;
  }): Promise<ApiResponse<{ mistake: UserMistakeItem; stats: MistakeListData['stats'] }>> => {
    const response = await api.post('/mistakes/', payload);
    return response.data;
  },

  importText: async (text: string, source: 'import' | 'ocr' = 'import'): Promise<ApiResponse<{
    added: number;
    failed: string[];
    total_lines: number;
    stats: MistakeListData['stats'];
  }>> => {
    const response = await api.post('/mistakes/import', { text, source });
    return response.data;
  },

  setMaster: async (mistakeId: number, mastered: boolean): Promise<ApiResponse<{ mistake: UserMistakeItem; stats: MistakeListData['stats'] }>> => {
    const response = await api.post(`/mistakes/${mistakeId}/master`, { mastered });
    return response.data;
  },

  remove: async (mistakeId: number): Promise<ApiResponse<{ stats: MistakeListData['stats'] }>> => {
    const response = await api.delete(`/mistakes/${mistakeId}`);
    return response.data;
  },

  generateBank: async (payload: {
    size: number;
    fresh_ratio: number;
    title?: string;
  }): Promise<ApiResponse<GeneratedMistakeBank>> => {
    const response = await api.post('/mistakes/generate-bank', payload);
    return response.data;
  },

  generatedBooks: async (): Promise<ApiResponse<VocabBook[]>> => {
    const response = await api.get('/mistakes/generated-books');
    return response.data;
  },
};

export interface UserWithLoginInfo extends User {
  last_login_at?: string;
  last_login_ip?: string;
  created_at: string;
}

export interface LoginLogEntry {
  id: number;
  user_id: number;
  user_nickname?: string;
  login_time: string;
  ip_address?: string;
  user_agent?: string;
}

export interface UserDetailResponse {
  user: User;
  login_count: number;
  recent_logins: LoginLogEntry[];
}

export const adminApi = {
  getUsers: async (params?: { page?: number; limit?: number; role?: string }): Promise<ApiResponse<{ users: UserWithLoginInfo[]; total: number; all_total: number; online_total: number; admin_total: number; user_total: number; page: number; limit: number }>> => {
    const response = await api.get('/admin/users', { params });
    return response.data;
  },

  getUserDetail: async (userId: number): Promise<ApiResponse<UserDetailResponse>> => {
    const response = await api.get(`/admin/users/${userId}`);
    return response.data;
  },

  getLoginLogs: async (params?: { page?: number; limit?: number; user_id?: number }): Promise<ApiResponse<{ logs: LoginLogEntry[]; total: number; page: number; limit: number }>> => {
    const response = await api.get('/admin/login-logs', { params });
    return response.data;
  },

  updateUserRole: async (userId: number, role: string): Promise<ApiResponse<User>> => {
    const response = await api.put(`/admin/users/${userId}/role`, null, { params: { role } });
    return response.data;
  },
};

export const vocabTestApi = {
  start: async (length: number): Promise<ApiResponse<VocabTestStartResponse>> => {
    const response = await api.post('/vocab-test/start', { length });
    return response.data;
  },

  answer: async (sessionId: number, wordId: number, selected: string): Promise<ApiResponse<VocabTestAnswerResponse>> => {
    const response = await api.post(`/vocab-test/${sessionId}/answer`, { word_id: wordId, selected });
    return response.data;
  },

  result: async (sessionId: number): Promise<ApiResponse<VocabTestResult>> => {
    const response = await api.get(`/vocab-test/${sessionId}/result`);
    return response.data;
  },

  generateBook: async (sessionId: number, size: number): Promise<ApiResponse<VocabTestBookResult>> => {
    const response = await api.post(`/vocab-test/${sessionId}/book`, { size });
    return response.data;
  },
};

export default api;
