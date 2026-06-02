import React, { useState, useEffect } from 'react';
import { Zap, BookOpen, Trophy, Play, Star, Flame, Users, Swords, MessageCircle, Search } from 'lucide-react';
import { useGame } from '../context/GameContext';
import { friendApi, duelApi } from '../services/api';
import type { User } from '../types';

interface HomeProps {
  onNavigate: (page: string) => void;
}

interface Friend {
  id: number;
  nickname: string;
  email: string;
  avatar: string | null;
  total_score: number;
  win_count: number;
  total_games: number;
}

interface PendingRequest {
  id: number;
  user_id: number;
  nickname: string;
  email: string;
  avatar: string | null;
  created_at: string;
}

const Home: React.FC<HomeProps> = ({ onNavigate }) => {
  const { user, score, combo, setNotification } = useGame();
  const [selectedLevel, setSelectedLevel] = useState<number | null>(null);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [pendingRequests, setPendingRequests] = useState<PendingRequest[]>([]);
  const [searchKeyword, setSearchKeyword] = useState('');
  const [searchResults, setSearchResults] = useState<{ id: number; nickname: string; email: string; status: string }[]>([]);
  const [showSearch, setShowSearch] = useState(false);

  useEffect(() => {
    if (user) {
      fetchFriends();
      fetchPendingRequests();
    }
  }, [user]);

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
      setSearchResults(searchResults.filter(u => u.id !== userId));
    }
  };

  const handleAcceptRequest = async (requestId: number) => {
    const response = await friendApi.acceptRequest(requestId);
    if (response.success) {
      setNotification('已添加好友');
      fetchFriends();
      fetchPendingRequests();
    }
  };

  const handleRejectRequest = async (requestId: number) => {
    const response = await friendApi.rejectRequest(requestId);
    if (response.success) {
      fetchPendingRequests();
    }
  };

  const handleChallengeFriend = async (friendId: number) => {
    const response = await duelApi.challenge(friendId);
    if (response.success) {
      setNotification('挑战已发送，请等待对方接受');
    }
  };

  const startGame = () => {
    if (selectedLevel !== null) {
      onNavigate('battle');
    }
  };

  const levels = [
    { id: 1, name: '简单', color: 'bg-green-500', desc: 'CET4基础词汇' },
    { id: 2, name: '普通', color: 'bg-blue-500', desc: 'CET4核心词汇' },
    { id: 3, name: '困难', color: 'bg-yellow-500', desc: 'CET6词汇' },
    { id: 4, name: '挑战', color: 'bg-orange-500', desc: 'TOEFL词汇' },
    { id: 5, name: '地狱', color: 'bg-red-500', desc: 'IELTS/GRE词汇' },
  ];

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
          <h2 className="text-xl font-bold text-gray-800 mb-4">🎯 选择难度开始对战</h2>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">
            {levels.map((level) => (
              <button
                key={level.id}
                onClick={() => setSelectedLevel(level.id)}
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
          <button
            onClick={startGame}
            disabled={selectedLevel === null}
            className={`w-full py-4 rounded-xl font-bold text-lg flex items-center justify-center gap-2 transition-all duration-200 ${
              selectedLevel !== null
                ? 'bg-gradient-to-r from-primary-500 to-primary-600 text-white hover:from-primary-600 hover:to-primary-700 transform hover:scale-105 shadow-lg'
                : 'bg-gray-200 text-gray-400 cursor-not-allowed'
            }`}
          >
            <Play size={24} />
            <span>开始对战</span>
          </button>
        </div>

        <div className="grid md:grid-cols-2 gap-4 mb-6">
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
                          <div className="font-medium text-gray-800">{userItem.nickname}</div>
                          <div className="text-sm text-gray-500">{userItem.email}</div>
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
                          <span className="text-blue-600 text-sm">待确认</span>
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
                        <div className="text-sm text-gray-500">{req.email}</div>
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
                      <div className="w-10 h-10 bg-gradient-to-br from-primary-400 to-primary-600 rounded-full flex items-center justify-center text-white font-bold">
                        {friend.nickname[0].toUpperCase()}
                      </div>
                      <div>
                        <div className="font-medium text-gray-800">{friend.nickname}</div>
                        <div className="text-xs text-gray-500">积分: {friend.total_score}</div>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button className="p-2 text-blue-500 hover:bg-blue-100 rounded-lg transition-colors" title="聊天">
                        <MessageCircle size={20} />
                      </button>
                      <button
                        onClick={() => handleChallengeFriend(friend.id)}
                        className="px-3 py-1 bg-orange-500 text-white rounded-lg hover:bg-orange-600 transition-colors text-sm flex items-center gap-1"
                      >
                        <Swords size={16} />
                        对战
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
              <p>每局10道题，每题10秒作答时间</p>
            </div>
            <div className="flex items-start gap-3">
              <Star className="text-yellow-500 mt-1 flex-shrink-0" size={20} />
              <p>基础得分10分，连续答对获得连击加成</p>
            </div>
            <div className="flex items-start gap-3">
              <Flame className="text-orange-500 mt-1 flex-shrink-0" size={20} />
              <p>难度越高，得分越多，挑战更高难度吧！</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Home;
