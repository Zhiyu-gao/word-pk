import { useState } from 'react';
import { GameProvider, useGame } from './context/GameContext';
import Header from './components/Header';
import Home from './pages/Home';
import Battle from './pages/Battle';
import Study from './pages/Study';
import Ranking from './pages/Ranking';
import Auth from './pages/Auth';
import Profile from './pages/Profile';
import AdminUsers from './pages/AdminUsers';
import { CheckCircle } from 'lucide-react';

type PageType = 'home' | 'battle' | 'study' | 'ranking' | 'login' | 'profile' | 'admin-users';

function AppContent() {
  const [currentPage, setCurrentPage] = useState<PageType>('home');
  const { notification } = useGame();

  const handleNavigate = (page: string) => {
    setCurrentPage(page as PageType);
  };

  const renderPage = () => {
    switch (currentPage) {
      case 'home':
        return <Home onNavigate={handleNavigate} />;
      case 'battle':
        return <Battle onNavigate={handleNavigate} />;
      case 'study':
        return <Study onNavigate={handleNavigate} />;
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

  const showHeader = !['battle', 'login'].includes(currentPage);

  return (
    <div className="min-h-screen">
      {showHeader && <Header currentPage={currentPage} onNavigate={handleNavigate} />}
      {renderPage()}
      {notification && (
        <div className="fixed bottom-6 left-1/2 transform -translate-x-1/2 bg-green-500 text-white px-6 py-3 rounded-full shadow-lg flex items-center gap-2 animate-bounce">
          <CheckCircle size={20} />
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