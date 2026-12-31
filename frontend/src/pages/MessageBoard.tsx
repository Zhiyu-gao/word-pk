import React, { useEffect, useState, useCallback } from 'react';
import { MessageCircle, RefreshCw, Send, Trash2, UserCircle } from 'lucide-react';
import { useGame } from '../context/GameContext';
import { boardApi } from '../services/api';
import type { BoardMessage } from '../types';
import { getErrorResponseData } from '../services/errors';

interface MessageBoardProps {
  onNavigate: (page: string) => void;
}

const MessageBoard: React.FC<MessageBoardProps> = ({ onNavigate }) => {
  const { user, setNotification } = useGame();
  const [messages, setMessages] = useState<BoardMessage[]>([]);
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [total, setTotal] = useState(0);
  const isAdmin = user?.role === 'admin';

  const loadMessages = useCallback(async () => {
    setLoading(true);
    try {
      const response = await boardApi.list({ page: 1, limit: 50 });
      if (response.success) {
        setMessages(response.data.messages);
        setTotal(response.data.total);
      }
    } catch (error) {
      setNotification(getErrorResponseData(error).detail || '加载留言失败');
    } finally {
      setLoading(false);
    }
  }, [setNotification]);

  useEffect(() => {
    loadMessages();
    const timer = window.setInterval(loadMessages, 10000);
    return () => window.clearInterval(timer);
  }, [loadMessages]);

  useEffect(() => {
    const handleWsMessage = (event: Event) => {
      const message = (event as CustomEvent).detail;
      if (message.type === 'board_message_created') {
        setMessages(current => current.some(item => item.id === message.data.id)
          ? current
          : [message.data, ...current].slice(0, 50)
        );
        setTotal(current => current + 1);
      }
      if (message.type === 'board_message_deleted') {
        setMessages(current => current.filter(item => item.id !== message.data.id));
        setTotal(current => Math.max(0, current - 1));
      }
    };

    window.addEventListener('wordpk-ws', handleWsMessage);
    return () => window.removeEventListener('wordpk-ws', handleWsMessage);
  }, []);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const text = content.trim();
    if (!user) {
      setNotification('登录后才能留言');
      onNavigate('login');
      return;
    }
    if (!text || sending) return;

    setSending(true);
    try {
      const response = await boardApi.create(text);
      if (response.success) {
        setContent('');
        setMessages(current => current.some(item => item.id === response.data.id)
          ? current
          : [response.data, ...current].slice(0, 50)
        );
        setTotal(current => current + 1);
        setNotification('留言已发布');
      }
    } catch (error) {
      setNotification(getErrorResponseData(error).detail || '发布留言失败');
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (messageId: number) => {
    if (!isAdmin) return;
    const ok = window.confirm('确定删除这条留言吗？');
    if (!ok) return;

    try {
      const response = await boardApi.delete(messageId);
      if (response.success) {
        setMessages(current => current.filter(item => item.id !== messageId));
        setTotal(current => Math.max(0, current - 1));
        setNotification('留言已删除');
      }
    } catch (error) {
      setNotification(getErrorResponseData(error).detail || '删除留言失败');
    }
  };

  return (
    <div className="min-h-screen py-3 md:py-8 px-3 md:px-4">
      <div className="max-w-3xl mx-auto">
        <div className="text-center mb-6">
          <h1 className="text-3xl font-bold text-white mb-2">留言贴</h1>
          <p className="text-white/80">大家随手说两句，学习路上热闹一点</p>
        </div>

        <div className="card mb-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div className="flex items-center gap-2">
              <MessageCircle className="text-primary-500" size={24} />
              <h2 className="text-xl font-bold text-gray-800">公共留言</h2>
              <span className="bg-primary-100 text-primary-600 text-xs px-2 py-1 rounded-full">
                {total}
              </span>
            </div>
            <button
              onClick={loadMessages}
              disabled={loading}
              className="px-3 py-2 rounded-lg text-gray-500 hover:bg-gray-100 transition-colors flex items-center gap-2"
            >
              <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
              <span className="hidden sm:inline">刷新</span>
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            <textarea
              value={content}
              onChange={(event) => setContent(event.target.value.slice(0, 500))}
              disabled={!user}
              rows={3}
              className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:outline-none focus:border-primary-500 disabled:bg-gray-50 disabled:text-gray-400 resize-none"
              placeholder={user ? '写点什么吧，最多 500 字' : '登录后可以发布留言'}
            />
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm text-gray-400">{content.length}/500</span>
              {user ? (
                <button
                  type="submit"
                  disabled={!content.trim() || sending}
                  className={`px-5 py-3 rounded-xl font-semibold flex items-center gap-2 transition-colors ${
                    content.trim() && !sending
                      ? 'bg-primary-500 text-white hover:bg-primary-600 shadow-lg'
                      : 'bg-gray-100 text-gray-400 cursor-not-allowed'
                  }`}
                >
                  <Send size={18} />
                  {sending ? '发布中...' : '发布留言'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate('login')}
                  className="btn-primary"
                >
                  去登录
                </button>
              )}
            </div>
          </form>
        </div>

        <div className="space-y-4">
          {messages.length > 0 ? messages.map((message) => (
            <div key={message.id} className="card">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-full bg-primary-100 text-primary-600 flex items-center justify-center shrink-0">
                  {message.avatar ? (
                    <img src={message.avatar} alt={message.nickname} className="w-full h-full rounded-full object-cover" />
                  ) : (
                    <UserCircle size={24} />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 mb-2">
                    <span className="font-bold text-gray-800">{message.nickname}</span>
                    {message.role === 'admin' && (
                      <span className="text-xs px-2 py-1 rounded-full bg-yellow-100 text-yellow-700">管理员</span>
                    )}
                    <span className="text-xs text-gray-400">
                      {new Date(message.created_at).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-gray-700 leading-relaxed whitespace-pre-wrap break-words">{message.content}</p>
                </div>
                {isAdmin && (
                  <button
                    onClick={() => handleDelete(message.id)}
                    className="p-2 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 transition-colors"
                    title="删除留言"
                  >
                    <Trash2 size={18} />
                  </button>
                )}
              </div>
            </div>
          )) : (
            <div className="card text-center py-10">
              <MessageCircle className="mx-auto text-primary-300 mb-3" size={52} />
              <p className="text-gray-500">{loading ? '加载中...' : '还没有留言，来当第一个发言的人。'}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default MessageBoard;
