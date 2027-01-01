import React, { useState, useEffect, useCallback } from 'react';
import { ArrowLeft, Users, Clock, Globe, Shield, Crown, Search, Wifi, WifiOff, Trophy } from 'lucide-react';
import { useGame } from '../context/GameContext';
import { adminApi } from '../services/api';
import type { UserWithLoginInfo } from '../services/api';

interface AdminUsersProps {
  onNavigate: (page: string) => void;
}

const AdminUsers: React.FC<AdminUsersProps> = ({ onNavigate }) => {
  const { user, setNotification } = useGame();
  const [users, setUsers] = useState<UserWithLoginInfo[]>([]);
  const [stats, setStats] = useState({
    allTotal: 0,
    onlineTotal: 0,
    adminTotal: 0,
    userTotal: 0,
  });
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [limit] = useState(20);
  const [selectedRole, setSelectedRole] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');

  const fetchUsers = useCallback(async () => {
    try {
      setLoading(true);
      const params: { page: number; limit: number; role?: string } = {
        page,
        limit,
      };
      if (selectedRole) {
        params.role = selectedRole;
      }

      const response = await adminApi.getUsers(params);
      if (response.success) {
        setUsers(response.data.users);
        setTotal(response.data.total);
        setStats({
          allTotal: response.data.all_total,
          onlineTotal: response.data.online_total,
          adminTotal: response.data.admin_total,
          userTotal: response.data.user_total,
        });
      }
    } catch (error) {
      console.error('Failed to fetch users:', error);
    } finally {
      setLoading(false);
    }
    }, [page, limit, selectedRole]);

  // 检查是否是管理员
  const isAdmin = user?.role === 'admin';

  useEffect(() => {
    if (!isAdmin) {
      return;
    }
    fetchUsers();
  }, [isAdmin, fetchUsers]);

  useEffect(() => {
    if (!isAdmin) return;

    const handleWsMessage = (event: Event) => {
      const message = (event as CustomEvent).detail;
      if (message.type !== 'online_status_changed') return;

      const changedUserId = message.data.user_id;
      const isOnline = Boolean(message.data.is_online);
      setStats(current => ({
        ...current,
        onlineTotal: Math.max(0, current.onlineTotal + (isOnline ? 1 : -1)),
      }));
      setUsers(current => current.map(item => item.id === changedUserId
        ? { ...item, is_online: isOnline }
        : item
      ));
    };

    window.addEventListener('wordpk-ws', handleWsMessage);
    return () => window.removeEventListener('wordpk-ws', handleWsMessage);
  }, [isAdmin]);

  const handleUpdateRole = async (userId: number, role: string) => {
    try {
      const response = await adminApi.updateUserRole(userId, role);
      if (response.success) {
        setNotification('角色更新成功');
        fetchUsers();
      }
    } catch (error) {
      console.error('Failed to update user role:', error);
    }
  };

  const filteredUsers = users.filter(user =>
    user.nickname.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (user.email || '').toLowerCase().includes(searchQuery.toLowerCase())
  );

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return '-';
    return new Date(dateStr).toLocaleString('zh-CN');
  };

  const winRate = (item: UserWithLoginInfo) => item.total_games > 0
    ? Math.round((item.win_count / item.total_games) * 100)
    : 0;

  const roleBadge = (item: UserWithLoginInfo) => (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${
      item.role === 'admin'
        ? 'bg-yellow-100 text-yellow-700'
        : 'bg-blue-100 text-blue-700'
    }`}>
      {item.role === 'admin' ? <Crown size={14} /> : <Users size={14} />}
      {item.role === 'admin' ? '管理员' : '普通用户'}
    </span>
  );

  const statusBadge = (item: UserWithLoginInfo) => (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${
      item.is_online
        ? 'bg-green-100 text-green-700'
        : 'bg-gray-100 text-gray-500'
    }`}>
      {item.is_online ? <Wifi size={14} /> : <WifiOff size={14} />}
      {item.is_online ? '在线' : '离线'}
    </span>
  );

  const statCards = [
    {
      label: '全部用户',
      value: stats.allTotal,
      icon: Users,
      tone: 'bg-blue-50 text-blue-700',
    },
    {
      label: '当前在线',
      value: stats.onlineTotal,
      icon: Wifi,
      tone: 'bg-green-50 text-green-700',
    },
    {
      label: '管理员',
      value: stats.adminTotal,
      icon: Crown,
      tone: 'bg-yellow-50 text-yellow-700',
    },
    {
      label: '普通用户',
      value: stats.userTotal,
      icon: Shield,
      tone: 'bg-gray-50 text-gray-700',
    },
  ];

  if (!isAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="card text-center max-w-md w-full">
          <Shield className="text-red-500 mx-auto mb-4" size={64} />
          <h2 className="text-2xl font-bold text-gray-800 mb-2">无权限访问</h2>
          <p className="text-gray-500 mb-4">此页面仅限管理员访问</p>
          <button onClick={() => onNavigate('home')} className="btn-primary">
            返回首页
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen py-3 md:py-8 px-3 md:px-4">
      <div className="max-w-6xl mx-auto">
        <div className="flex items-center gap-4 mb-6">
          <button
            onClick={() => onNavigate('home')}
            className="flex items-center gap-2 text-white/80 hover:text-white transition-colors"
          >
            <ArrowLeft size={24} />
            <span>返回</span>
          </button>
          <div className="flex items-center gap-2">
            <Shield className="text-yellow-400" size={28} />
            <h1 className="text-2xl font-bold text-white">用户管理</h1>
          </div>
        </div>

        <div className="card mb-6">
          <div className="flex flex-col md:flex-row gap-4 items-start md:items-center justify-between">
            <div className="flex-1 flex flex-col md:flex-row gap-4">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500" size={20} />
                <input
                  type="text"
                  placeholder="搜索用户（昵称或邮箱）"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:border-primary-500"
                />
              </div>
              <select
                value={selectedRole}
                onChange={(e) => setSelectedRole(e.target.value)}
                className="px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:border-primary-500"
              >
                <option value="">全部角色</option>
                <option value="user">普通用户</option>
                <option value="admin">管理员</option>
              </select>
            </div>
            <div className="text-gray-500 text-sm">
              共 {total} 个用户
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
          {statCards.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.label} className="card p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm text-gray-500">{item.label}</div>
                    <div className="text-2xl font-bold text-gray-900 mt-1">{item.value}</div>
                  </div>
                  <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${item.tone}`}>
                    <Icon size={22} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {loading ? (
          <div className="card text-center py-12">
            <div className="animate-spin text-primary-500 mx-auto mb-4" style={{ fontSize: '48px' }}>
              ⏳
            </div>
            <p className="text-gray-500">加载中...</p>
          </div>
        ) : (
          <div className="card">
            <div className="hidden md:grid grid-cols-[minmax(260px,1.4fr)_150px_150px_160px] gap-4 px-4 pb-3 border-b border-gray-100 text-xs font-semibold text-gray-500">
              <div>用户</div>
              <div>战绩</div>
              <div>最近登录</div>
              <div className="text-right">操作</div>
            </div>

            <div className="divide-y divide-gray-100">
              {filteredUsers.map(user => (
                <div
                  key={user.id}
                  className="grid md:grid-cols-[minmax(260px,1.4fr)_150px_150px_160px] gap-4 px-3 md:px-4 py-4 hover:bg-gray-50 rounded-lg transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="relative flex-shrink-0">
                      <div className="w-11 h-11 bg-gradient-to-br from-primary-400 to-primary-600 rounded-full flex items-center justify-center text-white font-bold">
                        {user.nickname[0].toUpperCase()}
                      </div>
                      <span className={`absolute -right-0.5 -bottom-0.5 w-3.5 h-3.5 rounded-full border-2 border-white ${
                        user.is_online ? 'bg-green-500' : 'bg-gray-300'
                      }`} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="font-semibold text-gray-900 truncate max-w-[220px]">{user.nickname}</div>
                        {statusBadge(user)}
                        {roleBadge(user)}
                      </div>
                      <div className="text-sm text-gray-500 truncate mt-1">{user.email || '未填写邮箱'}</div>
                      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500">
                        <span className="inline-flex items-center gap-1">
                          <Globe size={13} />
                          注册 {formatDate(user.created_at)}
                        </span>
                        <span>IP {user.last_login_ip || '-'}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex md:block items-center gap-3">
                    <div className="inline-flex items-center gap-1 text-gray-800 font-semibold">
                      <Trophy className="text-yellow-500" size={16} />
                      {user.total_score}
                    </div>
                    <div className={`mt-0 md:mt-2 inline-flex px-2 py-1 rounded-full text-xs font-medium ${
                      winRate(user) >= 50 && user.total_games > 0
                        ? 'bg-green-100 text-green-700'
                        : 'bg-gray-100 text-gray-600'
                    }`}>
                      胜率 {winRate(user)}%
                    </div>
                    <div className="text-xs text-gray-500 mt-0 md:mt-1">{user.win_count}/{user.total_games} 场</div>
                  </div>

                  <div className="text-sm text-gray-600">
                    <div className="inline-flex items-center gap-1">
                      <Clock size={14} />
                      <span>{formatDate(user.last_login_at)}</span>
                    </div>
                  </div>

                  <div className="flex md:justify-end items-start">
                    <select
                      value={user.role}
                      onChange={(e) => handleUpdateRole(user.id, e.target.value)}
                      className="w-full md:w-auto px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:border-primary-500"
                    >
                      <option value="user">普通用户</option>
                      <option value="admin">管理员</option>
                    </select>
                  </div>
                </div>
              ))}
            </div>

            {filteredUsers.length === 0 && (
              <div className="text-center py-12 text-gray-500">
                <Users className="mx-auto mb-4" size={48} />
                <p>暂无用户数据</p>
              </div>
            )}

            {total > limit && (
              <div className="flex items-center justify-center gap-2 mt-6 pb-4">
                <button
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="px-4 py-2 rounded-lg bg-gray-100 hover:bg-gray-200 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  上一页
                </button>
                <span className="text-gray-600 px-4">
                  第 {page} 页 / 共 {Math.ceil(total / limit)} 页
                </span>
                <button
                  onClick={() => setPage(p => p + 1)}
                  disabled={page >= Math.ceil(total / limit)}
                  className="px-4 py-2 rounded-lg bg-gray-100 hover:bg-gray-200 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  下一页
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminUsers;
