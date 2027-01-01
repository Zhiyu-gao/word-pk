import React, { useEffect, useRef, useState } from 'react';
import {
  User,
  Trophy,
  Home,
  BookOpen,
  UserCircle,
  LogOut,
  Shield,
  Library,
  Gift,
  MessageCircle,
  Swords,
  Bot,
  Gauge,
  NotebookPen,
  LayoutGrid,
  X,
} from 'lucide-react';
import { useGame } from '../context/GameContext';

interface HeaderProps {
  currentPage: string;
  onNavigate: (page: string) => void;
}

const Header: React.FC<HeaderProps> = ({ currentPage, onNavigate }) => {
  const { user, logout } = useGame();
  const [showMore, setShowMore] = useState(false);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const moreDialogRef = useRef<HTMLDivElement>(null);
  const closeMoreButtonRef = useRef<HTMLButtonElement>(null);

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

  // 移动端底部主入口：四个高频玩法 + 全部功能
  const mobilePrimary = navItems.slice(0, 4);
  const isAdmin = user?.role === 'admin';
  const moreActive = showMore || !mobilePrimary.some(item => item.id === currentPage);

  useEffect(() => {
    if (!showMore) return;
    const fallbackButton = moreButtonRef.current;
    closeMoreButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowMore(false);
        return;
      }
      if (event.key !== 'Tab') return;
      const dialog = moreDialogRef.current;
      if (!dialog) return;
      const focusable = dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
      fallbackButton?.focus();
    };
  }, [showMore]);

  const handleNavigate = (page: string) => {
    setShowMore(false);
    onNavigate(page);
  };

  return (
    <>
      {/* 桌面端：宽屏单行导航，窄桌面两行兜底 */}
      <header className="hidden md:block bg-white/90 backdrop-blur-md border-b border-white/60 shadow-[0_4px_20px_-8px_rgba(30,27,75,0.18)] sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4">
          <div className="flex items-center justify-between gap-3 py-2.5 xl:py-2">
            <button
              onClick={() => handleNavigate('home')}
              className="flex shrink-0 items-center gap-2 text-lg font-bold text-primary-600 hover:text-primary-700 transition-colors whitespace-nowrap"
            >
              <span className="text-2xl" aria-hidden="true">🎮</span>
              <span>单词大作战</span>
            </button>

            <nav aria-label="主导航" className="hidden xl:flex flex-1 min-w-0 items-center justify-center gap-0.5">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  onClick={() => handleNavigate(item.id)}
                  title={item.label}
                  aria-current={currentPage === item.id ? 'page' : undefined}
                  className={`flex items-center gap-1 px-2 py-1.5 rounded-lg text-[13px] transition-colors whitespace-nowrap ${
                    currentPage === item.id
                      ? 'bg-primary-50 text-primary-700 font-semibold'
                      : 'text-gray-600 font-medium hover:bg-gray-100 hover:text-gray-900'
                  }`}
                >
                  <item.icon size={16} className="shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              ))}
              {isAdmin && (
                <button
                  onClick={() => handleNavigate('admin-users')}
                  title="用户管理"
                  aria-current={currentPage === 'admin-users' ? 'page' : undefined}
                  className={`flex items-center gap-1 px-2 py-1.5 rounded-lg text-[13px] transition-colors whitespace-nowrap ${
                    currentPage === 'admin-users'
                      ? 'bg-yellow-50 text-yellow-700 font-semibold'
                      : 'text-yellow-600 font-medium hover:bg-yellow-50'
                  }`}
                >
                  <Shield size={16} className="shrink-0" aria-hidden="true" />
                  <span>用户管理</span>
                </button>
              )}
            </nav>

            <div className="flex shrink-0 items-center gap-1.5">
              {user ? (
                <>
                  <button
                    onClick={() => handleNavigate('profile')}
                    className="flex items-center gap-1.5 text-gray-600 hover:text-primary-600 transition-colors whitespace-nowrap"
                  >
                    <UserCircle size={22} aria-hidden="true" />
                    <span className="max-w-24 truncate text-sm font-medium">{user.nickname}</span>
                  </button>
                  <button
                    onClick={logout}
                    className="w-9 h-9 flex items-center justify-center text-gray-500 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                    title="退出登录"
                    aria-label="退出登录"
                  >
                    <LogOut size={18} aria-hidden="true" />
                  </button>
                </>
              ) : (
                <button
                  onClick={() => handleNavigate('login')}
                  className="flex items-center gap-1.5 px-4 py-2 bg-primary-600 text-white text-sm rounded-lg hover:bg-primary-700 transition-colors shadow-sm"
                >
                  <User size={17} />
                  <span className="font-medium">登录</span>
                </button>
              )}
            </div>
          </div>

          <nav aria-label="主导航" className="xl:hidden pb-2.5 flex flex-wrap items-center justify-center gap-1">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => handleNavigate(item.id)}
                title={item.label}
                aria-current={currentPage === item.id ? 'page' : undefined}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[13px] transition-colors whitespace-nowrap ${
                  currentPage === item.id
                    ? 'bg-primary-50 text-primary-700 font-semibold'
                    : 'text-gray-600 font-medium hover:bg-gray-100 hover:text-gray-900'
                }`}
              >
                <item.icon size={16} className="shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            ))}
            {isAdmin && (
              <button
                onClick={() => handleNavigate('admin-users')}
                title="用户管理"
                aria-current={currentPage === 'admin-users' ? 'page' : undefined}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[13px] transition-colors whitespace-nowrap ${
                  currentPage === 'admin-users'
                    ? 'bg-yellow-50 text-yellow-700 font-semibold'
                    : 'text-yellow-600 font-medium hover:bg-yellow-50'
                }`}
              >
                <Shield size={16} className="shrink-0" aria-hidden="true" />
                <span>用户管理</span>
              </button>
            )}
          </nav>
        </div>
      </header>

      {/* 移动端：精简顶部栏 */}
      <header className="md:hidden sticky top-0 z-50 bg-white/95 backdrop-blur-sm shadow-sm">
        <div className="h-12 px-3 flex items-center justify-between gap-2">
          <button
            onClick={() => handleNavigate('home')}
            className="flex min-w-0 items-center gap-1.5 text-base font-bold text-primary-600"
          >
            <span className="text-xl leading-none" aria-hidden="true">🎮</span>
            <span className="truncate">单词大作战</span>
          </button>

          <div className="flex shrink-0 items-center gap-1.5">
            {user ? (
              <>
                <button
                  onClick={() => handleNavigate('profile')}
                  className="flex items-center gap-1 text-gray-700 text-sm max-w-28"
                >
                  <div className="w-7 h-7 rounded-full bg-primary-500 text-white flex items-center justify-center text-xs font-bold">
                    {user.nickname[0]?.toUpperCase()}
                  </div>
                  <span className="truncate font-medium">{user.nickname}</span>
                </button>
                <button
                  onClick={logout}
                  className="w-11 h-11 flex items-center justify-center text-gray-500 hover:text-red-500 rounded-lg"
                  title="退出登录"
                  aria-label="退出登录"
                >
                  <LogOut size={18} />
                </button>
              </>
            ) : (
              <button
                onClick={() => handleNavigate('login')}
                className="flex items-center justify-center gap-1 min-h-11 px-3.5 bg-primary-500 text-white text-sm font-medium rounded-lg active:scale-95 transition-transform"
              >
                <User size={15} />
                登录
              </button>
            )}
          </div>
        </div>
      </header>

      {/* 移动端：底部固定导航 */}
      <nav aria-label="底部导航" className="md:hidden fixed bottom-0 inset-x-0 z-50 bg-white/95 backdrop-blur border-t border-gray-200 shadow-[0_-4px_16px_rgba(15,23,42,0.08)] pb-[env(safe-area-inset-bottom)]">
        <div className="grid grid-cols-5 h-[58px]">
          {mobilePrimary.map((item) => {
            const active = currentPage === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleNavigate(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-0.5 min-h-11 ${
                  active ? 'text-primary-600' : 'text-gray-500 active:text-primary-500'
                }`}
              >
                <item.icon size={21} strokeWidth={active ? 2.4 : 1.9} aria-hidden="true" />
                <span className={`text-[11px] ${active ? 'font-bold' : 'font-medium'}`}>{item.label}</span>
              </button>
            );
          })}
          <button
            ref={moreButtonRef}
            onClick={() => setShowMore(true)}
            aria-label="打开全部功能"
            aria-expanded={showMore}
            aria-haspopup="dialog"
            aria-controls="mobile-more-menu"
            className={`flex flex-col items-center justify-center gap-0.5 min-h-11 ${
              moreActive ? 'text-primary-600' : 'text-gray-500'
            }`}
          >
            <LayoutGrid size={21} strokeWidth={moreActive ? 2.4 : 1.9} aria-hidden="true" />
            <span className={`text-[11px] ${moreActive ? 'font-bold' : 'font-medium'}`}>全部</span>
          </button>
        </div>
      </nav>

      {/* 移动端：全部功能网格，一次展示不横向滑动 */}
      {showMore && (
        <div
          className="md:hidden fixed inset-0 z-[60] bg-black/40 flex items-end overscroll-contain"
          onClick={() => setShowMore(false)}
        >
          <div
            ref={moreDialogRef}
            id="mobile-more-menu"
            role="dialog"
            aria-modal="true"
            aria-label="全部功能"
            className="w-full bg-white rounded-t-2xl p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-bold text-gray-800">全部功能</h3>
              <button
                ref={closeMoreButtonRef}
                onClick={() => setShowMore(false)}
                className="w-11 h-11 flex items-center justify-center rounded-full bg-gray-100 text-gray-600 hover:bg-gray-200"
                aria-label="关闭菜单"
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {navItems.map((item) => {
                const active = currentPage === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => handleNavigate(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex flex-col items-center justify-center gap-1.5 py-3 rounded-xl border text-center transition-colors ${
                      active
                        ? 'border-primary-300 bg-primary-50 text-primary-700'
                        : 'border-gray-100 bg-gray-50 text-gray-700 active:bg-gray-100'
                    }`}
                  >
                    <item.icon size={22} aria-hidden="true" />
                    <span className="text-xs font-medium leading-tight">{item.label}</span>
                  </button>
                );
              })}
              {isAdmin && (
                <button
                  onClick={() => handleNavigate('admin-users')}
                  aria-current={currentPage === 'admin-users' ? 'page' : undefined}
                  className={`flex flex-col items-center justify-center gap-1.5 py-3 rounded-xl border text-center ${
                    currentPage === 'admin-users'
                      ? 'border-yellow-300 bg-yellow-50 text-yellow-700'
                      : 'border-gray-100 bg-gray-50 text-yellow-600'
                  }`}
                >
                  <Shield size={22} aria-hidden="true" />
                  <span className="text-xs font-medium leading-tight">用户管理</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default Header;
