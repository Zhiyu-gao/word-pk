import React, { useState, useEffect, useCallback } from 'react';
import { Clock } from 'lucide-react';

interface TimerProps {
  initialTime: number;
  onTimeout: () => void;
  isPaused?: boolean;
}

const Timer: React.FC<TimerProps> = ({ initialTime, onTimeout, isPaused = false }) => {
  const [timeLeft, setTimeLeft] = useState(initialTime);

  useEffect(() => {
    if (isPaused) return;

    if (timeLeft <= 0) {
      onTimeout();
      return;
    }

    const timer = setInterval(() => {
      setTimeLeft((prev) => prev - 1);
    }, 1000);

    return () => clearInterval(timer);
  }, [timeLeft, onTimeout, isPaused]);

  useEffect(() => {
    setTimeLeft(initialTime);
  }, [initialTime]);

  const getColor = useCallback(() => {
    if (timeLeft > 7) return 'text-green-500';
    if (timeLeft > 3) return 'text-yellow-500';
    return 'text-red-500';
  }, [timeLeft]);

  const getAnimation = useCallback(() => {
    if (timeLeft <= 3) return 'animate-pulse-fast';
    return '';
  }, [timeLeft]);

  return (
    <div className={`flex items-center gap-2 ${getAnimation()}`}>
      <Clock size={24} className={getColor()} />
      <span className={`text-2xl font-bold ${getColor()}`}>
        {timeLeft}s
      </span>
    </div>
  );
};

export default Timer;