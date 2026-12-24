import React, { useState, useEffect, useRef } from 'react';
import { Clock } from 'lucide-react';

interface TimerProps {
  initialTime: number;
  onTimeout: () => void;
  isPaused?: boolean;
}

const Timer: React.FC<TimerProps> = ({ initialTime, onTimeout, isPaused = false }) => {
  const [timeLeft, setTimeLeft] = useState(initialTime);
  const onTimeoutRef = useRef(onTimeout);

  useEffect(() => {
    onTimeoutRef.current = onTimeout;
  }, [onTimeout]);

  // 只创建一个 1 秒定时器，避免旧实现每秒销毁重建 setInterval
  useEffect(() => {
    if (isPaused) return;
    const timer = window.setInterval(() => {
      setTimeLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isPaused]);

  useEffect(() => {
    if (timeLeft === 0 && !isPaused) {
      onTimeoutRef.current();
    }
  }, [timeLeft, isPaused]);

  useEffect(() => {
    setTimeLeft(initialTime);
  }, [initialTime]);

  const color = timeLeft > 7 ? 'text-green-500' : timeLeft > 3 ? 'text-yellow-500' : 'text-red-500';
  const animation = timeLeft <= 3 ? 'animate-pulse-fast' : '';

  return (
    <div className={`flex items-center gap-2 ${animation}`}>
      <Clock size={24} className={color} />
      <span className={`text-2xl font-bold ${color}`}>
        {timeLeft}s
      </span>
    </div>
  );
};

export default Timer;