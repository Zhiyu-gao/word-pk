import React, { useState, useEffect, useCallback } from 'react';
import { Zap, BookOpen, Trophy, Play, Star, Flame, Users, Swords, MessageCircle, Search, Clock, XCircle, CheckCircle, SlidersHorizontal, Gift, NotebookPen } from 'lucide-react';
import { useGame } from '../context/GameContext';
import { friendApi, duelApi, vocabBookApi, aiApi, matchApi } from '../services/api';
import type { AILevelInfo, ChallengeSettings, ChallengeSourceMode, User, VocabBook } from '../types';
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
  const [matchProfile, setMatchProfile] = useState<{ rating: number; tier: { name: string }; games: number; wins: number; win_rate: number } | null>(null);
  const [matchStatus, setMatchStatus] = useState<{ status: string; elapsed_seconds?: number; window?: number; queue_size?: number; ai_fallback_ready?: boolean; suggested_ai_level?: number } | null>(null);
  const [matchBusy, setMatchBusy] = useState(false);
  const [vocabBooks, setVocabBooks] = useState<VocabBook[]>([]);
  const [challengeTarget, setChallengeTarget] = useState<Friend | null>(null);
  const [challengeSettings, setChallengeSettings] = useState<ChallengeSettings>({
    source_mode: 'official',
    official_levels: [1],
    book_ids: [],
  });
  const [aiLevels, setAiLevels] = useState<AILevelInfo[]>([
    { level: 1, name: '青铜陪练', title: '见习词灵', desc: '刚学会背单词的小词灵，会慢半拍，偶尔看走眼', think_seconds: 6.5, slip_rate: 0.35 },
    { level: 2, name: '白银学徒', title: '学徒词灵', desc: '认真预习过的学徒，速度一般，偶尔失误', think_seconds: 5, slip_rate: 0.25 },
    { level: 3, name: '黄金词灵', title: '黄金词灵', desc: '词汇扎实的对手，反应较快，失误很少', think_seconds: 3.6, slip_rate: 0.12 },
    { level: 4, name: '铂金考官', title: '铂金考官', desc: '出题老师级别的考官，又快又准', think_seconds: 2.3, slip_rate: 0.05 },
    { level: 5, name: '钻石词魔', title: '钻石词魔', desc: '几乎秒答的最终 Boss，想赢只能比他更快更准', think_seconds: 1, slip_rate: 0 },
  ]);
  const [aiLevel, setAiLevel] = useState(1);
  const [aiSourceMode, setAiSourceMode] = useState<'official' | 'mistakes' | 'custom'>('official');
  const [aiBookId, setAiBookId] = useState<number | null>(null);
  const [aiOnline, setAiOnline] = useState<boolean | null>(null);
  const [aiModelName, setAiModelName] = useState('Qwen3.5-0.8B');
  const pendingChallengeDuelId = pendingChallenge?.duelId;
  const pendingChallengeStatus = pendingChallenge?.status;
  const pendingChallengeSecondsLeft = pendingChallenge?.secondsLeft;

  useEffect(() => {
    aiApi.status()
      .then((response) => {
        if (response.success) {
          setAiOnline(response.data.online);
          setAiModelName(response.data.model.split('/').pop() || 'Qwen3.5-0.8B');
          if (response.data.levels?.length) {
            setAiLevels(response.data.levels);
          }
        }
      })
      .catch(() => setAiOnline(null));
  }, []);

  useEffect(() => {
    if (user) {
      fetchFriends();
      fetchPendingRequests();
      fetchPendingDuels();
      fetchVocabBooks();
      matchApi.profile().then((response) => {
        if (response.success) setMatchProfile(response.data);
      }).catch(() => {});
    } else {
      setMatchProfile(null);
      setMatchStatus(null);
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

      if (message.type === 'match_found' && message.data?.duel_id) {
        const matchDuelId = String(message.data.duel_id);
        if (sessionStorage.getItem('activeDuelId') !== matchDuelId) {
          sessionStorage.setItem('activeDuelId', matchDuelId);
          setMatchStatus(null);
          setNotification('匹配成功，对战即将开始');
          onNavigate('duel-battle');
        }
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

  const enterMatchedDuel = useCallback((duelId: number, opponentName?: string) => {
    if (sessionStorage.getItem('activeDuelId') === String(duelId)) return;
    sessionStorage.setItem('activeDuelId', String(duelId));
    setMatchStatus(null);
    setNotification(opponentName ? `匹配成功！对手：${opponentName}` : '匹配成功，对战即将开始');
    onNavigate('duel-battle');
  }, [onNavigate, setNotification]);

  useEffect(() => {
    if (matchStatus?.status !== 'searching') return;
    let stopped = false;
    const timer = window.setInterval(async () => {
      try {
        const response = await matchApi.status();
        if (stopped) return;
        if (response.success) {
          if (response.data.status === 'matched' && response.data.duel_id) {
            enterMatchedDuel(response.data.duel_id, response.data.opponent?.nickname);
          } else if (response.data.status === 'searching') {
            setMatchStatus(response.data);
          } else {
            setMatchStatus(null);
          }
        }
      } catch {
        // 网络抖动时继续下一轮轮询
      }
    }, 1500);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [matchStatus?.status, enterMatchedDuel]);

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

  const startAiBattle = (levelOverride?: number) => {
    if (!user) {
      setNotification('请先登录后再挑战 AI');
      onNavigate('login');
      return;
    }
    const level = levelOverride ?? aiLevel;
    const config = aiSourceMode === 'mistakes'
      ? { ai_level: level, source_mode: 'mistakes', official_levels: [], book_ids: [] }
      : aiSourceMode === 'custom'
        ? { ai_level: level, source_mode: 'custom', official_levels: [], book_ids: [aiBookId] }
        : { ai_level: level, source_mode: 'official', official_levels: [selectedLevel || 1], book_ids: [] };
    sessionStorage.setItem('aiBattleConfig', JSON.stringify(config));
    onNavigate('ai-battle');
  };

  const handleStartMatch = async () => {
    if (!user) {
      setNotification('请先登录后再匹配');
      onNavigate('login');
      return;
    }
    if (aiSourceMode === 'custom' && !aiBookId) {
      setNotification('请先选择词汇本');
      return;
    }
    setMatchBusy(true);
    try {
      const response = await matchApi.queue({
        source_mode: aiSourceMode,
        official_levels: aiSourceMode === 'official' ? [selectedLevel || 1] : [],
        book_ids: aiSourceMode === 'custom' && aiBookId ? [aiBookId] : [],
      });
      if (response.success) {
        if (response.data.status === 'matched' && response.data.duel_id) {
          enterMatchedDuel(response.data.duel_id, response.data.opponent?.nickname);
        } else {
          setMatchStatus(response.data);
        }
      }
    } catch (error) {
      setNotification(getErrorResponseData(error).detail || '进入匹配失败');
    } finally {
      setMatchBusy(false);
    }
  };

  const handleCancelMatch = async () => {
    try {
      await matchApi.cancel();
      if (user) {
        matchApi.profile().then((response) => {
          if (response.success) setMatchProfile(response.data);
        }).catch(() => {});
      }
    } catch {
      // 忽略取消失败
    }
    setMatchStatus(null);
  };

  const levels = [
    { id: 1, name: '简单', color: 'bg-green-500', desc: 'CET4基础词汇' },
    { id: 2, name: '普通', color: 'bg-blue-500', desc: 'CET4核心词汇' },
    { id: 3, name: '困难', color: 'bg-yellow-500', desc: 'CET6词汇' },
    { id: 4, name: '挑战', color: 'bg-orange-500', desc: 'TOEFL词汇' },
    { id: 5, name: '地狱', color: 'bg-red-500', desc: 'IELTS/GRE词汇' },
  ];
  const incomingDuel = pendingDuels[0];

  return (
    <div className="min-h-screen py-8 px-4">
      <div className="max-w-4xl mx-auto">
        <div className="text-center mb-8">
          <h1 className="text-4xl md:text-5xl font-bold text-white mb-4 drop-shadow-lg">
            🎮 单词大作战
          </h1>
          <p className="text-white/80 text-lg">
            测试你的词汇量，挑战更高分数！
          </p>
        </div>

        {user && (
          <div className="card mb-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-gradient-to-br from-primary-400 to-primary-600 rounded-full flex items-center justify-center text-white text-xl">
                  {user.nickname[0].toUpperCase()}
                </div>
                <div>
                  <h3 className="font-bold text-gray-800">{user.nickname}</h3>
                  <p className="text-gray-500 text-sm">欢迎回来！</p>
                </div>
              </div>
              <div className="flex items-center gap-6">
                <div className="text-center">
                  <div className="flex items-center gap-1">
                    <Star className="text-yellow-500" size={18} />
                    <span className="font-bold text-xl text-gray-800">{score || user.total_score}</span>
                  </div>
                  <span className="text-xs text-gray-500">积分</span>
                </div>
                <div className="text-center">
                  <div className="flex items-center gap-1">
                    <Flame className="text-orange-500" size={18} />
                    <span className="font-bold text-xl text-gray-800">{combo || user.streak}</span>
                  </div>
                  <span className="text-xs text-gray-500">连胜</span>
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="card mb-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="text-xl font-bold text-gray-800">🎯 选择词库难度</h2>
            <span className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full ${
              aiOnline ? 'bg-green-50 text-green-600' : aiOnline === false ? 'bg-orange-50 text-orange-600' : 'bg-gray-100 text-gray-500'
            }`}>
              <span className={`w-2 h-2 rounded-full ${aiOnline ? 'bg-green-500' : aiOnline === false ? 'bg-orange-500' : 'bg-gray-400'}`} />
              本地 AI：{aiOnline ? `${aiModelName} 在线` : aiOnline === false ? '离线（规则兜底）' : '检测中...'}
            </span>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-5">
            {levels.map((level) => (
              <button
                key={level.id}
                onClick={() => selectOfficialLevel(level.id)}
                className={`p-4 rounded-xl transition-all duration-200 ${
                  selectedLevel === level.id
                    ? `${level.color} text-white scale-105 shadow-lg`
                    : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
                }`}
              >
                <div className="font-bold text-lg">{level.name}</div>
                <div className={`text-xs mt-1 ${selectedLevel === level.id ? 'text-white/80' : 'text-gray-500'}`}>
                  {level.desc}
                </div>
              </button>
            ))}
          </div>

          <div className="border-t border-gray-100 pt-4 mb-4">
            <div className="text-sm font-semibold text-gray-700 mb-2">🎯 AI 对战词库</div>
            <div className="grid sm:grid-cols-3 gap-2">
              {([
                ['official', '官方词库', '使用上方所选难度'],
                ['mistakes', '我的错题本', '用待巩固错词和 AI 对战'],
                ['custom', '我的词汇本', '选一本自建/AI 词库'],
              ] as const).map(([mode, label, hint]) => (
                <button
                  key={mode}
                  onClick={() => setAiSourceMode(mode)}
                  className={`px-3 py-2.5 rounded-lg border text-sm text-left transition-colors ${
                    aiSourceMode === mode
                      ? 'border-primary-500 bg-primary-50 text-primary-700'
                      : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  <div className="font-semibold">{label}</div>
                  <div className="text-xs opacity-75">{hint}</div>
                </button>
              ))}
            </div>
            {aiSourceMode === 'custom' && (
              <div className="mt-2">
                {vocabBooks.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {vocabBooks.map((book) => (
                      <button
                        key={book.id}
                        onClick={() => setAiBookId(book.id)}
                        className={`px-3 py-2 rounded-lg border text-sm transition-colors ${
                          aiBookId === book.id
                            ? 'border-primary-500 bg-primary-50 text-primary-700'
                            : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                        }`}
                      >
                        {book.kind === 'ai_generated' ? '✨ ' : ''}{book.name} ({book.word_count})
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="text-sm text-gray-500">还没有词汇本，可以先到「错题本」页生成 AI 强化词库，或到「词汇本」页面创建。</div>
                )}
              </div>
            )}
            {aiSourceMode === 'mistakes' && (
              <div className="mt-2 text-xs text-gray-500">将用错题本里「待巩固」的词出题（最多 10 题，不足按实际数量开局），答错的词也会自动收录。</div>
            )}
          </div>

          <div className="border-t border-gray-100 pt-4 mb-4">
            <div className="mb-2">
              <div className="text-sm font-semibold text-gray-700">🤖 AI 对手强度</div>
              <div className="text-xs text-gray-500 mt-1">
                当前：{aiLevels.find(item => item.level === aiLevel)?.title} —— {aiLevels.find(item => item.level === aiLevel)?.desc}
              </div>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
              {aiLevels.map((item) => (
                <button
                  key={item.level}
                  onClick={() => setAiLevel(item.level)}
                  className={`px-3 py-2.5 rounded-lg border text-sm text-left transition-colors ${
                    aiLevel === item.level
                      ? 'border-primary-500 bg-primary-50 text-primary-700'
                      : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  <div className="font-semibold">Lv.{item.level} {item.name}</div>
                  <div className="text-xs opacity-75">{item.title}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <button
              onClick={() => startAiBattle()}
              disabled={(aiSourceMode === 'official' && selectedLevel === null) || (aiSourceMode === 'custom' && aiBookId === null)}
              className={`flex-1 py-4 rounded-xl font-bold text-lg flex items-center justify-center gap-2 transition-all duration-200 ${
                !((aiSourceMode === 'official' && selectedLevel === null) || (aiSourceMode === 'custom' && aiBookId === null))
                  ? 'bg-gradient-to-r from-primary-500 to-primary-600 text-white hover:from-primary-600 hover:to-primary-700 transform hover:scale-102 shadow-lg'
                  : 'bg-gray-200 text-gray-400 cursor-not-allowed'
              }`}
            >
              <Swords size={22} />
              <span>开始 AI 对战</span>
            </button>
            <button
              onClick={() => onNavigate('ai-challenge')}
              className="flex-1 py-4 rounded-xl font-bold text-lg flex items-center justify-center gap-2 bg-gradient-to-r from-orange-500 to-red-500 text-white hover:opacity-95 transition-all duration-200 shadow-lg"
            >
              <Trophy size={22} />
              <span>AI 闯关</span>
            </button>
          </div>
          <div className="mt-5 pt-4 border-t border-gray-100">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="text-sm font-semibold text-gray-700">🏆 天梯随机匹配（Elo 积分）</div>
              {matchProfile && (
                <div className="text-xs text-gray-500">
                  当前：{matchProfile.rating} 分 · {matchProfile.tier.name} · {matchProfile.games} 场 / 胜率 {Math.round((matchProfile.win_rate || 0) * 100)}%
                </div>
              )}
            </div>
            {matchStatus?.status === 'searching' ? (
              <div className="rounded-xl bg-primary-50 border border-primary-100 p-4">
                <div className="flex items-center gap-2 text-primary-700 font-semibold">
                  <span className="w-2 h-2 rounded-full bg-primary-500 animate-pulse" />
                  正在匹配实力相近的对手…
                </div>
                <div className="text-xs text-gray-600 mt-2">
                  已等待 {matchStatus.elapsed_seconds ?? 0} 秒 · 当前可接受分差 ±{matchStatus.window ?? 100} 分 · 队列中 {matchStatus.queue_size ?? 1} 人
                </div>
                {matchStatus.ai_fallback_ready && (
                  <div className="mt-2 text-xs text-orange-600">
                    等满 30 秒还没匹配到人，可以改用 AI 对战（推荐 Lv.{matchStatus.suggested_ai_level ?? aiLevel}）陪练。
                  </div>
                )}
                <div className="flex flex-wrap gap-2 mt-3">
                  <button
                    onClick={handleCancelMatch}
                    className="px-4 py-2 rounded-lg bg-white border border-gray-200 text-gray-600 text-sm hover:bg-gray-50"
                  >
                    取消匹配
                  </button>
                  {matchStatus.ai_fallback_ready && (
                    <button
                      onClick={() => {
                        const suggestedLevel = matchStatus.suggested_ai_level ?? aiLevel;
                        handleCancelMatch();
                        setAiLevel(suggestedLevel);
                        startAiBattle(suggestedLevel);
                      }}
                      className="px-4 py-2 rounded-lg bg-orange-500 text-white text-sm hover:bg-orange-600"
                    >
                      改为 AI 对战（Lv.{matchStatus.suggested_ai_level ?? aiLevel}）
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
                <button
                  onClick={handleStartMatch}
                  disabled={matchBusy || (aiSourceMode === 'official' && selectedLevel === null) || (aiSourceMode === 'custom' && aiBookId === null)}
                  className={`px-5 py-3.5 rounded-xl font-bold flex items-center justify-center gap-2 transition-all duration-200 ${
                    !matchBusy && !((aiSourceMode === 'official' && selectedLevel === null) || (aiSourceMode === 'custom' && aiBookId === null))
                      ? 'bg-gradient-to-r from-indigo-500 to-purple-600 text-white hover:opacity-95 shadow-lg'
                      : 'bg-gray-200 text-gray-400 cursor-not-allowed'
                  }`}
                >
                  <Swords size={20} />
                  <span>{matchBusy ? '正在进入队列…' : '开始天梯匹配'}</span>
                </button>
                <div className="text-xs text-gray-500 flex-1">
                  使用上方的词库来源与难度，系统按 Elo 分差从 ±100 起步随等待时间自动扩大窗口，匹配成功后直接进入对战并结算天梯分。
                </div>
              </div>
            )}
          </div>

          <div className="mt-3 text-center">
            <button
              onClick={startGame}
              disabled={selectedLevel === null}
              className="text-sm text-gray-500 hover:text-primary-600 underline underline-offset-2 disabled:opacity-50"
            >
              <Play size={14} className="inline mr-1" />
              单人快速练习（不计 AI 对手）
            </button>
          </div>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
          <button
            onClick={() => onNavigate('mistakes')}
            className="card flex items-center gap-4 p-6 hover:shadow-2xl transition-all duration-200 transform hover:scale-102"
          >
            <div className="w-14 h-14 bg-gradient-to-br from-rose-400 to-red-500 rounded-xl flex items-center justify-center">
              <NotebookPen className="text-white" size={28} />
            </div>
            <div className="text-left">
              <h3 className="font-bold text-lg text-gray-800">📕 错题本</h3>
              <p className="text-gray-500 text-sm">收录错题 · AI 强化词库 · 拿去 PK</p>
            </div>
          </button>

          <button
            onClick={() => onNavigate('study')}
            className="card flex items-center gap-4 p-6 hover:shadow-2xl transition-all duration-200 transform hover:scale-102"
          >
            <div className="w-14 h-14 bg-gradient-to-br from-blue-400 to-blue-600 rounded-xl flex items-center justify-center">
              <BookOpen className="text-white" size={28} />
            </div>
            <div className="text-left">
              <h3 className="font-bold text-lg text-gray-800">📚 学习模式</h3>
              <p className="text-gray-500 text-sm">轻松背单词，掌握更多词汇</p>
            </div>
          </button>

          <button
            onClick={() => onNavigate('rewards')}
            className="card flex items-center gap-4 p-6 hover:shadow-2xl transition-all duration-200 transform hover:scale-102"
          >
            <div className="w-14 h-14 bg-gradient-to-br from-emerald-400 to-emerald-600 rounded-xl flex items-center justify-center">
              <Gift className="text-white" size={28} />
            </div>
            <div className="text-left">
              <h3 className="font-bold text-lg text-gray-800">兑奖中心</h3>
              <p className="text-gray-500 text-sm">用积分兑换补签卡和奖品</p>
            </div>
          </button>

          <button
            onClick={() => onNavigate('message-board')}
            className="card flex items-center gap-4 p-6 hover:shadow-2xl transition-all duration-200 transform hover:scale-102"
          >
            <div className="w-14 h-14 bg-gradient-to-br from-sky-400 to-sky-600 rounded-xl flex items-center justify-center">
              <MessageCircle className="text-white" size={28} />
            </div>
            <div className="text-left">
              <h3 className="font-bold text-lg text-gray-800">留言贴</h3>
              <p className="text-gray-500 text-sm">看看大家在聊什么</p>
            </div>
          </button>

          <button
            onClick={() => onNavigate('ranking')}
            className="card flex items-center gap-4 p-6 hover:shadow-2xl transition-all duration-200 transform hover:scale-102"
          >
            <div className="w-14 h-14 bg-gradient-to-br from-yellow-400 to-yellow-600 rounded-xl flex items-center justify-center">
              <Trophy className="text-white" size={28} />
            </div>
            <div className="text-left">
              <h3 className="font-bold text-lg text-gray-800">🏆 排行榜</h3>
              <p className="text-gray-500 text-sm">查看高手排名，挑战极限</p>
            </div>
          </button>
        </div>

        {user && (
          <div className="card mb-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Users className="text-primary-500" size={24} />
                <h2 className="text-xl font-bold text-gray-800">👥 好友</h2>
                <span className="bg-primary-100 text-primary-600 text-xs px-2 py-1 rounded-full">
                  {friends.length}
                </span>
              </div>
              <button
                onClick={() => setShowSearch(!showSearch)}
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
                                userItem.is_online ? 'text-green-600' : 'text-gray-400'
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
                          <span className={`text-xs ${friend.is_online ? 'text-green-600' : 'text-gray-400'}`}>
                            {friend.is_online ? '在线' : '离线'}
                          </span>
                        </div>
                        <div className="text-xs text-gray-500">积分: {friend.total_score}</div>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button className="p-2 text-blue-500 hover:bg-blue-100 rounded-lg transition-colors" title="聊天">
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

        <div className="card mt-6">
          <h2 className="text-xl font-bold text-gray-800 mb-4">🔥 游戏规则</h2>
          <div className="space-y-3 text-gray-600">
            <div className="flex items-start gap-3">
              <Zap className="text-primary-500 mt-1 flex-shrink-0" size={20} />
              <p>AI 对战每局 10 题，每题 13 秒；答对得 10 分 + 剩余秒数加成，先比准确率再比手速</p>
            </div>
            <div className="flex items-start gap-3">
              <Star className="text-yellow-500 mt-1 flex-shrink-0" size={20} />
              <p>AI 闯关共 10 关：答对达标即通关，击败守关 Boss 加星，全对拿满 3 星</p>
            </div>
            <div className="flex items-start gap-3">
              <Flame className="text-orange-500 mt-1 flex-shrink-0" size={20} />
              <p>词库覆盖 CET-4 / CET-6 / TOEFL / IELTS·GRE 五个难度，单人练习还有连击加成</p>
            </div>
          </div>
        </div>
      </div>
      {challengeTarget && (
        <div className="fixed inset-0 z-[60] bg-black/50 flex items-center justify-center px-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full p-6">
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
                          {book.kind === 'ai_generated' ? '✨ ' : ''}{book.name} ({book.word_count})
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
                    ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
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
        <div className="fixed inset-0 z-[60] bg-black/50 flex items-center justify-center px-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full p-6">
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
