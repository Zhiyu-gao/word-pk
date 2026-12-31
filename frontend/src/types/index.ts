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
  kind?: string;
  meta?: {
    mistake_count?: number;
    fresh_count?: number;
    total?: number;
    focus_level?: number;
    level_mix?: Record<string, number>;
    comment?: string;
    ai_used?: boolean;
  };
  word_count: number;
  created_at: string;
}

export interface VocabBookDetail extends VocabBook {
  words: Word[];
}

export type ChallengeSourceMode = 'official' | 'custom' | 'mixed' | 'mistakes';

export interface UserMistakeItem {
  id: number;
  word_id: number;
  word: string;
  phonetic?: string | null;
  meaning: string;
  example?: string | null;
  level: number;
  level_name: string;
  wrong_count: number;
  correct_streak: number;
  mastered: boolean;
  last_wrong_answer?: string | null;
  last_source?: string | null;
  last_source_label: string;
  created_at: string;
  last_wrong_at: string;
}

export interface MistakeStats {
  total: number;
  active: number;
  mastered: number;
  by_level: Record<string, number>;
  master_streak: number;
}

export interface MistakeListData {
  mistakes: UserMistakeItem[];
  stats: MistakeStats;
}

export interface GeneratedMistakeBank {
  book: VocabBook;
  composition: {
    mistake_count: number;
    fresh_count: number;
    total: number;
    focus_level: number;
    level_mix: Record<string, number>;
    comment: string;
    ai_used: boolean;
  };
  words: { id: number; word: string; meaning: string; phonetic?: string | null; level: number }[];
}

export interface OcrWordItem {
  word: string;
  meaning?: string | null;
  recognized_meaning?: string | null;
  phonetic?: string | null;
  level?: number | null;
  level_name: string;
  in_dictionary: boolean;
  corrected_from?: string | null;
  need_meaning: boolean;
}

export interface OcrResult {
  words: OcrWordItem[];
  count: number;
  model: string;
  elapsed_ms: number;
  prompt_tokens?: number | null;
  completion_tokens?: number | null;
  raw_text?: string;
}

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

// ---------------- AI 对战 / 单词闯关

export interface AILevelInfo {
  level: number;
  name: string;
  title: string;
  desc: string;
  think_seconds: number;
  slip_rate: number;
}

export interface AIStatus {
  online: boolean;
  enabled: boolean;
  engine: string;
  base_url: string;
  model: string;
  models: string[];
  levels: AILevelInfo[];
  time_limit: number;
}

export interface AIRound {
  round_number: number;
  word: string;
  phonetic?: string | null;
  level: number;
  options: string[];
  answered: boolean;
  meaning?: string | null;
  example?: string | null;
  user_answer?: string | null;
  user_correct: boolean;
  user_score: number;
  ai_answer?: string | null;
  ai_correct: boolean;
  ai_score: number;
  ai_latency_ms: number;
  ai_source?: string | null;
}

export interface AIAnswerSide {
  answer: string | null;
  correct: boolean;
  score: number;
  time_left: number;
  timed_out?: boolean;
  latency_ms?: number;
  source?: string;
}

export interface AIRoundAnswerResult {
  round_number: number;
  correct_meaning: string;
  example?: string | null;
  user: AIAnswerSide;
  ai: AIAnswerSide;
  is_completed: boolean;
  status: string;
  winner?: string | null;
  ai_comment?: string | null;
}

export interface AIBattleAnswerResult extends AIRoundAnswerResult {
  battle_id: number;
  user_score: number;
  ai_score: number;
}

export interface AIBattleInfo {
  battle_id: number;
  status: string;
  ai_level: number;
  ai_name: string;
  ai_title: string;
  ai: AILevelInfo;
  settings: ChallengeSettings;
  time_limit: number;
  question_count: number;
  user_score: number;
  ai_score: number;
  winner?: string | null;
  ai_comment?: string | null;
  rounds: AIRound[];
  created_at?: string;
  completed_at?: string;
}

export interface AIStageProgress {
  cleared: boolean;
  stars: number;
  best_score: number;
  best_correct: number;
  best_ai_score: number;
  attempts: number;
}

export interface AIStage {
  id: number;
  stage_number: number;
  name: string;
  description: string;
  boss_name: string;
  ai_level: number;
  ai: AILevelInfo;
  word_level: number;
  question_count: number;
  pass_correct: number;
  reward_points: number;
  time_limit: number;
  unlocked: boolean;
  progress: AIStageProgress;
}

export interface AIStageRun {
  run_id: number;
  status: string;
  stage: AIStage;
  score: number;
  correct_count: number;
  ai_score: number;
  ai_correct_count: number;
  stars: number;
  cleared: boolean;
  reward_granted: number;
  ai_comment?: string | null;
  rounds: AIRound[];
}

export interface AIStageAnswerResult extends AIRoundAnswerResult {
  run_id: number;
  score: number;
  correct_count: number;
  ai_score: number;
  ai_correct_count: number;
  cleared: boolean;
  stars: number;
  progress?: {
    cleared: boolean;
    stars: number;
    first_clear: boolean;
    reward_granted: number;
    pass_correct: number;
    question_count: number;
  } | null;
}

export interface VocabTestQuestion {
  word_id: number;
  word: string;
  options: string[];
  index: number;
  total: number;
}

export interface VocabTestLevelBreakdown {
  level: number;
  name: string;
  total: number;
  estimated_known: number;
  rate: number;
}

export interface VocabTestWrongWord {
  word: string;
  meaning: string;
  level: number;
}

export interface VocabTestResult {
  session_id: number;
  estimated_vocabulary: number;
  ci_low: number;
  ci_high: number;
  theta: number;
  theta_sd: number;
  correct_count: number;
  total_questions: number;
  accuracy: number;
  level_label: string;
  recommended_level: number;
  recommended_level_name: string;
  breakdown: VocabTestLevelBreakdown[];
  wrong_words: VocabTestWrongWord[];
  algorithm: string;
}

export interface VocabTestStartResponse {
  session_id: number;
  total: number;
  question: VocabTestQuestion;
}

export interface VocabTestAnswerResponse {
  session_id: number;
  correct: boolean;
  correct_meaning: string;
  selected: string;
  word: string;
  answered: number;
  total: number;
  is_complete: boolean;
  next_question: VocabTestQuestion | null;
  result: VocabTestResult | null;
}

export interface VocabTestBookResult {
  book: VocabBook;
  composition: {
    generated_from: string;
    session_id: number;
    estimated_vocabulary: number;
    level_label: string;
    recommended_level: number;
    theta: number;
    ci_low: number;
    ci_high: number;
    wrong_count: number;
    frontier_count: number;
    target_known_prob: number;
    algorithm: string;
  };
  words: Word[];
}
