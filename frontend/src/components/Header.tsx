import React from 'react';
import { User, Trophy, Home, BookOpen, UserCircle, LogOut, Shield } from 'lucide-react';
import { useGame } from '../context/GameContext';

interface HeaderProps {
  currentPage: string;
  onNavigate: (page: string) => void;
}

const Header: React.FC<HeaderProps> = ({ currentPage, onNavigate }) => {
  const { user, logout } = useGame();

  const navItems = [
    { id: 'home', icon: Home, label: '首页' },
    { id: 'study', icon: BookOpen, label: '学习' },
    { id: 'ranking', icon: Trophy, label: '排行榜' },
  ];

  // 检查是否是管理员
  const isAdmin = user?.role === 'admin';

  return (
    <header className="bg-white/95 backdrop-blur-sm shadow-lg sticky top-0 z-50">
      <div className="max-w-4xl mx-auto px-4 py-3">
        <div className="flex items-center justify-between">
          <button
            onClick={() => onNavigate('home')}
            className="flex items-center gap-2 text-xl font-bold text-primary-600 hover:text-primary-700 transition-colors"
          >
            <span className="text-2xl">🎮</span>
            <span>单词大作战</span>
          </button>

          <nav className="hidden md:flex items-center gap-1">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => onNavigate(item.id)}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-all duration-200 ${
                  currentPage === item.id
                    ? 'bg-primary-100 text-primary-700'
                    : 'text-gray-600 hover:bg-gray-100'
                }`}
              >
                <item.icon size={20} />
                <span className="font-medium">{item.label}</span>
              </button>
            ))}
            {isAdmin && (
              <button
                onClick={() => onNavigate('admin-users')}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-all duration-200 ${
                  currentPage === 'admin-users'
                    ? 'bg-yellow-100 text-yellow-700'
                    : 'text-yellow-600 hover:bg-yellow-50'
                }`}
              >
                <Shield size={20} />
                <span className="font-medium">用户管理</span>
              </button>
            )}
          </nav>

          <div className="flex items-center gap-3">
            {user ? (
              <>
                <div className="flex items-center gap-2">
                  {isAdmin && (
                    <button
                      onClick={() => onNavigate('admin-users')}
                      className="flex md:hidden items-center gap-1 text-yellow-600 hover:text-yellow-700 transition-colors"
                      title="用户管理"
                    >
                      <Shield size={24} />
                    </button>
                  )}
                  <button
                    onClick={() => onNavigate('profile')}
                    className="flex items-center gap-2 text-gray-600 hover:text-primary-600 transition-colors"
                  >
                    <UserCircle size={28} />
                    <span className="hidden sm:inline font-medium">{user.nickname}</span>
                  </button>
                </div>
                <button
                  onClick={logout}
                  className="p-2 text-gray-500 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all"
                  title="退出登录"
                >
                  <LogOut size={20} />
                </button>
              </>
            ) : (
              <button
                onClick={() => onNavigate('login')}
                className="flex items-center gap-2 px-4 py-2 bg-primary-500 text-white rounded-lg hover:bg-primary-600 transition-colors"
              >
                <User size={18} />
                <span className="font-medium">登录</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};

export default Header;