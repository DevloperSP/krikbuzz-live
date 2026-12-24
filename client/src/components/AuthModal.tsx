import { FormEvent, useState } from 'react';
import { X } from 'lucide-react';
import { api, ApiError } from '../api/client';
import { AuthUser } from '../types';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (token: string, user: AuthUser) => void;
}

export function AuthModal({ open, onClose, onSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res =
        mode === 'login'
          ? await api.login({ email, password })
          : await api.signup({ email, password, name });
      onSuccess(res.token, res.user);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const quickLogin = async (demoEmail: string, demoPassword: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.login({ email: demoEmail, password: demoPassword });
      onSuccess(res.token, res.user);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Demo login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-md rounded-lg border border-[#D5DBD6] bg-white p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#E6EAE7] pb-3">
          <h2 id="auth-dialog-title" className="text-lg font-bold text-[#222222]">
            {mode === 'login' ? 'Sign In to Krikbuzz Live' : 'Create Fan Account'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="rounded p-1 text-[#666666] hover:bg-[#ECEFEF] hover:text-[#222222]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-1.5 rounded bg-[#ECEFEF] p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`rounded py-1.5 text-xs font-bold ${
              mode === 'login' ? 'bg-[#009270] text-white' : 'text-[#4A4A4A]'
            }`}
          >
            Login
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError(null);
            }}
            className={`rounded py-1.5 text-xs font-bold ${
              mode === 'signup' ? 'bg-[#009270] text-white' : 'text-[#4A4A4A]'
            }`}
          >
            Sign Up (Fan)
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          {mode === 'signup' && (
            <div>
              <label htmlFor="auth-name" className="block text-xs font-semibold text-[#4A4A4A]">
                Full Name
              </label>
              <input
                id="auth-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ravendra Kumar"
                className="mt-1 w-full rounded border border-[#C8D0CB] bg-white px-3 py-2 text-sm text-[#222222] focus:border-[#009270] focus:outline-none"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-xs font-semibold text-[#4A4A4A]">
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="fan@krikbuzz.live"
              className="mt-1 w-full rounded border border-[#C8D0CB] bg-white px-3 py-2 text-sm text-[#222222] focus:border-[#009270] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-semibold text-[#4A4A4A]">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min 6 characters"
              className="mt-1 w-full rounded border border-[#C8D0CB] bg-white px-3 py-2 text-sm text-[#222222] focus:border-[#009270] focus:outline-none"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-[#D0021B]">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded bg-[#009270] py-2.5 text-sm font-bold text-white transition hover:bg-[#007a5e] disabled:opacity-50"
          >
            {loading ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Fan Account'}
          </button>
        </form>

        <div className="mt-4 border-t border-[#E6EAE7] pt-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#666666]">
            Quick Demo Logins
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => void quickLogin('fan@krikbuzz.live', 'FanPass123!')}
              className="rounded border border-[#C8D0CB] bg-[#F7F9F8] px-3 py-2 text-xs font-semibold text-[#222222] hover:border-[#009270] hover:text-[#009270]"
            >
              Demo Fan
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => void quickLogin('admin@krikbuzz.live', 'AdminPass123!')}
              className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:border-amber-500"
            >
              Demo Admin
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
