import React, { createContext, useContext, useState, useCallback, type ReactNode } from 'react';
import type { User, GameWord } from '../types';

interface GameContextType {
  user: User | null;
  setUser: (user: User | null) => void;
  currentGameId: string | null;
  setCurrentGameId: (gameId: string | null) => void;
  currentWord: GameWord | null;
  setCurrentWord: (word: GameWord | null) => void;
  score: number;
  setScore: (score: number) => void;
  combo: number;
  setCombo: (combo: number) => void;
  currentIndex: number;
  setCurrentIndex: (index: number) => void;
  totalWords: number;
  setTotalWords: (total: number) => void;
  selectedLevel: number | null;
  setSelectedLevel: (level: number | null) => void;
  correctCount: number;
  setCorrectCount: (count: number) => void;
  notification: string | null;
  setNotification: (message: string) => void;
  logout: () => void;
}

const GameContext = createContext<GameContextType | undefined>(undefined);

export const GameProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUserState] = useState<User | null>(() => {
    const saved = sessionStorage.getItem('user');
    return saved ? JSON.parse(saved) : null;
  });

  const [currentGameId, setCurrentGameId] = useState<string | null>(null);
  const [currentWord, setCurrentWord] = useState<GameWord | null>(null);
  const [score, setScoreState] = useState(0);
  const [combo, setComboState] = useState(0);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [totalWords, setTotalWords] = useState(0);
  const [selectedLevel, setSelectedLevel] = useState<number | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [notification, setNotificationState] = useState<string | null>(null);

  const setUser = useCallback((newUser: User | null) => {
    setUserState(newUser);
    if (newUser) {
      sessionStorage.setItem('user', JSON.stringify(newUser));
    } else {
      sessionStorage.removeItem('user');
      sessionStorage.removeItem('token');
    }
  }, []);

  const setScore = useCallback((newScore: number) => {
    setScoreState(newScore);
  }, []);

  const setCombo = useCallback((newCombo: number) => {
    setComboState(newCombo);
  }, []);

  const setNotification = useCallback((message: string) => {
    setNotificationState(message);
    setTimeout(() => {
      setNotificationState(null);
    }, 3000);
  }, []);

  const logout = useCallback(() => {
    setUser(null);
    setCurrentGameId(null);
    setCurrentWord(null);
    setScoreState(0);
    setComboState(0);
    setCurrentIndex(0);
    setTotalWords(0);
    setSelectedLevel(null);
    setCorrectCount(0);
  }, [setUser]);

  return (
    <GameContext.Provider
      value={{
        user,
        setUser,
        currentGameId,
        setCurrentGameId,
        currentWord,
        setCurrentWord,
        score: score,
        setScore,
        combo: combo,
        setCombo,
        currentIndex,
        setCurrentIndex,
        totalWords,
        setTotalWords,
        selectedLevel,
        setSelectedLevel,
        correctCount,
        setCorrectCount,
        notification,
        setNotification,
        logout,
      }}
    >
      {children}
    </GameContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components -- provider and its typed accessor form one module
export const useGame = (): GameContextType => {
  const context = useContext(GameContext);
  if (context === undefined) {
    throw new Error('useGame must be used within a GameProvider');
  }
  return context;
};
