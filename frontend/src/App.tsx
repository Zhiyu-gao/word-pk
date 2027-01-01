import { lazy, Suspense, useEffect, useState } from 'react';
import { GameProvider, useGame } from './context/GameContext';
import Header from './components/Header';
import Home from './pages/Home';
import { CheckCircle } from 'lucide-react';

const Battle = lazy(() => import('./pages/Battle'));
const Study = lazy(() => import('./pages/Study'));
const Ranking = lazy(() => import('./pages/Ranking'));
const Auth = lazy(() => import('./pages/Auth'));
const Profile = lazy(() => import('./pages/Profile'));
const AdminUsers = lazy(() => import('./pages/AdminUsers'));
const DuelBattle = lazy(() => import('./pages/DuelBattle'));
const AIBattle = lazy(() => import('./pages/AIBattle'));
const Ranked = lazy(() => import('./pages/Ranked'));
const ChallengeAI = lazy(() => import('./pages/ChallengeAI'));
const VocabTest = lazy(() => import('./pages/VocabTest'));
const AIChallenge = lazy(() => import('./pages/AIChallenge'));
const Mistakes = lazy(() => import('./pages/Mistakes'));
const VocabBooks = lazy(() => import('./pages/VocabBooks'));
const Rewards = lazy(() => import('./pages/Rewards'));
const MessageBoard = lazy(() => import('./pages/MessageBoard'));

type PageType = 'home' | 'battle' | 'duel-battle' | 'ai-battle' | 'ai-challenge' | 'ranked' | 'challenge-ai' | 'vocab-test' | 'mistakes' | 'study' | 'vocab-books' | 'rewards' | 'message-board' | 'ranking' | 'login' | 'profile' | 'admin-users';

// 可写入 URL 的页面；答题中的 battle 页面依赖内存状态，刷新后回到首页更安全
const PERSISTED_PAGES = new Set<PageType>([
  'home', 'ai-challenge', 'ranked', 'challenge-ai', 'vocab-test', 'mistakes',
  'study', 'vocab-books', 'rewards', 'message-board', 'ranking', 'login',
  'profile', 'admin-users',
]);

const pageFromHash = (): PageType => {
  const hash = window.location.hash.replace(/^#\/?/, '').split('?')[0];
  return PERSISTED_PAGES.has(hash as PageType) ? (hash as PageType) : 'home';
};

const PageFallback = () => (
  <div
    className="max-w-5xl mx-auto px-3 md:px-4 py-6 min-h-[60vh]"
    role="status"
    aria-live="polite"
    aria-busy="true"
  >
    <span className="sr-only">页面加载中…</span>
    <div className="animate-pulse">
      <div className="h-8 w-44 mx-auto rounded-lg bg-white/25 mb-5" />
      <div className="card mb-4 space-y-3">
        <div className="h-5 w-32 rounded bg-gray-200" />
        <div className="h-12 rounded-xl bg-gray-100" />
        <div className="h-12 rounded-xl bg-gray-100" />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="card h-24" />
        ))}
      </div>
    </div>
  </div>
);

function AppContent() {
  const [currentPage, setCurrentPage] = useState<PageType>(() => pageFromHash());
  const { user, notification, setNotification, setUser } = useGame();

  const userId = user?.id;

  useEffect(() => {
    const handleHashChange = () => {
      setCurrentPage(pageFromHash());
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [currentPage]);

  useEffect(() => {
    const handleAuthExpired = () => {
      setUser(null);
      setNotification('登录已过期，请重新登录');
      setCurrentPage('login');
      if (window.location.hash !== '#/login') {
        window.location.hash = '#/login';
      }
    };

    window.addEventListener('auth-expired', handleAuthExpired);
    return () => window.removeEventListener('auth-expired', handleAuthExpired);
  }, [setNotification, setUser]);

  useEffect(() => {
    const token = sessionStorage.getItem('token');
    if (!userId || !token) return;

    let reconnectTimer: number | undefined;
    let manuallyClosed = false;
    let socket: WebSocket | null = null;

    const connect = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
      socket = new WebSocket(`${protocol}://${window.location.host}/ws?token=${encodeURIComponent(token)}`);

      socket.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data);
          window.dispatchEvent(new CustomEvent('wordpk-ws', { detail: message }));

          if (message.type === 'challenge_received') {
            setNotification(`${message.data.challenger_nickname} 向你发起挑战`);
          } else if (message.type === 'challenge_rejected') {
            setNotification('对方拒绝了挑战');
          } else if (message.type === 'challenge_cancelled') {
            setNotification('对方取消了挑战');
          } else if (message.type === 'duel_forfeited' && message.data.forfeiter_id !== userId) {
            setNotification('对方已退出，本场你获胜');
          }
        } catch (error) {
          console.error('Failed to parse websocket message:', error);
        }
      };

      socket.onclose = () => {
        if (!manuallyClosed && sessionStorage.getItem('token') === token) {
          reconnectTimer = window.setTimeout(connect, 2000);
        }
      };
    };

    connect();

    return () => {
      manuallyClosed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, [userId, setNotification]);

  const handleNavigate = (page: string) => {
    const nextPage = page as PageType;
    setCurrentPage(nextPage);
    if (PERSISTED_PAGES.has(nextPage)) {
      const targetHash = nextPage === 'home' ? '#/' : `#/${nextPage}`;
      if (window.location.hash !== targetHash) {
        window.location.hash = targetHash;
      }
    }
  };

  const renderPage = () => {
    switch (currentPage) {
      case 'home':
        return <Home onNavigate={handleNavigate} />;
      case 'battle':
        return <Battle onNavigate={handleNavigate} />;
      case 'duel-battle':
        return <DuelBattle onNavigate={handleNavigate} />;
      case 'ai-battle':
        return <AIBattle onNavigate={handleNavigate} />;
      case 'ai-challenge':
        return <AIChallenge onNavigate={handleNavigate} />;
      case 'ranked':
        return <Ranked onNavigate={handleNavigate} />;
      case 'challenge-ai':
        return <ChallengeAI onNavigate={handleNavigate} />;
      case 'vocab-test':
        return <VocabTest onNavigate={handleNavigate} />;
      case 'mistakes':
        return <Mistakes onNavigate={handleNavigate} />;
      case 'study':
        return <Study onNavigate={handleNavigate} />;
      case 'vocab-books':
        return <VocabBooks onNavigate={handleNavigate} />;
      case 'rewards':
        return <Rewards onNavigate={handleNavigate} />;
      case 'message-board':
        return <MessageBoard onNavigate={handleNavigate} />;
      case 'ranking':
        return <Ranking onNavigate={handleNavigate} />;
      case 'login':
        return <Auth onNavigate={handleNavigate} />;
      case 'profile':
        return <Profile onNavigate={handleNavigate} />;
      case 'admin-users':
        return <AdminUsers onNavigate={handleNavigate} />;
      default:
        return <Home onNavigate={handleNavigate} />;
    }
  };

  const showHeader = !['battle', 'duel-battle', 'ai-battle', 'login'].includes(currentPage);

  return (
    <div className={showHeader ? 'min-h-screen pb-[calc(66px+env(safe-area-inset-bottom))] md:pb-0' : 'min-h-screen'}>
      <a
        href="#main-content"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById('main-content')?.focus();
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-lg focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-gray-900 focus:shadow-lg"
      >
        跳到主要内容
      </a>
      {showHeader && <Header currentPage={currentPage} onNavigate={handleNavigate} />}
      <main id="main-content" tabIndex={-1}>
        <Suspense fallback={<PageFallback />}>
          {renderPage()}
        </Suspense>
      </main>
      <div
        role="status"
        aria-live="polite"
        className={notification ? 'fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 bg-green-600 text-white px-5 py-2.5 rounded-full shadow-lg flex items-center gap-2 z-[70] text-sm md:text-base' : 'sr-only'}
      >
        {notification && (
          <>
            <CheckCircle size={18} aria-hidden="true" />
            {notification}
          </>
        )}
      </div>
    </div>
  );
}

function App() {
  return (
    <GameProvider>
      <AppContent />
    </GameProvider>
  );
}

export default App;
