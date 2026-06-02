import axios from 'axios';
import type {
  Word,
  User,
  GameStartResponse,
  GameAnswerResponse,
  GameRecord,
  RankingItem,
  LoginRequest,
  RegisterRequest,
  AuthResponse,
  ApiResponse,
} from '../types';

const API_BASE_URL = 'http://localhost:8001/api';

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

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
    const token = localStorage.getItem('token');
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

export const friendApi = {
  addFriend: async (friendId: number): Promise<ApiResponse<{ message: string }>> => {
    const response = await api.post(`/friend/add?friend_id=${friendId}`);
    return response.data;
  },

  acceptRequest: async (requestId: number): Promise<ApiResponse<{ message: string }>> => {
    const response = await api.post(`/friend/accept/${requestId}`);
    return response.data;
  },

  rejectRequest: async (requestId: number): Promise<ApiResponse<{ message: string }>> => {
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

  getRequests: async (): Promise<ApiResponse<{ id: number; user_id: number; nickname: string; email: string; avatar: string | null; created_at: string }[]>> => {
    const response = await api.get('/friend/requests');
    return response.data;
  },

  searchUsers: async (keyword: string): Promise<ApiResponse<{ id: number; nickname: string; email: string; status: string }[]>> => {
    const response = await api.get(`/friend/search?keyword=${keyword}`);
    return response.data;
  },
};

export const duelApi = {
  challenge: async (friendId: number): Promise<ApiResponse<{ duel_id: number; message: string }>> => {
    const response = await api.post(`/duel/challenge/${friendId}`);
    return response.data;
  },

  accept: async (duelId: number): Promise<ApiResponse<{ duel_id: number; status: string }>> => {
    const response = await api.post(`/duel/accept/${duelId}`);
    return response.data;
  },

  start: async (duelId: number): Promise<ApiResponse<{ duel_id: number; status: string; challenger: { id: number; nickname: string }; challenged: { id: number; nickname: string }; rounds: { round_number: number; word_id: number; word: string; meaning: string; phonetic: string; time_limit: number }[] }>> => {
    const response = await api.post(`/duel/start/${duelId}`);
    return response.data;
  },

  answer: async (duelId: number, roundNumber: number, answer: string): Promise<ApiResponse<{ duel_id: number; round_number: number; is_correct: boolean; challenger_score: number; challenged_score: number; status: string; is_completed: boolean }>> => {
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

  pending: async (): Promise<ApiResponse<{ duel_id: number; challenger_id: number; challenger_nickname: string; created_at: string }[]>> => {
    const response = await api.get('/duel/pending');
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
  getUsers: async (params?: { page?: number; limit?: number; role?: string }): Promise<ApiResponse<{ users: UserWithLoginInfo[]; total: number; page: number; limit: number }>> => {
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

export default api;
