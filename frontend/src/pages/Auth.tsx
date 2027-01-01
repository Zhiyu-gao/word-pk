import React, { useState } from 'react';
import { User, Lock, Mail, Eye, EyeOff, ArrowLeft } from 'lucide-react';
import { useGame } from '../context/GameContext';
import { authApi } from '../services/api';
import { getErrorResponseData } from '../services/errors';

interface AuthProps {
  onNavigate: (page: string) => void;
}

type AuthMode = 'login' | 'register';

const DEMO_PASSWORD = 'Aa451145473';
const DEMO_ACCOUNTS = [
  { label: '林小满', role: '普通用户', account: '林小满' },
  { label: '陈思远', role: '普通用户', account: '陈思远' },
  { label: '演示管理员', role: '用户管理', account: '演示管理员' },
];

const Auth: React.FC<AuthProps> = ({ onNavigate }) => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('林小满');
  const [password, setPassword] = useState(DEMO_PASSWORD);
  const [nickname, setNickname] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const { setUser } = useGame();

  const quickLogin = async (account: string) => {
    setError('');
    setMode('login');
    setEmail(account);
    setPassword(DEMO_PASSWORD);
    setLoading(true);
    try {
      const response = await authApi.login({ account, password: DEMO_PASSWORD });
      if (response.success) {
        sessionStorage.setItem('token', response.data.access_token);
        setUser(response.data.user);
        onNavigate('home');
      } else {
        setError('登录失败');
      }
    } catch (err) {
      setError(getErrorResponseData(err).detail || '网络错误或服务器问题');
    } finally {
      setLoading(false);
    }
  };

  const switchMode = () => {
    setError('');
    if (mode === 'login') {
      setMode('register');
      setEmail('');
      setPassword('');
      setNickname('');
    } else {
      setMode('login');
      setEmail('林小满');
      setPassword(DEMO_PASSWORD);
      setNickname('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if ((mode === 'login' && !email) || !password) {
      setError(mode === 'login' ? '请填写账号和密码' : '请填写密码');
      return;
    }

    if (mode === 'register' && !nickname) {
      setError('请填写昵称');
      return;
    }

    setLoading(true);

    try {
      let response;
      if (mode === 'login') {
        response = await authApi.login({ account: email.trim(), password });
      } else {
        response = await authApi.register({
          ...(email.trim() ? { email: email.trim() } : {}),
          password,
          nickname: nickname.trim(),
        });
      }

      if (response.success) {
        sessionStorage.setItem('token', response.data.access_token);
        setUser(response.data.user);
        onNavigate('home');
      } else {
        setError('登录失败');
      }
    } catch (err) {
      setError(getErrorResponseData(err).detail || '网络错误或服务器问题');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center py-8 px-4">
      <div className="card max-w-md w-full animate-bounce-in">
        <button
          onClick={() => onNavigate('home')}
          className="flex items-center gap-2 text-gray-500 hover:text-gray-700 mb-4 transition-colors"
        >
          <ArrowLeft size={20} />
          <span>返回首页</span>
        </button>

        <div className="text-center mb-6">
          <div className="w-16 h-16 bg-gradient-to-br from-primary-400 to-primary-600 rounded-full flex items-center justify-center mx-auto mb-4">
            <User className="text-white" size={32} />
          </div>
          <h1 className="text-2xl font-bold text-gray-800">
            {mode === 'login' ? '欢迎回来' : '注册账号'}
          </h1>
          <p className="text-gray-500 mt-1">
            {mode === 'login' ? '请登录您的账号' : '创建一个新账号'}
          </p>
        </div>

        {mode === 'login' && (
          <div className="mb-5 p-3 rounded-xl bg-blue-50 border border-blue-100">
            <div className="text-xs text-blue-700 mb-2 leading-relaxed">
              面试演示账号（密码均为 {DEMO_PASSWORD}），已默认填入林小满，也可一键切换：
            </div>
            <div className="flex flex-wrap gap-2">
              {DEMO_ACCOUNTS.map((account) => (
                <button
                  key={account.account}
                  type="button"
                  disabled={loading}
                  onClick={() => quickLogin(account.account)}
                  className="px-3 py-1.5 text-xs rounded-lg border border-blue-200 bg-white text-blue-700 hover:bg-blue-100 disabled:opacity-50 transition-colors"
                  title={account.role}
                >
                  {account.label} · {account.role}
                </button>
              ))}
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <div>
              <label htmlFor="auth-nickname" className="block text-sm font-medium text-gray-700 mb-1">昵称</label>
              <div className="relative">
                <User className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={20} />
                <input
                  id="auth-nickname"
                  name="nickname"
                  autoComplete="nickname"
                  type="text"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder="请输入昵称"
                  className="w-full pl-10 pr-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-all"
                />
              </div>
            </div>
          )}

          <div>
            <label htmlFor="auth-account" className="block text-sm font-medium text-gray-700 mb-1">
              {mode === 'login' ? '账号/邮箱' : '邮箱（选填）'}
            </label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={20} />
              <input
                id="auth-account"
                name="account"
                autoComplete={mode === 'login' ? 'username' : 'email'}
                spellCheck={false}
                type={mode === 'login' ? 'text' : 'email'}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={mode === 'login' ? '请输入账号或邮箱' : '可不填邮箱'}
                className="w-full pl-10 pr-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-all"
              />
            </div>
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-sm font-medium text-gray-700 mb-1">密码</label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={20} />
              <input
                id="auth-password"
                name="password"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="请输入密码"
                className="w-full pl-10 pr-12 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-all"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? '隐藏密码' : '显示密码'}
                aria-pressed={showPassword}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
              >
                {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
              </button>
            </div>
          </div>

          {error && (
            <div role="alert" className="text-red-600 text-sm text-center bg-red-50 p-3 rounded-xl">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 bg-gradient-to-r from-primary-500 to-primary-600 text-white font-semibold rounded-xl hover:from-primary-600 hover:to-primary-700 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? '加载中...' : (mode === 'login' ? '登录' : '注册')}
          </button>
        </form>

        <div className="mt-6 text-center">
          <span className="text-gray-500">
            {mode === 'login' ? '还没有账号？' : '已有账号？'}
          </span>
          <button
            onClick={switchMode}
            className="ml-2 text-primary-600 font-semibold hover:text-primary-700 transition-colors"
          >
            {mode === 'login' ? '立即注册' : '立即登录'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default Auth;
