import React, { useState, useEffect } from 'react';
import { ArrowLeft, Users, Clock, Globe, Shield, Crown, Search } from 'lucide-react';
import { useGame } from '../context/GameContext';
import { adminApi } from '../services/api';
import type { UserWithLoginInfo } from '../services/api';

interface AdminUsersProps {
  onNavigate: (page: string) => void;
}

const AdminUsers: React.FC<AdminUsersProps> = ({ onNavigate }) => {
  const { user, setNotification } = useGame();
  const [users, setUsers] = useState<UserWithLoginInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [limit] = useState(20);
  const [selectedRole, setSelectedRole] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');

  // 检查是否是管理员
  const isAdmin = user?.role === 'admin';

  useEffect(() => {
    if (!isAdmin) {
      return;
    }
    fetchUsers();
  }, [isAdmin, page, selectedRole]);

  const fetchUsers = async () => {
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
      }
    } catch (error) {
      console.error('Failed to fetch users:', error);
    } finally {
      setLoading(false);
    }
  };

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
    user.email.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return '-';
    return new Date(dateStr).toLocaleString('zh-CN');
  };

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
    <div className="min-h-screen py-8 px-4">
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
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={20} />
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

        {loading ? (
          <div className="card text-center py-12">
            <div className="animate-spin text-primary-500 mx-auto mb-4" style={{ fontSize: '48px' }}>
              ⏳
            </div>
            <p className="text-gray-500">加载中...</p>
          </div>
        ) : (
          <div className="card overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-gray-200">
                  <th className="text-left py-3 px-4 font-semibold text-gray-700">用户信息</th>
                  <th className="text-left py-3 px-4 font-semibold text-gray-700">角色</th>
                  <th className="text-left py-3 px-4 font-semibold text-gray-700">最后登录IP</th>
                  <th className="text-left py-3 px-4 font-semibold text-gray-700">最后登录时间</th>
                  <th className="text-left py-3 px-4 font-semibold text-gray-700">积分</th>
                  <th className="text-left py-3 px-4 font-semibold text-gray-700">胜率</th>
                  <th className="text-left py-3 px-4 font-semibold text-gray-700">注册时间</th>
                  <th className="text-left py-3 px-4 font-semibold text-gray-700">操作</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map(user => (
                  <tr key={user.id} className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
                    <td className="py-4 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-gradient-to-br from-primary-400 to-primary-600 rounded-full flex items-center justify-center text-white font-bold">
                          {user.nickname[0].toUpperCase()}
                        </div>
                        <div>
                          <div className="font-medium text-gray-800">{user.nickname}</div>
                          <div className="text-sm text-gray-500">{user.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-4 px-4">
                      <div className="flex items-center gap-1">
                        {user.role === 'admin' ? (
                          <Crown className="text-yellow-500" size={16} />
                        ) : (
                          <Users className="text-blue-500" size={16} />
                        )}
                        <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                          user.role === 'admin' 
                            ? 'bg-yellow-100 text-yellow-700' 
                            : 'bg-blue-100 text-blue-700'
                        }`}>
                          {user.role === 'admin' ? '管理员' : '普通用户'}
                        </span>
                      </div>
                    </td>
                    <td className="py-4 px-4 text-gray-600">
                      {user.last_login_ip || '-'}
                    </td>
                    <td className="py-4 px-4">
                      <div className="flex items-center gap-1 text-gray-600">
                        <Clock size={14} />
                        <span className="text-sm">{formatDate(user.last_login_at)}</span>
                      </div>
                    </td>
                    <td className="py-4 px-4 text-gray-800 font-medium">
                      {user.total_score}
                    </td>
                    <td className="py-4 px-4">
                      <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                        user.total_games > 0 && user.win_count / user.total_games >= 0.5
                          ? 'bg-green-100 text-green-700'
                          : 'bg-gray-100 text-gray-700'
                      }`}>
                        {user.total_games > 0
                          ? Math.round((user.win_count / user.total_games) * 100)
                          : 0}%
                      </span>
                    </td>
                    <td className="py-4 px-4">
                      <div className="flex items-center gap-1 text-gray-600">
                        <Globe size={14} />
                        <span className="text-sm">{formatDate(user.created_at)}</span>
                      </div>
                    </td>
                    <td className="py-4 px-4">
                      <select
                        value={user.role}
                        onChange={(e) => handleUpdateRole(user.id, e.target.value)}
                        className="px-2 py-1 text-sm border border-gray-200 rounded focus:outline-none focus:border-primary-500"
                      >
                        <option value="user">普通用户</option>
                        <option value="admin">管理员</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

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
