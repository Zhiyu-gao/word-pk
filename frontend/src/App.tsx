import { useEffect, useState } from 'react';
import { GameProvider, useGame } from './context/GameContext';
import Header from './components/Header';
import Home from './pages/Home';
import Battle from './pages/Battle';
import Study from './pages/Study';
import Ranking from './pages/Ranking';
import Auth from './pages/Auth';
import Profile from './pages/Profile';
import AdminUsers from './pages/AdminUsers';
import DuelBattle from './pages/DuelBattle';
import AIBattle from './pages/AIBattle';
import Ranked from './pages/Ranked';
import ChallengeAI from './pages/ChallengeAI';
import VocabTest from './pages/VocabTest';
import AIChallenge from './pages/AIChallenge';
import Mistakes from './pages/Mistakes';
import VocabBooks from './pages/VocabBooks';
import Rewards from './pages/Rewards';
import MessageBoard from './pages/MessageBoard';
import { CheckCircle } from 'lucide-react';

type PageType = 'home' | 'battle' | 'duel-battle' | 'ai-battle' | 'ai-challenge' | 'ranked' | 'challenge-ai' | 'vocab-test' | 'mistakes' | 'study' | 'vocab-books' | 'rewards' | 'message-board' | 'ranking' | 'login' | 'profile' | 'admin-users';

function AppContent() {
  const [currentPage, setCurrentPage] = useState<PageType>('home');
  const { user, notification, setNotification, setUser } = useGame();

  const userId = user?.id;

  useEffect(() => {
    const handleAuthExpired = () => {
      setUser(null);
      setNotification('登录已过期，请重新登录');
      setCurrentPage('login');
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
    setCurrentPage(page as PageType);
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
    <div className={showHeader ? 'min-h-screen pb-[66px] md:pb-0' : 'min-h-screen'}>
      {showHeader && <Header currentPage={currentPage} onNavigate={handleNavigate} />}
      {renderPage()}
      {notification && (
        <div className="fixed bottom-20 md:bottom-6 left-1/2 transform -translate-x-1/2 bg-green-500 text-white px-5 py-2.5 rounded-full shadow-lg flex items-center gap-2 z-[70] text-sm md:text-base">
          <CheckCircle size={18} />
          {notification}
        </div>
      )}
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
