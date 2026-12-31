import React, { useState, useEffect } from 'react';
import { ArrowLeft, Star, Flame, Target, Calendar, UserCircle, Settings, Gift, CheckCircle } from 'lucide-react';
import { useGame } from '../context/GameContext';
import { checkInApi, gameApi } from '../services/api';
import type { CheckInStatus, GameRecord } from '../types';
import { getErrorResponseData } from '../services/errors';

interface ProfileProps {
  onNavigate: (page: string) => void;
}

const Profile: React.FC<ProfileProps> = ({ onNavigate }) => {
  const { user, setUser, setNotification } = useGame();
  const [gameRecords, setGameRecords] = useState<GameRecord[]>([]);
  const [checkInStatus, setCheckInStatus] = useState<CheckInStatus | null>(null);
  const [checkingIn, setCheckingIn] = useState(false);

  useEffect(() => {
    const fetchRecords = async () => {
      if (user) {
        const [recordsResponse, checkInResponse] = await Promise.all([
          gameApi.getRecords(user.id, 5),
          checkInApi.status(),
        ]);
        if (recordsResponse.success) setGameRecords(recordsResponse.data);
        if (checkInResponse.success) setCheckInStatus(checkInResponse.data);
      }
    };
    fetchRecords();
  }, [user]);

  const handleCheckIn = async () => {
    if (!user || checkingIn) return;
    setCheckingIn(true);
    try {
      const response = await checkInApi.sign();
      if (response.success) {
        setCheckInStatus(response.data);
        setUser(response.data.user);
        setNotification(`签到成功，获得 ${response.data.reward_score} 积分`);
      }
    } catch (error) {
      setNotification(getErrorResponseData(error).detail || '签到失败');
      const statusResponse = await checkInApi.status();
      if (statusResponse.success) setCheckInStatus(statusResponse.data);
    } finally {
      setCheckingIn(false);
    }
  };

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="card text-center max-w-md w-full">
          <UserCircle className="text-gray-300 mx-auto mb-4" size={64} />
          <p className="text-gray-500 mb-4">请先登录</p>
          <button
            onClick={() => onNavigate('login')}
            className="btn-primary"
          >
            去登录
          </button>
        </div>
      </div>
    );
  }

  const winRate = user.total_games > 0 
    ? Math.round((user.win_count / user.total_games) * 100) 
    : 0;

  return (
    <div className="min-h-screen py-3 md:py-8 px-3 md:px-4">
      <div className="max-w-2xl mx-auto">
        <div className="flex items-center gap-4 mb-6">
          <button
            onClick={() => onNavigate('home')}
            className="flex items-center gap-2 text-white/80 hover:text-white transition-colors"
          >
            <ArrowLeft size={24} />
            <span>返回</span>
          </button>
          <h1 className="text-2xl font-bold text-white">个人中心</h1>
        </div>

        <div className="card mb-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="w-20 h-20 bg-gradient-to-br from-primary-400 to-primary-600 rounded-full flex items-center justify-center text-white text-2xl font-bold">
                {user.nickname[0].toUpperCase()}
              </div>
              <div>
                <h2 className="text-xl font-bold text-gray-800">{user.nickname}</h2>
                <p className="text-gray-500 text-sm">{user.email || '未填写邮箱'}</p>
              </div>
            </div>
            <button className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-all">
              <Settings size={24} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4 mb-6">
          <div className="card text-center">
            <div className="flex items-center justify-center gap-2 mb-2">
              <Star className="text-yellow-500" size={20} />
              <span className="text-2xl font-bold text-gray-800">{user.total_score}</span>
            </div>
            <span className="text-sm text-gray-500">总积分</span>
          </div>
          <div className="card text-center">
            <div className="flex items-center justify-center gap-2 mb-2">
              <Target className="text-green-500" size={20} />
              <span className="text-2xl font-bold text-gray-800">{winRate}%</span>
            </div>
            <span className="text-sm text-gray-500">胜率</span>
          </div>
          <div className="card text-center">
            <div className="flex items-center justify-center gap-2 mb-2">
              <Flame className="text-orange-500" size={20} />
              <span className="text-2xl font-bold text-gray-800">{user.streak}</span>
            </div>
            <span className="text-sm text-gray-500">连胜</span>
          </div>
        </div>

        <div className="card mb-6">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className={`w-14 h-14 rounded-xl flex items-center justify-center ${
                checkInStatus?.checked_today ? 'bg-green-100' : 'bg-yellow-100'
              }`}>
                {checkInStatus?.checked_today ? (
                  <CheckCircle className="text-green-600" size={28} />
                ) : (
                  <Gift className="text-yellow-600" size={28} />
                )}
              </div>
              <div>
                <h3 className="font-bold text-gray-800">每日签到</h3>
                <p className="text-sm text-gray-500">
                  {checkInStatus?.checked_today
                    ? `今天已签到，连续 ${checkInStatus.current_streak} 天`
                    : `今天签到可获得 ${checkInStatus?.today_reward || 10} 积分`}
                </p>
              </div>
            </div>
            <button
              onClick={handleCheckIn}
              disabled={checkingIn || checkInStatus?.checked_today}
              className={`px-5 py-3 rounded-xl font-semibold transition-colors ${
                checkInStatus?.checked_today
                  ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                  : 'bg-yellow-500 text-white hover:bg-yellow-600'
              }`}
            >
              {checkingIn ? '签到中...' : checkInStatus?.checked_today ? '今日已签' : '立即签到'}
            </button>
          </div>
          <div className="grid grid-cols-3 gap-3 mt-4 text-center">
            <div className="bg-gray-50 rounded-lg p-3">
              <div className="text-xl font-bold text-orange-600">{checkInStatus?.current_streak || 0}</div>
              <div className="text-xs text-gray-500">连续签到</div>
            </div>
            <div className="bg-gray-50 rounded-lg p-3">
              <div className="text-xl font-bold text-primary-600">{checkInStatus?.total_checkins || 0}</div>
              <div className="text-xs text-gray-500">累计签到</div>
            </div>
            <div className="bg-gray-50 rounded-lg p-3">
              <div className="text-xl font-bold text-yellow-600">{checkInStatus?.today_reward || 10}</div>
              <div className="text-xs text-gray-500">今日奖励</div>
            </div>
          </div>
        </div>

        <div className="card mb-6">
          <h3 className="font-bold text-gray-800 mb-4">📊 战绩统计</h3>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-gray-600">对战次数</span>
              <span className="font-semibold text-gray-800">{user.total_games} 次</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-gray-600">胜利次数</span>
              <span className="font-semibold text-green-600">{user.win_count} 次</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-gray-600">最高连胜</span>
              <span className="font-semibold text-orange-600">{user.streak} 场</span>
            </div>
          </div>
        </div>

        <div className="card">
          <h3 className="font-bold text-gray-800 mb-4">📜 最近战绩</h3>
          {gameRecords.length > 0 ? (
            <div className="space-y-3">
              {gameRecords.map((record) => (
                <div
                  key={record.id}
                  className={`flex items-center justify-between p-3 rounded-xl ${
                    record.is_win ? 'bg-green-50' : 'bg-red-50'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center ${
                        record.is_win
                          ? 'bg-green-100 text-green-600'
                          : 'bg-red-100 text-red-600'
                      }`}
                    >
                      {record.is_win ? '✓' : '✗'}
                    </div>
                    <div>
                      <div className="font-medium text-gray-800">
                        {record.is_win ? '胜利' : '失败'}
                      </div>
                      <div className="text-xs text-gray-500">
                        {new Date(record.created_at).toLocaleString()}
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-primary-600">{record.score} 分</div>
                    <div className="text-xs text-gray-500">
                      {record.correct_count}/{record.total_count}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-8 text-gray-500">
              <Calendar className="mx-auto mb-2" size={48} />
              <p>暂无对战记录</p>
              <p className="text-sm mt-1">快去对战吧！</p>
            </div>
          )}
        </div>

        <button
          onClick={() => onNavigate('home')}
          className="w-full mt-6 btn-primary"
        >
          开始对战
        </button>
      </div>
    </div>
  );
};

export default Profile;
