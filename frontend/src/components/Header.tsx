import React from 'react';
import { User, Trophy, Home, BookOpen, UserCircle, LogOut, Shield, Library, Gift, MessageCircle, Swords, Bot, Gauge, NotebookPen } from 'lucide-react';
import { useGame } from '../context/GameContext';

interface HeaderProps {
  currentPage: string;
  onNavigate: (page: string) => void;
}

const Header: React.FC<HeaderProps> = ({ currentPage, onNavigate }) => {
  const { user, logout } = useGame();

  const navItems = [
    { id: 'home', icon: Home, label: '首页' },
    { id: 'ranked', icon: Swords, label: '排位赛' },
    { id: 'challenge-ai', icon: Bot, label: '挑战 AI' },
    { id: 'ai-challenge', icon: Trophy, label: '单词闯关' },
    { id: 'vocab-test', icon: Gauge, label: '词汇量测试' },
    { id: 'mistakes', icon: NotebookPen, label: '错题本' },
    { id: 'study', icon: BookOpen, label: '学习' },
    { id: 'vocab-books', icon: Library, label: '词汇本' },
    { id: 'rewards', icon: Gift, label: '兑奖' },
    { id: 'message-board', icon: MessageCircle, label: '留言' },
    { id: 'ranking', icon: Trophy, label: '排行榜' },
  ];

  // 检查是否是管理员
  const isAdmin = user?.role === 'admin';

  return (
    <header className="bg-white/95 backdrop-blur-sm shadow-lg sticky top-0 z-50">
      <div className="max-w-6xl mx-auto px-3 sm:px-4 py-2.5">
        {/* 第一行：品牌 + 账号 */}
        <div className="flex items-center justify-between gap-3">
          <button
            onClick={() => onNavigate('home')}
            className="flex shrink-0 items-center gap-2 text-lg sm:text-xl font-bold text-primary-600 hover:text-primary-700 transition-colors whitespace-nowrap"
          >
            <span className="text-2xl">🎮</span>
            <span className="hidden sm:inline">单词大作战</span>
          </button>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            {user ? (
              <>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => onNavigate('profile')}
                    className="flex items-center gap-2 text-gray-600 hover:text-primary-600 transition-colors whitespace-nowrap"
                  >
                    <UserCircle size={26} />
                    <span className="hidden sm:inline max-w-24 xl:max-w-32 truncate font-medium">{user.nickname}</span>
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

        {/* 第二行：全部菜单一次铺开，空间不够就换行，不做横向滚动 */}
        <nav className="mt-2 flex flex-wrap items-center justify-center gap-1 sm:gap-1.5">
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              title={item.label}
              className={`flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-lg text-[13px] sm:text-sm transition-all duration-200 whitespace-nowrap ${
                currentPage === item.id
                  ? 'bg-primary-100 text-primary-700'
                  : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              <item.icon size={17} className="shrink-0" />
              <span className="font-medium">{item.label}</span>
            </button>
          ))}
          {isAdmin && (
            <button
              onClick={() => onNavigate('admin-users')}
              title="用户管理"
              className={`flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-lg text-[13px] sm:text-sm transition-all duration-200 whitespace-nowrap ${
                currentPage === 'admin-users'
                  ? 'bg-yellow-100 text-yellow-700'
                  : 'text-yellow-600 hover:bg-yellow-50'
              }`}
            >
              <Shield size={17} className="shrink-0" />
              <span className="font-medium">用户管理</span>
            </button>
          )}
        </nav>
      </div>
    </header>
  );
};

export default Header;
