export interface Word {
  id: number;
  word: string;
  meaning: string;
  phonetic?: string;
  level: number;
  category?: string;
  example?: string;
}

export interface User {
  id: number;
  nickname: string;
  email: string;
  avatar?: string;
  role: string;
  total_score: number;
  win_count: number;
  total_games: number;
  streak: number;
  last_login_at?: string;
  last_login_ip?: string;
  created_at: string;
}

export interface GameWord {
  id: number;
  word: string;
  options: string[];
  correct_index: number;
}

export interface GameStartResponse {
  game_id: string;
  current_index: number;
  total_words: number;
  word: GameWord;
  time_limit: number;
}

export interface GameAnswerResponse {
  is_correct: boolean;
  score: number;
  combo: number;
  time_bonus: number;
  game_over: boolean;
  final_score?: number;
  correct_count?: number;
  next_word?: GameWord;
}

export interface GameRecord {
  id: number;
  score: number;
  correct_count: number;
  total_count: number;
  duration: number;
  is_win: boolean;
  created_at: string;
}

export interface RankingItem {
  rank: number;
  user_id: number;
  nickname: string;
  avatar?: string;
  total_score: number;
  win_rate: number;
  streak: number;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest {
  email: string;
  password: string;
  nickname: string;
}

export interface AuthResponse {
  success: boolean;
  data: {
    user: User;
    access_token: string;
  };
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}