import React, { useState, useEffect } from 'react';
import { Trophy, Medal, Award, Star, Flame, Target } from 'lucide-react';
import { gameApi } from '../services/api';
import type { RankingItem } from '../types';

interface RankingProps {
  onNavigate: (page: string) => void;
}

const Ranking: React.FC<RankingProps> = ({ onNavigate }) => {
  const [ranking, setRanking] = useState<RankingItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchRanking = async () => {
      const response = await gameApi.getRanking(10);
      if (response.success) {
        setRanking(response.data);
      }
      setLoading(false);
    };
    fetchRanking();
  }, []);

  const getRankIcon = (rank: number) => {
    switch (rank) {
      case 1:
        return <Trophy className="text-yellow-500" size={24} />;
      case 2:
        return <Medal className="text-gray-400" size={24} />;
      case 3:
        return <Award className="text-amber-600" size={24} />;
      default:
        return <span className="w-6 h-6 flex items-center justify-center bg-gray-200 text-gray-600 rounded-full font-bold text-sm">{rank}</span>;
    }
  };

  const getRankBg = (rank: number) => {
    switch (rank) {
      case 1:
        return 'bg-gradient-to-r from-yellow-50 to-yellow-100 border-yellow-200';
      case 2:
        return 'bg-gradient-to-r from-gray-50 to-gray-100 border-gray-200';
      case 3:
        return 'bg-gradient-to-r from-amber-50 to-amber-100 border-amber-200';
      default:
        return 'bg-white border-gray-100';
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-white text-xl">加载中...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen py-3 md:py-8 px-3 md:px-4">
      <div className="max-w-2xl mx-auto">
        <div className="text-center mb-6">
          <h1 className="text-3xl font-bold text-white mb-2">🏆 排行榜</h1>
          <p className="text-white/80">看看谁是单词大师！</p>
        </div>

        <div className="space-y-3">
          {ranking.map((item) => (
            <div
              key={item.rank}
              className={`card flex items-center gap-4 border-2 transition-all duration-200 hover:shadow-lg ${getRankBg(item.rank)}`}
            >
              <div className="flex-shrink-0">
                {getRankIcon(item.rank)}
              </div>

              <div className="w-12 h-12 bg-gradient-to-br from-primary-400 to-primary-600 rounded-full flex items-center justify-center text-white font-bold text-lg">
                {item.nickname[0].toUpperCase()}
              </div>

              <div className="flex-1">
                <div className="font-bold text-gray-800">{item.nickname}</div>
                <div className="flex items-center gap-4 text-sm text-gray-500">
                  <span className="flex items-center gap-1">
                    <Star className="text-yellow-500" size={14} />
                    {item.total_score}
                  </span>
                  <span className="flex items-center gap-1">
                    <Target className="text-green-500" size={14} />
                    {Math.round(item.win_rate * 100)}%
                  </span>
                  <span className="flex items-center gap-1">
                    <Flame className="text-orange-500" size={14} />
                    {item.streak}连胜
                  </span>
                </div>
              </div>

              <div className="text-right">
                <div className="text-2xl font-bold text-primary-600">{item.total_score}</div>
                <div className="text-xs text-gray-500">总积分</div>
              </div>
            </div>
          ))}
        </div>

        {ranking.length === 0 && (
          <div className="card text-center py-12">
            <Trophy className="text-gray-300 mx-auto mb-4" size={64} />
            <p className="text-gray-500">暂无排名数据</p>
            <p className="text-gray-400 text-sm mt-2">快去对战获取积分吧！</p>
          </div>
        )}

        <button
          onClick={() => onNavigate('home')}
          className="w-full mt-6 btn-primary"
        >
          开始挑战
        </button>
      </div>
    </div>
  );
};

export default Ranking;