export interface Word {
  id: number;
  word: string;
  meaning: string;
  phonetic?: string;
  level: number;
  category?: string;
  example?: string;
}

export interface VocabBook {
  id: number;
  name: string;
  description?: string | null;
  word_count: number;
  created_at: string;
}

export interface VocabBookDetail extends VocabBook {
  words: Word[];
}

export type ChallengeSourceMode = 'official' | 'custom' | 'mixed';

export interface ChallengeSettings {
  source_mode: ChallengeSourceMode;
  official_levels: number[];
  book_ids: number[];
  book_names?: string[];
}

export interface User {
  id: number;
  nickname: string;
  email?: string | null;
  avatar?: string;
  role: string;
  total_score: number;
  win_count: number;
  total_games: number;
  streak: number;
  is_online?: boolean;
  last_login_at?: string;
  last_login_ip?: string;
  created_at: string;
}

export interface CheckInStatus {
  checked_today: boolean;
  current_streak: number;
  next_streak: number;
  today_reward: number;
  total_checkins: number;
  last_checkin_date?: string | null;
}

export interface CheckInResult extends CheckInStatus {
  reward_score: number;
  user: User;
}

export interface RewardPrize {
  id: string;
  name: string;
  cost_points: string;
  cost_label: string;
  description: string;
  delivery_note?: string;
  is_active?: boolean;
  display_order?: number;
  created_at?: string;
  updated_at?: string;
  can_redeem?: boolean;
}

export interface RewardPrizeMutation {
  name: string;
  cost_points: string;
  cost_label?: string;
  description: string;
  delivery_note?: string;
  is_active: boolean;
  display_order: number;
}

export interface RewardRedemption {
  id: number;
  prize_id: string;
  prize_name: string;
  cost_points: string;
  status: string;
  note?: string | null;
  created_at: string;
}

export interface RewardPrizeList {
  total_score: number;
  prizes: RewardPrize[];
}

export interface RewardRedeemResult {
  redemption: RewardRedemption;
  user: User;
}

export interface BoardMessage {
  id: number;
  user_id: number;
  nickname: string;
  avatar?: string | null;
  role: string;
  content: string;
  created_at: string;
}

export interface BoardMessageList {
  messages: BoardMessage[];
  total: number;
  page: number;
  limit: number;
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

export interface DuelRound {
  round_number: number;
  word_id: number;
  word: string;
  meaning: string;
  options: string[];
  phonetic?: string;
  time_limit: number;
}

export interface DuelStartResponse {
  duel_id: number;
  status: string;
  challenger: { id: number; nickname: string };
  challenged: { id: number; nickname: string };
  settings?: ChallengeSettings;
  rounds: DuelRound[];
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
  account: string;
  password: string;
}

export interface RegisterRequest {
  email?: string;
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
