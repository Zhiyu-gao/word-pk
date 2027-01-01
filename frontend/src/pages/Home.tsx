import React, { useState, useEffect } from 'react';
import { Zap, BookOpen, Trophy, Play, Star, Flame, Users, Swords, Bot, Gauge, MessageCircle, Search, Clock, XCircle, CheckCircle, SlidersHorizontal, Gift, NotebookPen, Target, Sprout, Layers, Rocket, Skull, ChevronRight } from 'lucide-react';
import { useGame } from '../context/GameContext';
import { friendApi, duelApi, vocabBookApi } from '../services/api';
import type { ChallengeSettings, ChallengeSourceMode, User, VocabBook } from '../types';
import { getErrorResponseData } from '../services/errors';

interface HomeProps {
  onNavigate: (page: string) => void;
}

interface Friend {
  id: number;
  nickname: string;
  email?: string | null;
  avatar: string | null;
  total_score: number;
  win_count: number;
  total_games: number;
  is_online?: boolean;
}

interface PendingRequest {
  id: number;
  user_id: number;
  nickname: string;
  email?: string | null;
  avatar: string | null;
  created_at: string;
}

interface SearchResult {
  id: number;
  nickname: string;
  email?: string | null;
  status: string;
  is_online?: boolean;
  request_id?: number | null;
}

interface PendingDuel {
  duel_id: number;
  challenger_id: number;
  challenger_nickname: string;
  created_at: string;
  settings?: ChallengeSettings;
}

interface PendingChallenge {
  duelId: number;
  friendId: number;
  friendName: string;
  secondsLeft: number;
  status: 'pending' | 'accepted' | 'expired';
}

const CHALLENGE_WAIT_SECONDS = 60;

const Home: React.FC<HomeProps> = ({ onNavigate }) => {
  const { user, score, combo, selectedLevel, setSelectedLevel, setNotification } = useGame();
  const [friends, setFriends] = useState<Friend[]>([]);
  const [pendingRequests, setPendingRequests] = useState<PendingRequest[]>([]);
  const [searchKeyword, setSearchKeyword] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [showSearch, setShowSearch] = useState(false);
  const [pendingDuels, setPendingDuels] = useState<PendingDuel[]>([]);
  const [pendingChallenge, setPendingChallenge] = useState<PendingChallenge | null>(null);
  const [vocabBooks, setVocabBooks] = useState<VocabBook[]>([]);
  const [challengeTarget, setChallengeTarget] = useState<Friend | null>(null);
  const [challengeSettings, setChallengeSettings] = useState<ChallengeSettings>({
    source_mode: 'official',
    official_levels: [1],
    book_ids: [],
  });
  const pendingChallengeDuelId = pendingChallenge?.duelId;
  const pendingChallengeStatus = pendingChallenge?.status;
  const pendingChallengeSecondsLeft = pendingChallenge?.secondsLeft;

  useEffect(() => {
    if (user) {
      fetchFriends();
      fetchPendingRequests();
      fetchPendingDuels();
      fetchVocabBooks();
    } else {
      setFriends([]);
      setPendingRequests([]);
      setPendingDuels([]);
      setPendingChallenge(null);
      setVocabBooks([]);
    }
  }, [user]);

  useEffect(() => {
    if (pendingChallengeStatus !== 'pending') return;

    const timer = window.setInterval(() => {
      setPendingChallenge(current => {
        if (!current || current.status !== 'pending') return current;
        return {
          ...current,
          secondsLeft: Math.max(0, current.secondsLeft - 1),
        };
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [pendingChallengeDuelId, pendingChallengeStatus]);

  useEffect(() => {
    const handleWsMessage = (event: Event) => {
      const message = (event as CustomEvent).detail;
      if (message.type === 'challenge_received') {
        fetchPendingDuels();
      }

      if (message.type === 'friend_request_received') {
        setPendingRequests(current => current.some(item => item.id === message.data.id)
          ? current
          : [message.data, ...current]
        );
        setSearchResults(current => current.map(item => item.id === message.data.user_id
          ? { ...item, status: 'received', request_id: message.data.id }
          : item
        ));
        setNotification(`${message.data.nickname} 向你发送了好友请求`);
      }

      if (message.type === 'friend_request_accepted') {
        const friend = message.data.friend;
        setFriends(current => current.some(item => item.id === friend.id)
          ? current
          : [friend, ...current]
        );
        setSearchResults(current => current.map(item => item.id === friend.id
          ? { ...item, status: 'friend', is_online: friend.is_online }
          : item
        ));
        setNotification(`${friend.nickname} 已通过你的好友请求`);
      }

      if (message.type === 'challenge_accepted') {
        setPendingChallenge(current => {
          if (!current || current.duelId !== message.data.duel_id) return current;
          sessionStorage.setItem('activeDuelId', String(current.duelId));
          onNavigate('duel-battle');
          return { ...current, status: 'accepted', secondsLeft: 0 };
        });
      }

      if (message.type === 'challenge_rejected' || message.type === 'challenge_cancelled') {
        fetchPendingDuels();
        setPendingChallenge(current => {
          if (!current || current.duelId !== message.data.duel_id) return current;
          return { ...current, status: 'expired', secondsLeft: 0 };
        });
      }

      if (message.type === 'online_status_changed') {
        const changedUserId = message.data.user_id;
        const isOnline = Boolean(message.data.is_online);
        setFriends(current => current.map(friend => friend.id === changedUserId
          ? { ...friend, is_online: isOnline }
          : friend
        ));
        setSearchResults(current => current.map(item => item.id === changedUserId
          ? { ...item, is_online: isOnline }
          : item
        ));
      }
    };

    window.addEventListener('wordpk-ws', handleWsMessage);
    return () => window.removeEventListener('wordpk-ws', handleWsMessage);
  }, [onNavigate, setNotification]);

  useEffect(() => {
    if (pendingChallengeStatus !== 'pending' || pendingChallengeSecondsLeft === undefined || pendingChallengeSecondsLeft > 0 || pendingChallengeDuelId === undefined) return;

    const expireChallenge = async () => {
      try {
        await duelApi.cancel(pendingChallengeDuelId);
      } catch (error) {
        console.error('Failed to cancel expired duel:', error);
      } finally {
        setPendingChallenge(current => current && current.duelId === pendingChallengeDuelId
          ? { ...current, status: 'expired' }
          : current
        );
      }
    };

    expireChallenge();
  }, [pendingChallengeDuelId, pendingChallengeSecondsLeft, pendingChallengeStatus]);

  const fetchFriends = async () => {
    const response = await friendApi.getFriends();
    if (response.success) {
      const friendList = response.data.map((u: User) => ({
        id: u.id,
        nickname: u.nickname,
        email: u.email,
        avatar: u.avatar || null,
        total_score: u.total_score,
        win_count: u.win_count,
        total_games: u.total_games,
        is_online: u.is_online,
      }));
      setFriends(friendList as unknown as Friend[]);
    }
  };

  const fetchPendingRequests = async () => {
    const response = await friendApi.getRequests();
    if (response.success) {
      setPendingRequests(response.data);
    }
  };

  const fetchPendingDuels = async () => {
    const response = await duelApi.pending();
    if (response.success) {
      setPendingDuels(response.data);
    }
  };

  const fetchVocabBooks = async () => {
    const response = await vocabBookApi.list();
    if (response.success) {
      setVocabBooks(response.data);
    }
  };

  const sourceLabel = (sourceMode?: ChallengeSourceMode) => {
    if (sourceMode === 'custom') return '我的词汇本';
    if (sourceMode === 'mixed') return '官方 + 我的词汇本';
    if (sourceMode === 'mistakes') return '我的错题本';
    return '官方词库';
  };

  const levelLabel = (level: number) => {
    const map: Record<number, string> = {
      1: 'CET-4 基础',
      2: 'CET-4 核心',
      3: 'CET-6',
      4: 'TOEFL',
      5: 'IELTS/GRE',
    };
    return map[level] || `等级 ${level}`;
  };

  const settingsSummary = (settings?: ChallengeSettings) => {
    if (!settings) return '官方词库 · CET-4 基础';
    const levels = settings.official_levels?.length ? settings.official_levels.map(levelLabel).join('、') : '';
    const books = settings.book_names?.length ? settings.book_names.join('、') : '';
    return [sourceLabel(settings.source_mode), levels, books].filter(Boolean).join(' · ');
  };

  const updateSourceMode = (sourceMode: ChallengeSourceMode) => {
    setChallengeSettings(current => ({
      ...current,
      source_mode: sourceMode,
      official_levels: sourceMode === 'custom' || sourceMode === 'mistakes'
        ? []
        : (current.official_levels.length ? current.official_levels : [1]),
      book_ids: sourceMode === 'official' || sourceMode === 'mistakes' ? [] : current.book_ids,
    }));
  };

  const setChallengeOfficialLevel = (level: number) => {
    setSelectedLevel(level);
    setChallengeSettings(current => ({
      ...current,
      official_levels: [level],
    }));
  };

  const toggleChallengeBook = (bookId: number) => {
    setChallengeSettings(current => ({
      ...current,
      book_ids: current.book_ids.includes(bookId)
        ? current.book_ids.filter(id => id !== bookId)
        : [...current.book_ids, bookId],
    }));
  };

  const selectOfficialLevel = (level: number) => {
    setSelectedLevel(level);
  };

  const openChallengeSettings = (friend: Friend) => {
    const level = selectedLevel || 1;
    setChallengeTarget(friend);
    setChallengeSettings({
      source_mode: 'official',
      official_levels: [level],
      book_ids: [],
    });
  };

  const handleSearch = async () => {
    if (searchKeyword.trim()) {
      const response = await friendApi.searchUsers(searchKeyword);
      if (response.success) {
        setSearchResults(response.data);
      }
    }
  };

  const handleAddFriend = async (userId: number) => {
    const response = await friendApi.addFriend(userId);
    if (response.success) {
      setNotification('好友请求已发送');
      setSearchResults(current => current.map(item => item.id === userId
        ? { ...item, status: 'pending' }
        : item
      ));
    }
  };

  const handleAcceptRequest = async (requestId: number) => {
    const response = await friendApi.acceptRequest(requestId);
    if (response.success) {
      const newFriend = response.data.friend;
      setNotification('已添加好友');
      setPendingRequests(current => current.filter(item => item.id !== requestId));
      setFriends(current => current.some(friend => friend.id === newFriend.id)
        ? current
        : [newFriend as Friend, ...current]
      );
      setSearchResults(current => current.map(item => item.id === newFriend.id
        ? { ...item, status: 'friend', is_online: newFriend.is_online }
        : item
      ));
    }
  };

  const handleRejectRequest = async (requestId: number) => {
    const response = await friendApi.rejectRequest(requestId);
    if (response.success) {
      setNotification('已拒绝好友请求');
      const rejected = pendingRequests.find(item => item.id === requestId);
      setPendingRequests(current => current.filter(item => item.id !== requestId));
      if (rejected) {
        setSearchResults(current => current.map(item => item.id === rejected.user_id
          ? { ...item, status: 'none' }
          : item
        ));
      }
    }
  };

  const handleChallengeFriend = async (friendId: number) => {
    const friend = friends.find(item => item.id === friendId);
    if (challengeSettings.source_mode === 'custom' && challengeSettings.book_ids.length === 0) {
      setNotification('请选择至少一个自己的词汇本');
      return;
    }
    try {
      const response = await duelApi.challenge(friendId, challengeSettings);
      if (response.success) {
        if (response.data.status === 'accepted' || response.data.status === 'in_progress') {
          setChallengeTarget(null);
          sessionStorage.setItem('activeDuelId', String(response.data.duel_id));
          setNotification(response.data.existing ? '继续未完成的对战' : '对战已准备好');
          onNavigate('duel-battle');
          return;
        }

        if (response.data.status === 'pending' && response.data.challenger_id !== user?.id) {
          setChallengeTarget(null);
          setNotification('对方已向你发起挑战，请先接受邀请');
          fetchPendingDuels();
          return;
        }

        setPendingChallenge({
          duelId: response.data.duel_id,
          friendId,
          friendName: response.data.challenged_nickname || friend?.nickname || '对方',
          secondsLeft: CHALLENGE_WAIT_SECONDS,
          status: 'pending',
        });
        setChallengeTarget(null);
      }
    } catch (error) {
      setNotification(getErrorResponseData(error).detail || '发起挑战失败');
    }
  };

  const handleCancelChallenge = async () => {
    if (!pendingChallenge) return;

    try {
      await duelApi.cancel(pendingChallenge.duelId);
      setPendingChallenge(null);
    } catch (error) {
      console.error('Failed to cancel duel:', error);
      setNotification('取消挑战失败');
    }
  };

  const handleAcceptDuel = async (duelId: number) => {
    const response = await duelApi.accept(duelId);
    if (response.success) {
      sessionStorage.setItem('activeDuelId', String(duelId));
      setNotification('已接受挑战');
      fetchPendingDuels();
      onNavigate('duel-battle');
    }
  };

  const handleRejectDuel = async (duelId: number) => {
    const response = await duelApi.reject(duelId);
    if (response.success) {
      setNotification('已拒绝挑战');
      fetchPendingDuels();
    }
  };

  const startGame = () => {
    if (selectedLevel !== null) {
      onNavigate('battle');
    }
  };

  const levels = [
    { id: 1, name: '简单', color: 'bg-green-500', desc: 'CET4基础词汇', icon: Sprout },
    { id: 2, name: '普通', color: 'bg-blue-500', desc: 'CET4核心词汇', icon: Layers },
    { id: 3, name: '困难', color: 'bg-yellow-500', desc: 'CET6词汇', icon: Flame },
    { id: 4, name: '挑战', color: 'bg-orange-500', desc: 'TOEFL词汇', icon: Rocket },
    { id: 5, name: '地狱', color: 'bg-red-500', desc: 'IELTS/GRE词汇', icon: Skull },
  ];
  const incomingDuel = pendingDuels[0];

  return (
    <div className="min-h-screen py-3 md:py-6 px-3 md:px-4">
      <div className="max-w-5xl mx-auto">
        <div className="md:hidden text-center mb-3">
          <h1 className="text-lg font-bold tracking-tight text-white mb-0.5 drop-shadow">
            今天，想怎么练？
          </h1>
          <p className="text-white/90 text-xs text-pretty">
            排位匹配真人，5 秒无人自动 AI 陪练
          </p>
        </div>
        <div className="hidden md:block text-center mb-6">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/15 border border-white/25 px-3.5 py-1 text-xs font-medium text-white/95 backdrop-blur-sm mb-3">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-300" aria-hidden="true" />
            排位匹配真人 · 5 秒无人自动 AI 陪练
          </div>
          <h1 className="text-4xl lg:text-5xl font-black tracking-tight text-white drop-shadow-lg">
            单词大作战
          </h1>
          <p className="mt-2 text-base text-white/90">背单词，也能打排位。</p>
        </div>

        {user && (
          <div className="card mb-3 md:mb-6 overflow-hidden border-0 bg-gradient-to-r from-indigo-600 via-indigo-600 to-violet-600 text-white shadow-xl shadow-indigo-950/20">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5 md:gap-4">
                <div className="w-10 h-10 md:w-12 md:h-12 bg-white/15 rounded-full ring-2 ring-white/30 flex items-center justify-center text-white text-base md:text-xl font-bold">
                  {user.nickname[0].toUpperCase()}
                </div>
                <div>
                  <h3 className="font-bold text-white text-sm md:text-base">{user.nickname}</h3>
                  <p className="text-indigo-100 text-xs md:text-sm">欢迎回来！</p>
                </div>
              </div>
              <div className="flex items-center gap-2 md:gap-3">
                <div className="rounded-xl bg-white/10 px-3 py-1.5 md:px-4 md:py-2 text-center">
                  <div className="flex items-center justify-center gap-1">
                    <Star className="text-yellow-300" size={16} aria-hidden="true" />
                    <span className="font-bold text-base md:text-xl text-white tabular-nums">{score || user.total_score}</span>
                  </div>
                  <span className="text-[10px] md:text-xs text-indigo-100">积分</span>
                </div>
                <div className="rounded-xl bg-white/10 px-3 py-1.5 md:px-4 md:py-2 text-center">
                  <div className="flex items-center justify-center gap-1">
                    <Flame className="text-orange-300" size={16} aria-hidden="true" />
                    <span className="font-bold text-base md:text-xl text-white tabular-nums">{combo || user.streak}</span>
                  </div>
                  <span className="text-[10px] md:text-xs text-indigo-100">连胜</span>
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="card mb-3 md:mb-6">
          <div className="mb-2 md:mb-4">
            <h2 className="flex items-center gap-1.5 text-base md:text-xl font-bold text-gray-800 text-balance">
              <Target className="text-primary-500 shrink-0" size={20} aria-hidden="true" />
              选择词库难度
            </h2>
            <p className="hidden sm:block text-xs text-gray-500 mt-1">用于好友挑战和单人练习；排位赛与挑战 AI 的难度在各自页面单独选择。</p>
          </div>
          <div className="grid grid-cols-5 gap-1.5 sm:gap-3 mb-3 md:mb-5">
            {levels.map((level) => (
              <button
                key={level.id}
                onClick={() => selectOfficialLevel(level.id)}
                aria-pressed={(selectedLevel ?? 1) === level.id}
                className={`relative min-h-11 p-2 sm:p-4 rounded-lg sm:rounded-xl transition duration-200 active:scale-[0.98] ${
                  (selectedLevel ?? 1) === level.id
                    ? `${level.color} text-white sm:scale-[1.03] shadow-md sm:shadow-lg`
                    : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
                }`}
              >
                {(selectedLevel ?? 1) === level.id && (
                  <CheckCircle className="hidden sm:block absolute top-2 right-2 text-white/90" size={16} aria-hidden="true" />
                )}
                <level.icon size={20} className="hidden sm:block mx-auto mb-1" aria-hidden="true" />
                <div className="font-bold text-xs sm:text-lg leading-tight">{level.name}</div>
                <div className={`text-[10px] sm:text-xs mt-0.5 sm:mt-1 leading-tight ${(selectedLevel ?? 1) === level.id ? 'text-white/85' : 'text-gray-500'}`}>
                  {level.desc}
                </div>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:gap-3">
            <button
              onClick={() => onNavigate('ranked')}
              className="col-span-2 sm:flex-1 py-3 md:py-5 rounded-xl font-bold text-base md:text-lg flex items-center justify-center gap-2 transition duration-200 bg-gradient-to-r from-indigo-500 to-blue-600 text-white hover:from-indigo-600 hover:to-blue-700 md:hover:-translate-y-0.5 shadow-lg shadow-indigo-500/20"
            >
              <Swords size={19} />
              <span>开始排位赛</span>
            </button>
            <button
              onClick={() => onNavigate('challenge-ai')}
              className="col-span-1 sm:flex-1 py-3 md:py-5 rounded-xl font-bold text-sm md:text-lg flex items-center justify-center gap-2 bg-indigo-50 text-indigo-700 border border-indigo-100 hover:bg-indigo-100 active:scale-[0.99] transition duration-200"
            >
              <Bot size={18} />
              <span>挑战 AI</span>
            </button>
            <button
              onClick={() => onNavigate('ai-challenge')}
              className="col-span-1 sm:flex-1 py-3 md:py-5 rounded-xl font-bold text-sm md:text-lg flex items-center justify-center gap-2 bg-amber-50 text-amber-700 border border-amber-100 hover:bg-amber-100 active:scale-[0.99] transition duration-200"
            >
              <Trophy size={18} />
              <span>单词闯关</span>
            </button>
          </div>
          <div className="mt-2 md:mt-3 text-center">
            <button
              onClick={startGame}
              disabled={selectedLevel === null}
              className="text-xs md:text-sm text-gray-500 hover:text-primary-600 underline underline-offset-2 disabled:opacity-50"
            >
              <Play size={12} className="inline mr-1" />
              单人快速练习（不计 AI 对手）
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 md:gap-4 mb-3 md:mb-6">
          <button
            onClick={() => onNavigate('vocab-test')}
            className="card group flex items-center gap-2.5 sm:gap-4 p-3 sm:p-6 hover:-translate-y-0.5 hover:border-primary-100 hover:shadow-xl active:scale-[0.99] transition duration-200"
          >
            <div className="w-9 h-9 sm:w-14 sm:h-14 bg-gradient-to-br from-violet-500 to-indigo-600 rounded-lg sm:rounded-xl flex items-center justify-center shrink-0">
              <Gauge className="text-white w-5 h-5 sm:w-7 sm:h-7" />
            </div>
            <div className="text-left">
              <h3 className="font-bold text-[13px] sm:text-lg text-gray-800 leading-tight">词汇量测试</h3>
              <p className="hidden sm:block text-gray-500 text-sm">预测词汇量，生成专属词库</p>
            </div>
            <ChevronRight
              size={18}
              aria-hidden="true"
              className="hidden xl:block ml-auto shrink-0 text-gray-300 transition duration-200 group-hover:translate-x-0.5 group-hover:text-primary-500"
            />
          </button>

          <button
            onClick={() => onNavigate('mistakes')}
            className="card group flex items-center gap-2.5 sm:gap-4 p-3 sm:p-6 hover:-translate-y-0.5 hover:border-primary-100 hover:shadow-xl active:scale-[0.99] transition duration-200"
          >
            <div className="w-9 h-9 sm:w-14 sm:h-14 bg-gradient-to-br from-rose-400 to-red-500 rounded-lg sm:rounded-xl flex items-center justify-center shrink-0">
              <NotebookPen className="text-white w-5 h-5 sm:w-7 sm:h-7" />
            </div>
            <div className="text-left">
              <h3 className="font-bold text-[13px] sm:text-lg text-gray-800 leading-tight">错题本</h3>
              <p className="hidden sm:block text-gray-500 text-sm">收录错题，AI 强化词库</p>
            </div>
            <ChevronRight
              size={18}
              aria-hidden="true"
              className="hidden xl:block ml-auto shrink-0 text-gray-300 transition duration-200 group-hover:translate-x-0.5 group-hover:text-primary-500"
            />
          </button>

          <button
            onClick={() => onNavigate('study')}
            className="card group flex items-center gap-2.5 sm:gap-4 p-3 sm:p-6 hover:-translate-y-0.5 hover:border-primary-100 hover:shadow-xl active:scale-[0.99] transition duration-200"
          >
            <div className="w-9 h-9 sm:w-14 sm:h-14 bg-gradient-to-br from-blue-400 to-blue-600 rounded-lg sm:rounded-xl flex items-center justify-center shrink-0">
              <BookOpen className="text-white w-5 h-5 sm:w-7 sm:h-7" />
            </div>
            <div className="text-left">
              <h3 className="font-bold text-[13px] sm:text-lg text-gray-800 leading-tight">学习模式</h3>
              <p className="hidden sm:block text-gray-500 text-sm">轻松背单词，掌握更多词汇</p>
            </div>
            <ChevronRight
              size={18}
              aria-hidden="true"
              className="hidden xl:block ml-auto shrink-0 text-gray-300 transition duration-200 group-hover:translate-x-0.5 group-hover:text-primary-500"
            />
          </button>

          <button
            onClick={() => onNavigate('rewards')}
            className="card group flex items-center gap-2.5 sm:gap-4 p-3 sm:p-6 hover:-translate-y-0.5 hover:border-primary-100 hover:shadow-xl active:scale-[0.99] transition duration-200"
          >
            <div className="w-9 h-9 sm:w-14 sm:h-14 bg-gradient-to-br from-emerald-400 to-emerald-600 rounded-lg sm:rounded-xl flex items-center justify-center shrink-0">
              <Gift className="text-white w-5 h-5 sm:w-7 sm:h-7" />
            </div>
            <div className="text-left">
              <h3 className="font-bold text-[13px] sm:text-lg text-gray-800 leading-tight">兑奖中心</h3>
              <p className="hidden sm:block text-gray-500 text-sm">用积分兑换补签卡和奖品</p>
            </div>
            <ChevronRight
              size={18}
              aria-hidden="true"
              className="hidden xl:block ml-auto shrink-0 text-gray-300 transition duration-200 group-hover:translate-x-0.5 group-hover:text-primary-500"
            />
          </button>

          <button
            onClick={() => onNavigate('message-board')}
            className="card group flex items-center gap-2.5 sm:gap-4 p-3 sm:p-6 hover:-translate-y-0.5 hover:border-primary-100 hover:shadow-xl active:scale-[0.99] transition duration-200"
          >
            <div className="w-9 h-9 sm:w-14 sm:h-14 bg-gradient-to-br from-sky-400 to-sky-600 rounded-lg sm:rounded-xl flex items-center justify-center shrink-0">
              <MessageCircle className="text-white w-5 h-5 sm:w-7 sm:h-7" />
            </div>
            <div className="text-left">
              <h3 className="font-bold text-[13px] sm:text-lg text-gray-800 leading-tight">留言贴</h3>
              <p className="hidden sm:block text-gray-500 text-sm">看看大家在聊什么</p>
            </div>
            <ChevronRight
              size={18}
              aria-hidden="true"
              className="hidden xl:block ml-auto shrink-0 text-gray-300 transition duration-200 group-hover:translate-x-0.5 group-hover:text-primary-500"
            />
          </button>

          <button
            onClick={() => onNavigate('ranking')}
            className="card group flex items-center gap-2.5 sm:gap-4 p-3 sm:p-6 hover:-translate-y-0.5 hover:border-primary-100 hover:shadow-xl active:scale-[0.99] transition duration-200"
          >
            <div className="w-9 h-9 sm:w-14 sm:h-14 bg-gradient-to-br from-yellow-400 to-yellow-600 rounded-lg sm:rounded-xl flex items-center justify-center shrink-0">
              <Trophy className="text-white w-5 h-5 sm:w-7 sm:h-7" />
            </div>
            <div className="text-left">
              <h3 className="font-bold text-[13px] sm:text-lg text-gray-800 leading-tight">排行榜</h3>
              <p className="hidden sm:block text-gray-500 text-sm">查看高手排名，挑战极限</p>
            </div>
            <ChevronRight
              size={18}
              aria-hidden="true"
              className="hidden xl:block ml-auto shrink-0 text-gray-300 transition duration-200 group-hover:translate-x-0.5 group-hover:text-primary-500"
            />
          </button>
        </div>

        {user && (
          <div className="card mb-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Users className="text-primary-500" size={20} />
                <h2 className="text-base md:text-xl font-bold text-gray-800">好友</h2>
                <span className="bg-primary-100 text-primary-600 text-xs px-2 py-1 rounded-full">
                  {friends.length}
                </span>
              </div>
              <button
                onClick={() => setShowSearch(!showSearch)}
                aria-expanded={showSearch}
                className="flex items-center gap-1 text-gray-500 hover:text-primary-500 transition-colors"
              >
                <Search size={20} />
                <span>添加好友</span>
              </button>
            </div>

            {pendingChallenge && (
              <div className={`mb-4 p-4 rounded-lg border ${
                pendingChallenge.status === 'accepted'
                  ? 'bg-green-50 border-green-200'
                  : pendingChallenge.status === 'expired'
                    ? 'bg-gray-50 border-gray-200'
                    : 'bg-orange-50 border-orange-200'
              }`}>
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {pendingChallenge.status === 'accepted' ? (
                      <CheckCircle className="text-green-600 flex-shrink-0" size={24} />
                    ) : pendingChallenge.status === 'expired' ? (
                      <XCircle className="text-gray-500 flex-shrink-0" size={24} />
                    ) : (
                      <Clock className="text-orange-500 flex-shrink-0" size={24} />
                    )}
                    <div>
                      <div className="font-semibold text-gray-800">
                        {pendingChallenge.status === 'accepted'
                          ? `${pendingChallenge.friendName} 已接受挑战`
                          : pendingChallenge.status === 'expired'
                            ? `等待 ${pendingChallenge.friendName} 接受已超时`
                            : `等待 ${pendingChallenge.friendName} 接受挑战`}
                      </div>
                      <div className="text-sm text-gray-500">
                        {pendingChallenge.status === 'pending'
                          ? `剩余 ${pendingChallenge.secondsLeft}s`
                          : pendingChallenge.status === 'accepted'
                            ? '对战已确认，可以进入下一步'
                            : '可以重新发起挑战'}
                      </div>
                    </div>
                  </div>
                  {pendingChallenge.status === 'pending' ? (
                    <button
                      onClick={handleCancelChallenge}
                      className="px-3 py-2 bg-white text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-100 transition-colors text-sm"
                    >
                      取消等待
                    </button>
                  ) : (
                    <button
                      onClick={() => setPendingChallenge(null)}
                      className="px-3 py-2 bg-white text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-100 transition-colors text-sm"
                    >
                      知道了
                    </button>
                  )}
                </div>
                {pendingChallenge.status === 'pending' && (
                  <div className="mt-3 h-2 bg-white rounded-full overflow-hidden">
                    <div
                      className="h-full bg-orange-500 transition-all duration-500"
                      style={{ width: `${(pendingChallenge.secondsLeft / CHALLENGE_WAIT_SECONDS) * 100}%` }}
                    />
                  </div>
                )}
              </div>
            )}

            {pendingDuels.length > 0 && (
              <div className="mb-4">
                <h3 className="font-semibold text-gray-700 mb-3">收到的对战邀请 ({pendingDuels.length})</h3>
                <div className="space-y-2">
                  {pendingDuels.map((duel) => (
                    <div
                      key={duel.duel_id}
                      className="flex items-center justify-between p-3 bg-orange-50 rounded-lg"
                    >
                      <div>
                        <div className="font-medium text-gray-800">{duel.challenger_nickname}</div>
                        <div className="text-sm text-gray-500">{settingsSummary(duel.settings)}</div>
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleAcceptDuel(duel.duel_id)}
                          className="px-3 py-1 bg-orange-500 text-white rounded-lg hover:bg-orange-600 transition-colors text-sm"
                        >
                          接受
                        </button>
                        <button
                          onClick={() => handleRejectDuel(duel.duel_id)}
                          className="px-3 py-1 bg-gray-200 text-gray-600 rounded-lg hover:bg-gray-300 transition-colors text-sm"
                        >
                          拒绝
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {showSearch && (
              <div className="mb-4">
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="搜索用户名或邮箱..."
                    value={searchKeyword}
                    onChange={(e) => setSearchKeyword(e.target.value)}
                    onKeyPress={(e) => e.key === 'Enter' && handleSearch()}
                    className="flex-1 px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:border-primary-500"
                  />
                  <button onClick={handleSearch} className="btn-primary">搜索</button>
                </div>
                {searchResults.length > 0 && (
                  <div className="mt-3 space-y-2">
                    {searchResults.map((userItem) => (
                      <div
                        key={userItem.id}
                        className="flex items-center justify-between p-3 bg-gray-50 rounded-lg"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <div className="font-medium text-gray-800">{userItem.nickname}</div>
                            {userItem.status === 'friend' && (
                              <span className={`inline-flex items-center gap-1 text-xs ${
                                userItem.is_online ? 'text-green-600' : 'text-gray-500'
                              }`}>
                                <span className={`w-2 h-2 rounded-full ${userItem.is_online ? 'bg-green-500' : 'bg-gray-300'}`} />
                                {userItem.is_online ? '在线' : '离线'}
                              </span>
                            )}
                          </div>
                          <div className="text-sm text-gray-500">{userItem.email || '未填写邮箱'}</div>
                        </div>
                        {userItem.status === 'none' && (
                          <button
                            onClick={() => handleAddFriend(userItem.id)}
                            className="px-4 py-2 bg-primary-500 text-white rounded-lg hover:bg-primary-600 transition-colors text-sm"
                          >
                            添加好友
                          </button>
                        )}
                        {userItem.status === 'friend' && (
                          <span className="text-green-600 text-sm">已是好友</span>
                        )}
                        {userItem.status === 'pending' && (
                          <span className="text-yellow-600 text-sm">请求已发送</span>
                        )}
                        {userItem.status === 'received' && (
                          <button
                            onClick={() => userItem.request_id && handleAcceptRequest(userItem.request_id)}
                            className="px-4 py-2 bg-green-500 text-white rounded-lg hover:bg-green-600 transition-colors text-sm"
                          >
                            接受请求
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {pendingRequests.length > 0 && (
              <div className="mb-4">
                <h3 className="font-semibold text-gray-700 mb-3">📥 好友请求 ({pendingRequests.length})</h3>
                <div className="space-y-2">
                  {pendingRequests.map((req) => (
                    <div
                      key={req.id}
                      className="flex items-center justify-between p-3 bg-blue-50 rounded-lg"
                    >
                      <div>
                        <div className="font-medium text-gray-800">{req.nickname}</div>
                        <div className="text-sm text-gray-500">{req.email || '未填写邮箱'}</div>
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleAcceptRequest(req.id)}
                          className="px-3 py-1 bg-green-500 text-white rounded-lg hover:bg-green-600 transition-colors text-sm"
                        >
                          接受
                        </button>
                        <button
                          onClick={() => handleRejectRequest(req.id)}
                          className="px-3 py-1 bg-gray-300 text-gray-700 rounded-lg hover:bg-gray-400 transition-colors text-sm"
                        >
                          拒绝
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {friends.length > 0 ? (
              <div className="space-y-2">
                {friends.map((friend) => (
                  <div
                    key={friend.id}
                    className="flex items-center justify-between p-3 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <div className="relative">
                        <div className="w-10 h-10 bg-gradient-to-br from-primary-400 to-primary-600 rounded-full flex items-center justify-center text-white font-bold">
                          {friend.nickname[0].toUpperCase()}
                        </div>
                        <span
                          className={`absolute -right-0.5 -bottom-0.5 w-3 h-3 rounded-full border-2 border-white ${
                            friend.is_online ? 'bg-green-500' : 'bg-gray-300'
                          }`}
                          title={friend.is_online ? '在线' : '离线'}
                        />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <div className="font-medium text-gray-800">{friend.nickname}</div>
                          <span className={`text-xs ${friend.is_online ? 'text-green-600' : 'text-gray-500'}`}>
                            {friend.is_online ? '在线' : '离线'}
                          </span>
                        </div>
                        <div className="text-xs text-gray-500 tabular-nums">积分: {friend.total_score}</div>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button className="p-2 text-blue-500 hover:bg-blue-100 rounded-lg transition-colors" title="聊天" aria-label={`和${friend.nickname}聊天`}>
                        <MessageCircle size={20} />
                      </button>
                      <button
                        onClick={() => openChallengeSettings(friend)}
                        disabled={pendingChallenge?.status === 'pending'}
                        className={`px-3 py-1 rounded-lg transition-colors text-sm flex items-center gap-1 ${
                          pendingChallenge?.status === 'pending'
                            ? 'bg-gray-300 text-gray-500 cursor-not-allowed'
                            : 'bg-orange-500 text-white hover:bg-orange-600'
                        }`}
                      >
                        <Swords size={16} />
                        {pendingChallenge?.status === 'pending' && pendingChallenge.friendId === friend.id
                          ? `${pendingChallenge.secondsLeft}s`
                          : '好友对战'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8 text-gray-500">
                <Users className="mx-auto mb-2" size={48} />
                <p>还没有好友</p>
                <p className="text-sm mt-1">点击上方"添加好友"按钮开始添加</p>
              </div>
            )}
          </div>
        )}

        <section className="mt-4 md:mt-6 rounded-2xl bg-white/95 backdrop-blur-sm border border-white/60 p-3 md:p-5 shadow-[0_12px_32px_-14px_rgba(30,27,75,0.35)]">
          <h2 className="text-base md:text-xl font-bold text-gray-800 mb-2 md:mb-4">玩法说明</h2>
          <div className="grid gap-2 md:grid-cols-3 md:gap-3">
            <div className="rounded-xl bg-indigo-50/70 border border-indigo-100/70 p-3 md:p-4">
              <div className="flex items-center gap-2 font-bold text-gray-800 text-sm md:text-base">
                <Zap className="text-primary-500 shrink-0" size={18} aria-hidden="true" />
                排位赛
              </div>
              <p className="mt-1.5 text-gray-600 text-xs md:text-sm leading-relaxed">
                优先匹配真人；5 秒未匹配自动切换本地 AI 陪练。每局 10 题、每题 13 秒，答对 10 分 + 剩余秒数加成。
              </p>
            </div>
            <div className="rounded-xl bg-violet-50/70 border border-violet-100/70 p-3 md:p-4">
              <div className="flex items-center gap-2 font-bold text-gray-800 text-sm md:text-base">
                <Bot className="text-violet-500 shrink-0" size={18} aria-hidden="true" />
                挑战 AI
              </div>
              <p className="mt-1.5 text-gray-600 text-xs md:text-sm leading-relaxed">
                规则引擎即时判定，零延迟；AI 强度与词库难度统一选择，练完直接看结果。
              </p>
            </div>
            <div className="rounded-xl bg-amber-50/70 border border-amber-100/70 p-3 md:p-4">
              <div className="flex items-center gap-2 font-bold text-gray-800 text-sm md:text-base">
                <Trophy className="text-amber-500 shrink-0" size={18} aria-hidden="true" />
                单词闯关
              </div>
              <p className="mt-1.5 text-gray-600 text-xs md:text-sm leading-relaxed">
                共 10 关，答对达标即通关；击败守关 Boss 加星，全对拿满 3 星。词库覆盖 CET-4 / CET-6 / TOEFL / IELTS·GRE。
              </p>
            </div>
          </div>
        </section>
      </div>
      {challengeTarget && (
        <div className="fixed inset-0 z-[60] bg-black/50 flex items-center justify-center px-4 overscroll-contain" role="dialog" aria-modal="true">
          <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full p-4 sm:p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center gap-3 mb-5">
              <div className="w-12 h-12 bg-orange-100 rounded-full flex items-center justify-center">
                <SlidersHorizontal className="text-orange-600" size={24} />
              </div>
              <div>
                <h2 className="text-xl font-bold text-gray-800">发起挑战</h2>
                <p className="text-gray-500 text-sm">选择给 {challengeTarget.nickname} 的挑战内容</p>
              </div>
            </div>

            <div className="space-y-4 mb-5">
              <label className="block">
                <span className="text-sm font-semibold text-gray-700">词库来源</span>
                <select
                  value={challengeSettings.source_mode}
                  onChange={(event) => updateSourceMode(event.target.value as ChallengeSourceMode)}
                  className="mt-1 w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:border-primary-500"
                >
                  <option value="official">官方词库</option>
                  <option value="custom">我的词汇本</option>
                  <option value="mixed">官方 + 我的词汇本</option>
                  <option value="mistakes">我的错题本</option>
                </select>
              </label>

              {challengeSettings.source_mode === 'mistakes' && (
                <div className="p-3 bg-orange-50 rounded-lg text-sm text-orange-700">
                  将用你的错题本出题（优先「待巩固」的错词，最多 10 题，不足则按实际数量开局）；对手会和你答同一套题。
                </div>
              )}

              {challengeSettings.source_mode !== 'custom' && challengeSettings.source_mode !== 'mistakes' && (
                <div>
                  <div className="text-sm font-semibold text-gray-700 mb-2">官方难度</div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {levels.map(level => (
                      <button
                        key={level.id}
                        onClick={() => setChallengeOfficialLevel(level.id)}
                        className={`px-3 py-3 rounded-lg border text-sm text-left transition-colors ${
                          challengeSettings.official_levels.includes(level.id)
                            ? 'border-orange-500 bg-orange-50 text-orange-700'
                            : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                        }`}
                      >
                        <div className="font-semibold">{levelLabel(level.id)}</div>
                        <div className="text-xs opacity-75">{level.name}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {(challengeSettings.source_mode === 'custom' || challengeSettings.source_mode === 'mixed') && (
                <div>
                  <div className="text-sm font-semibold text-gray-700 mb-2">我的词汇本</div>
                  {vocabBooks.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {vocabBooks.map(book => (
                        <button
                          key={book.id}
                          onClick={() => toggleChallengeBook(book.id)}
                          className={`px-3 py-2 rounded-lg border text-sm transition-colors ${
                            challengeSettings.book_ids.includes(book.id)
                              ? 'border-primary-500 bg-primary-50 text-primary-700'
                              : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                          }`}
                        >
                          {(book.kind === 'ai_generated' || book.kind === 'vocab_test') ? '✨ ' : ''}{book.name} ({book.word_count})
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="text-sm text-gray-500">还没有词汇本，可以先到“词汇本”页面创建。</div>
                  )}
                </div>
              )}

              <div className="p-3 bg-gray-50 rounded-lg text-sm text-gray-600">
                当前设置：{settingsSummary({
                  ...challengeSettings,
                  book_names: vocabBooks
                    .filter(book => challengeSettings.book_ids.includes(book.id))
                    .map(book => book.name),
                })}
              </div>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => setChallengeTarget(null)}
                className="flex-1 py-3 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors font-semibold"
              >
                取消
              </button>
              <button
                onClick={() => handleChallengeFriend(challengeTarget.id)}
                disabled={challengeSettings.source_mode === 'custom' && challengeSettings.book_ids.length === 0}
                className={`flex-1 py-3 rounded-lg transition-colors font-semibold ${
                  challengeSettings.source_mode === 'custom' && challengeSettings.book_ids.length === 0
                    ? 'bg-gray-200 text-gray-500 cursor-not-allowed'
                    : 'bg-orange-500 text-white hover:bg-orange-600'
                }`}
              >
                发起挑战
              </button>
            </div>
          </div>
        </div>
      )}
      {incomingDuel && (
        <div className="fixed inset-0 z-[60] bg-black/50 flex items-center justify-center px-4 overscroll-contain" role="dialog" aria-modal="true">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full p-4 sm:p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-12 h-12 bg-orange-100 rounded-full flex items-center justify-center">
                <Swords className="text-orange-600" size={24} />
              </div>
              <div>
                <h2 className="text-xl font-bold text-gray-800">收到挑战邀请</h2>
                <p className="text-gray-500 text-sm">{incomingDuel.challenger_nickname} 正在等你接受</p>
              </div>
            </div>

            <div className="space-y-3 mb-5">
              <div className="p-3 bg-gray-50 rounded-lg">
                <div className="text-xs text-gray-500 mb-1">词库来源</div>
                <div className="font-semibold text-gray-800">{sourceLabel(incomingDuel.settings?.source_mode)}</div>
              </div>
              {incomingDuel.settings?.official_levels?.length ? (
                <div className="p-3 bg-gray-50 rounded-lg">
                  <div className="text-xs text-gray-500 mb-1">官方等级</div>
                  <div className="font-semibold text-gray-800">
                    {incomingDuel.settings.official_levels.map(levelLabel).join('、')}
                  </div>
                </div>
              ) : null}
              {incomingDuel.settings?.book_names?.length ? (
                <div className="p-3 bg-gray-50 rounded-lg">
                  <div className="text-xs text-gray-500 mb-1">词汇本</div>
                  <div className="font-semibold text-gray-800">{incomingDuel.settings.book_names.join('、')}</div>
                </div>
              ) : null}
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => handleRejectDuel(incomingDuel.duel_id)}
                className="flex-1 py-3 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors font-semibold"
              >
                拒绝
              </button>
              <button
                onClick={() => handleAcceptDuel(incomingDuel.duel_id)}
                className="flex-1 py-3 bg-orange-500 text-white rounded-lg hover:bg-orange-600 transition-colors font-semibold"
              >
                接受并开始
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Home;
