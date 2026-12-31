import React, { useEffect, useState, useCallback } from 'react';
import { BookOpen, Gift, History, Notebook, Package, Plus, Power, PowerOff, RefreshCw, Smartphone, Ticket, Trophy } from 'lucide-react';
import { useGame } from '../context/GameContext';
import { rewardApi } from '../services/api';
import type { RewardPrize, RewardPrizeMutation, RewardRedemption } from '../types';
import { getErrorResponseData } from '../services/errors';

interface RewardsProps {
  onNavigate: (page: string) => void;
}

const prizeIcons: Record<string, React.ElementType> = {
  makeup_card: Ticket,
  random_book: BookOpen,
  notebook: Notebook,
  iphone12: Smartphone,
};

const emptyPrizeForm: RewardPrizeMutation = {
  name: '',
  cost_points: '',
  cost_label: '',
  description: '',
  delivery_note: '',
  is_active: true,
  display_order: 100,
};

const Rewards: React.FC<RewardsProps> = ({ onNavigate }) => {
  const { user, setUser, setNotification } = useGame();
  const [prizes, setPrizes] = useState<RewardPrize[]>([]);
  const [adminPrizes, setAdminPrizes] = useState<RewardPrize[]>([]);
  const [history, setHistory] = useState<RewardRedemption[]>([]);
  const [totalScore, setTotalScore] = useState(user?.total_score || 0);
  const [loading, setLoading] = useState(false);
  const [redeemingId, setRedeemingId] = useState<string | null>(null);
  const [savingPrize, setSavingPrize] = useState(false);
  const [prizeForm, setPrizeForm] = useState<RewardPrizeMutation>(emptyPrizeForm);

  const isAdmin = user?.role === 'admin';

  const loadRewards = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [prizeResponse, historyResponse] = await Promise.all([
        rewardApi.prizes(),
        rewardApi.history(),
      ]);
      if (prizeResponse.success) {
        setPrizes(prizeResponse.data.prizes);
        setTotalScore(prizeResponse.data.total_score);
      }
      if (historyResponse.success) {
        setHistory(historyResponse.data);
      }
      if (isAdmin) {
        const adminResponse = await rewardApi.adminPrizes();
        if (adminResponse.success) {
          setAdminPrizes(adminResponse.data);
        }
      } else {
        setAdminPrizes([]);
      }
    } catch (error) {
      setNotification(getErrorResponseData(error).detail || '加载兑奖中心失败');
    } finally {
      setLoading(false);
    }
  }, [user, isAdmin, setNotification]);

  const handleCreatePrize = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!isAdmin || savingPrize) return;
    setSavingPrize(true);
    try {
      const response = await rewardApi.createPrize({
        ...prizeForm,
        cost_points: prizeForm.cost_points.trim(),
        cost_label: prizeForm.cost_label?.trim() || undefined,
        delivery_note: prizeForm.delivery_note?.trim() || undefined,
      });
      if (response.success) {
        setNotification('商品已上架');
        setPrizeForm(emptyPrizeForm);
        await loadRewards();
      }
    } catch (error) {
      setNotification(getErrorResponseData(error).detail || '创建商品失败');
    } finally {
      setSavingPrize(false);
    }
  };

  const handleTogglePrize = async (prize: RewardPrize) => {
    if (!isAdmin) return;
    try {
      const response = await rewardApi.updatePrizeStatus(prize.id, !prize.is_active);
      if (response.success) {
        setNotification(response.message || (!prize.is_active ? '商品已上架' : '商品已下架'));
        await loadRewards();
      }
    } catch (error) {
      setNotification(getErrorResponseData(error).detail || '更新商品状态失败');
    }
  };

  useEffect(() => {
    setTotalScore(user?.total_score || 0);
    loadRewards();
  }, [user?.id, user?.total_score, loadRewards]);

  const handleRedeem = async (prize: RewardPrize) => {
    if (!user || redeemingId) return;
    const ok = window.confirm(`确定使用 ${prize.cost_label} 兑换「${prize.name}」吗？`);
    if (!ok) return;

    setRedeemingId(prize.id);
    try {
      const response = await rewardApi.redeem(prize.id);
      if (response.success) {
        setUser(response.data.user);
        setNotification(response.message || `兑换成功：${prize.name}`);
        await loadRewards();
      }
    } catch (error) {
      setNotification(getErrorResponseData(error).detail || '兑换失败');
    } finally {
      setRedeemingId(null);
    }
  };

  if (!user) {
    return (
      <div className="min-h-screen py-3 md:py-8 px-3 md:px-4">
        <div className="max-w-3xl mx-auto">
          <div className="card text-center">
            <Gift className="mx-auto text-primary-500 mb-3" size={52} />
            <h1 className="text-2xl font-bold text-gray-800 mb-2">兑奖中心</h1>
            <p className="text-gray-500 mb-5">登录后可以用积分兑换补签卡和实物奖品。</p>
            <button onClick={() => onNavigate('login')} className="btn-primary">
              去登录
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen py-3 md:py-8 px-3 md:px-4">
      <div className="max-w-4xl mx-auto">
        <div className="text-center mb-6">
          <h1 className="text-3xl font-bold text-white mb-2">兑奖中心</h1>
          <p className="text-white/80">把学习和挑战赚来的积分换成奖励</p>
        </div>

        <div className="card mb-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-xl bg-yellow-100 text-yellow-600 flex items-center justify-center">
                <Trophy size={30} />
              </div>
              <div>
                <div className="text-sm text-gray-500">当前可用积分</div>
                <div className="text-3xl font-bold text-gray-800">{totalScore}</div>
              </div>
            </div>
            <button
              onClick={loadRewards}
              disabled={loading}
              className="btn-secondary flex items-center justify-center gap-2"
            >
              <RefreshCw size={20} className={loading ? 'animate-spin' : ''} />
              刷新
            </button>
          </div>
        </div>

        <div className="grid md:grid-cols-2 gap-4 mb-6">
          {prizes.map((prize) => {
            const Icon = prizeIcons[prize.id] || Gift;
            const isRedeeming = redeemingId === prize.id;
            return (
              <div key={prize.id} className="card flex flex-col gap-4">
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 rounded-xl bg-primary-100 text-primary-600 flex items-center justify-center shrink-0">
                    <Icon size={26} />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-xl font-bold text-gray-800">{prize.name}</h2>
                    <div className="text-primary-600 font-semibold mt-1">{prize.cost_label}</div>
                    <p className="text-sm text-gray-500 mt-2 leading-relaxed">{prize.description}</p>
                  </div>
                </div>

                <button
                  onClick={() => handleRedeem(prize)}
                  disabled={!prize.can_redeem || Boolean(redeemingId)}
                  className={`w-full py-3 rounded-xl font-semibold transition-all ${
                    prize.can_redeem
                      ? 'bg-primary-500 text-white hover:bg-primary-600 shadow-lg'
                      : 'bg-gray-100 text-gray-400 cursor-not-allowed'
                  }`}
                >
                  {isRedeeming ? '兑换中...' : prize.can_redeem ? '立即兑换' : '积分不足'}
                </button>
              </div>
            );
          })}
        </div>

        {isAdmin && (
          <div className="card mb-6">
            <div className="flex items-center gap-2 mb-4">
              <Package className="text-primary-500" size={22} />
              <h2 className="text-xl font-bold text-gray-800">商品管理</h2>
            </div>

            <form onSubmit={handleCreatePrize} className="grid md:grid-cols-2 gap-3 mb-5">
              <label className="block">
                <span className="text-sm font-semibold text-gray-700">商品名称</span>
                <input
                  value={prizeForm.name}
                  onChange={(event) => setPrizeForm(current => ({ ...current, name: event.target.value }))}
                  className="mt-1 w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:border-primary-500"
                  placeholder="比如随机文具礼包"
                  required
                />
              </label>
              <label className="block">
                <span className="text-sm font-semibold text-gray-700">所需积分</span>
                <input
                  value={prizeForm.cost_points}
                  onChange={(event) => setPrizeForm(current => ({ ...current, cost_points: event.target.value.replace(/\D/g, '') }))}
                  className="mt-1 w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:border-primary-500"
                  placeholder="只填数字"
                  inputMode="numeric"
                  required
                />
              </label>
              <label className="block">
                <span className="text-sm font-semibold text-gray-700">积分文案</span>
                <input
                  value={prizeForm.cost_label}
                  onChange={(event) => setPrizeForm(current => ({ ...current, cost_label: event.target.value }))}
                  className="mt-1 w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:border-primary-500"
                  placeholder="比如 5000 积分"
                />
              </label>
              <label className="block">
                <span className="text-sm font-semibold text-gray-700">排序</span>
                <input
                  type="number"
                  value={prizeForm.display_order}
                  onChange={(event) => setPrizeForm(current => ({ ...current, display_order: Number(event.target.value) }))}
                  className="mt-1 w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:border-primary-500"
                />
              </label>
              <label className="block md:col-span-2">
                <span className="text-sm font-semibold text-gray-700">商品说明</span>
                <textarea
                  value={prizeForm.description}
                  onChange={(event) => setPrizeForm(current => ({ ...current, description: event.target.value }))}
                  className="mt-1 w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:border-primary-500"
                  rows={2}
                  required
                />
              </label>
              <label className="block md:col-span-2">
                <span className="text-sm font-semibold text-gray-700">发放备注</span>
                <input
                  value={prizeForm.delivery_note}
                  onChange={(event) => setPrizeForm(current => ({ ...current, delivery_note: event.target.value }))}
                  className="mt-1 w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:border-primary-500"
                  placeholder="兑换成功后展示给用户"
                />
              </label>
              <label className="flex items-center gap-2 p-3 bg-gray-50 rounded-lg cursor-pointer">
                <input
                  type="checkbox"
                  checked={prizeForm.is_active}
                  onChange={(event) => setPrizeForm(current => ({ ...current, is_active: event.target.checked }))}
                  className="w-5 h-5"
                />
                <span className="font-semibold text-gray-700">创建后立即上架</span>
              </label>
              <button
                type="submit"
                disabled={savingPrize}
                className="btn-primary flex items-center justify-center gap-2"
              >
                <Plus size={20} />
                {savingPrize ? '保存中...' : '新增商品'}
              </button>
            </form>

            <div className="space-y-3">
              {adminPrizes.map((prize) => (
                <div key={prize.id} className="p-4 bg-gray-50 rounded-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-gray-800">{prize.name}</span>
                      <span className={`text-xs px-2 py-1 rounded-full ${
                        prize.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-200 text-gray-500'
                      }`}>
                        {prize.is_active ? '已上架' : '已下架'}
                      </span>
                    </div>
                    <div className="text-sm text-gray-500 mt-1">
                      {prize.cost_label} · 排序 {prize.display_order ?? 0}
                    </div>
                    <div className="text-sm text-gray-500 mt-1">{prize.description}</div>
                  </div>
                  <button
                    onClick={() => handleTogglePrize(prize)}
                    className={`px-4 py-2 rounded-lg font-semibold flex items-center justify-center gap-2 transition-colors ${
                      prize.is_active
                        ? 'bg-red-50 text-red-600 hover:bg-red-100'
                        : 'bg-green-50 text-green-700 hover:bg-green-100'
                    }`}
                  >
                    {prize.is_active ? <PowerOff size={18} /> : <Power size={18} />}
                    {prize.is_active ? '下架' : '上架'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="card">
          <div className="flex items-center gap-2 mb-4">
            <History className="text-primary-500" size={22} />
            <h2 className="text-xl font-bold text-gray-800">兑换记录</h2>
          </div>

          {history.length > 0 ? (
            <div className="space-y-3">
              {history.map((item) => (
                <div key={item.id} className="p-4 bg-gray-50 rounded-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <div className="font-bold text-gray-800">{item.prize_name}</div>
                    <div className="text-sm text-gray-500">{item.note || '已记录'}</div>
                  </div>
                  <div className="text-left sm:text-right">
                    <div className="font-semibold text-primary-600">-{item.cost_points} 积分</div>
                    <div className="text-xs text-gray-400">{new Date(item.created_at).toLocaleString()}</div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center text-gray-500 py-8">
              {loading ? '加载中...' : '还没有兑换记录'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Rewards;
