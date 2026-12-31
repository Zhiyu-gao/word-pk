import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Clock, Swords, Users } from 'lucide-react';
import { matchApi } from '../services/api';
import type { MatchProfile, MatchStatus } from '../services/api';
import { useGame } from '../context/GameContext';
import { getErrorResponseData } from '../services/errors';

interface RankedProps {
  onNavigate: (page: string) => void;
}

const AI_FALLBACK_SECONDS = 30;

const Ranked: React.FC<RankedProps> = ({ onNavigate }) => {
  const { user, selectedLevel, setNotification } = useGame();
  const [profile, setProfile] = useState<MatchProfile | null>(null);
  const [status, setStatus] = useState<MatchStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const pollRef = useRef<number | null>(null);
  const leavingRef = useRef(false);
  const level = selectedLevel ?? 1;

  const stopPolling = useCallback(() => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const startMatching = useCallback(async () => {
    if (!user) {
      onNavigate('login');
      return;
    }
    setStarting(true);
    setError('');
    try {
      const response = await matchApi.queue({
        source_mode: 'official',
        official_levels: [level],
        book_ids: [],
      });
      if (response.success) {
        setStatus(response.data);
        if (response.data.status === 'matched' && response.data.duel_id) {
          leavingRef.current = true;
          sessionStorage.setItem('activeDuelId', String(response.data.duel_id));
          setNotification(response.data.opponent?.nickname ? `匹配成功！对手：${response.data.opponent.nickname}` : '匹配成功，对战即将开始');
          onNavigate('duel-battle');
        }
      } else {
        setError('进入排位匹配失败');
      }
    } catch (err) {
      setError(getErrorResponseData(err).detail || '进入排位匹配失败，请确认已登录');
    } finally {
      setStarting(false);
    }
  }, [level, onNavigate, setNotification, user]);

  useEffect(() => {
    if (!user) {
      onNavigate('login');
      return;
    }
    let cancelled = false;
    const boot = async () => {
      try {
        const response = await matchApi.profile();
        if (!cancelled && response.success) setProfile(response.data);
      } catch {
        // 资料加载失败不影响进入匹配
      }
      if (cancelled) return;
      await startMatching();
      if (!cancelled) setLoading(false);
    };
    void boot();
    return () => {
      cancelled = true;
      stopPolling();
      if (!leavingRef.current) {
        void matchApi.cancel().catch(() => {});
      }
    };
  }, [onNavigate, startMatching, stopPolling, user]);

  const isSearching = status?.status === 'searching';

  useEffect(() => {
    if (!isSearching) return;
    let alive = true;
    const tick = async () => {
      try {
        const response = await matchApi.status();
        if (!alive || !response.success) return;
        const next = response.data;
        if (next.status === 'matched' && next.duel_id) {
          leavingRef.current = true;
          stopPolling();
          sessionStorage.setItem('activeDuelId', String(next.duel_id));
          setNotification(next.opponent?.nickname ? `匹配成功！对手：${next.opponent.nickname}` : '匹配成功，对战即将开始');
          onNavigate('duel-battle');
          return;
        }
        setStatus(next);
        if (next.status === 'searching' && next.ai_fallback_ready) {
          leavingRef.current = true;
          stopPolling();
          await matchApi.cancel().catch(() => {});
          const aiLevel = next.suggested_ai_level ?? 1;
          sessionStorage.setItem('aiBattleConfig', JSON.stringify({
            ai_level: aiLevel,
            source_mode: 'official',
            official_levels: [level],
            book_ids: [],
          }));
          setNotification(`${AI_FALLBACK_SECONDS} 秒未匹配到真人，已切换为本地 AI 陪练（Lv.${aiLevel}）`);
          onNavigate('ai-battle');
        }
      } catch {
        // 单次轮询失败不打断匹配，下一次继续
      }
    };
    void tick();
    pollRef.current = window.setInterval(() => {
      void tick();
    }, 1500);
    return () => {
      alive = false;
      stopPolling();
    };
  }, [isSearching, level, onNavigate, setNotification, stopPolling]);

  const handleCancel = async () => {
    stopPolling();
    try {
      await matchApi.cancel();
    } catch {
      // 忽略取消失败
    }
    setStatus({ status: 'idle', matched: false });
  };

  const handleRematch = () => {
    leavingRef.current = false;
    void startMatching();
  };

  const elapsed = status?.elapsed_seconds ?? 0;
  const remaining = Math.max(0, Math.ceil(AI_FALLBACK_SECONDS - elapsed));
  const searching = starting || loading || status?.status === 'searching';

  return (
    <div className="min-h-screen py-8 px-4">
      <div className="max-w-3xl mx-auto">
        <div className="text-center mb-6">
          <h1 className="text-3xl md:text-4xl font-bold text-white mb-2 drop-shadow-lg">🏆 排位赛</h1>
          <p className="text-white/80">
            先按 Elo 分匹配实力相近的真人玩家；{AI_FALLBACK_SECONDS} 秒匹配不到时自动切换为本地 AI 陪练（规则引擎判定）
          </p>
        </div>

        {profile && (
          <div className="card mb-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm text-gray-500">当前段位</div>
                <div className="text-2xl font-bold text-gray-800">{profile.tier.name}</div>
              </div>
              <div className="text-center">
                <div className="text-2xl font-bold text-primary-600">{profile.rating}</div>
                <div className="text-xs text-gray-500">Elo 分</div>
              </div>
              <div className="text-center">
                <div className="text-2xl font-bold text-gray-800">{profile.games}</div>
                <div className="text-xs text-gray-500">已赛场次</div>
              </div>
              <div className="text-center">
                <div className="text-2xl font-bold text-green-600">{Math.round((profile.win_rate || 0) * 100)}%</div>
                <div className="text-xs text-gray-500">胜率</div>
              </div>
            </div>
          </div>
        )}

        <div className="card">
          {loading && !status ? (
            <div className="text-center py-10">
              <div className="inline-block w-10 h-10 border-4 border-primary-200 border-t-primary-600 rounded-full animate-spin mb-4" />
              <div className="text-gray-600">正在进入排位队列…</div>
            </div>
          ) : error ? (
            <div className="text-center py-8">
              <div className="text-red-600 mb-4">{error}</div>
              <button
                onClick={handleRematch}
                className="px-5 py-2.5 rounded-xl bg-primary-500 text-white font-semibold hover:bg-primary-600"
              >
                重新匹配
              </button>
            </div>
          ) : searching ? (
            <div className="py-4">
              <div className="flex items-center justify-center gap-2 text-primary-700 font-bold text-lg mb-4">
                <span className="w-2.5 h-2.5 rounded-full bg-primary-500 animate-pulse" />
                正在匹配实力相近的真人玩家…
              </div>
              <div className="grid sm:grid-cols-3 gap-3 mb-4">
                <div className="rounded-xl bg-primary-50 p-3 text-center">
                  <Clock className="mx-auto mb-1 text-primary-500" size={20} />
                  <div className="font-bold text-gray-800">{elapsed.toFixed(0)} 秒</div>
                  <div className="text-xs text-gray-500">已等待</div>
                </div>
                <div className="rounded-xl bg-primary-50 p-3 text-center">
                  <Swords className="mx-auto mb-1 text-primary-500" size={20} />
                  <div className="font-bold text-gray-800">±{status?.window ?? 100} 分</div>
                  <div className="text-xs text-gray-500">当前可接受 Elo 分差</div>
                </div>
                <div className="rounded-xl bg-primary-50 p-3 text-center">
                  <Users className="mx-auto mb-1 text-primary-500" size={20} />
                  <div className="font-bold text-gray-800">{status?.queue_size ?? 1} 人</div>
                  <div className="text-xs text-gray-500">当前队列</div>
                </div>
              </div>
              <div className="rounded-xl bg-orange-50 border border-orange-100 p-3 text-sm text-orange-700 mb-4">
                <div className="font-semibold mb-1">
                  {remaining > 0
                    ? `若 ${remaining} 秒内仍没有匹配到真人，将自动进入本地 AI 陪练`
                    : '30 秒内没有匹配到真人，正在切换到本地 AI 陪练…'}
                </div>
                <div className="text-xs opacity-80">
                  匹配窗口从 ±100 分起步，每等 1 秒扩大 10 分，最高 ±400 分；等待越久越容易被优先匹配。
                </div>
              </div>
              <div className="flex flex-wrap justify-center gap-3">
                <button
                  onClick={handleCancel}
                  className="px-5 py-2.5 rounded-xl bg-white border border-gray-200 text-gray-600 font-semibold hover:bg-gray-50"
                >
                  取消匹配
                </button>
              </div>
            </div>
          ) : (
            <div className="text-center py-8">
              <div className="text-gray-600 mb-4">当前未在匹配队列中。</div>
              <button
                onClick={handleRematch}
                className="px-5 py-2.5 rounded-xl bg-primary-500 text-white font-semibold hover:bg-primary-600"
              >
                开始排位匹配
              </button>
            </div>
          )}
        </div>

        <div className="mt-4 text-center">
          <button
            onClick={() => onNavigate('home')}
            className="inline-flex items-center gap-2 text-white/80 hover:text-white transition-colors"
          >
            <ArrowLeft size={18} />
            返回首页
          </button>
        </div>
      </div>
    </div>
  );
};

export default Ranked;
