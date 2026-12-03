import React, { useState } from 'react';
import { ShieldAlert, HeartPulse, ArrowRight, Lock, Mail, User, Globe } from 'lucide-react';
import { apiRequest, setAuthToken } from '../api/client';
import type { UserSessionInfo } from '../lib/types';

interface AuthScreenProps {
  onAuthenticated: (user: UserSessionInfo) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

export function AuthScreen({ onAuthenticated, theme, onToggleTheme }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<'patient' | 'caregiver' | 'family' | 'doctor'>('patient');
  const [preferredLanguage, setPreferredLanguage] = useState<'en' | 'kn' | 'hi'>('en');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setLoading(true);

    try {
      if (mode === 'reset') {
        const res = await apiRequest<{ ok: boolean; message: string }>('/api/auth/reset-request', {
          method: 'POST',
          body: JSON.stringify({ email }),
        });
        setInfoMessage(res.message);
      } else if (mode === 'register') {
        const res = await apiRequest<{ token: string; user: UserSessionInfo }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ email, password, fullName, role, preferredLanguage }),
        });
        setAuthToken(res.token);
        onAuthenticated(res.user);
      } else {
        const res = await apiRequest<{ token: string; user: UserSessionInfo }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        setAuthToken(res.token);
        onAuthenticated(res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication request failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F5F2EA] dark:bg-[#0D1B1A] text-[#344442] dark:text-[#E8EFED] flex flex-col">
      <header className="flex items-center justify-between gap-8 px-6 md:px-10 py-4 border-b border-[#344442]/10 dark:border-[#24423E]">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <div className="w-8 h-8 rounded-lg bg-[#123C3A] text-white flex items-center justify-center">
            <HeartPulse className="w-4 h-4" />
          </div>
          <span className="font-display text-lg font-bold tracking-tight text-[#123C3A] dark:text-[#DCECE5]">
            PULSEORA
          </span>
        </div>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#788783] dark:text-[#96ACA8]">
          <span className="whitespace-nowrap shrink-0">SHAKTI Safety</span>
          <span className="whitespace-nowrap shrink-0">AI Companion</span>
          <span className="whitespace-nowrap shrink-0">Smartwatch</span>
          <span className="whitespace-nowrap shrink-0">Care Network</span>
        </nav>

        <button
          type="button"
          onClick={onToggleTheme}
          className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[#344442]/15 dark:border-[#24423E] bg-white dark:bg-[#132624] hover:bg-[#DCECE5]/40 dark:hover:bg-[#19312E] transition-colors whitespace-nowrap shrink-0"
        >
          {theme === 'dark' ? 'Light Theme' : 'Dark Theme'}
        </button>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-8 md:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <section className="lg:col-span-6 relative rounded-2xl overflow-hidden border border-[#344442]/10 dark:border-[#24423E] bg-[#123C3A] text-white flex flex-col justify-between min-h-[380px]">
          {!imgFailed ? (
            <img
              src="/src/assets/images/pulseora_auth_sanctuary_1796266781172.jpg"
              alt="PULSEORA smartwatch and calm healthcare still life"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="absolute inset-0 w-full h-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-[#123C3A] via-[#1C4E4B] to-[#243B53]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0D1B1A]/90 via-[#123C3A]/50 to-[#0D1B1A]/65" />

          <div className="relative z-10 p-8">
            <p className="text-xs font-medium tracking-wide text-[#DCECE5]">
              Healthcare · Smartwatch · Emergency Safety
            </p>
          </div>

          <div className="relative z-10 p-8 space-y-4">
            <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-balance text-white">
              Connected personal health and rapid emergency response.
            </h1>
            <p className="text-sm text-[#DCECE5] leading-relaxed max-w-md">
              Manage trusted emergency contacts in SHAKTI, coordinate medicines for elders, track CycleSense estimates, and speak with your multilingual Gemini companion in Kannada, English, or Hindi.
            </p>
            <div className="pt-2 flex flex-wrap gap-x-6 gap-y-2 text-xs text-[#DCECE5]/90 border-t border-white/15">
              <span>Server-verified authentication</span>
              <span aria-hidden="true">·</span>
              <span>Real provider status tracking</span>
              <span aria-hidden="true">·</span>
              <span>Private record isolation</span>
            </div>
          </div>
        </section>

        <section className="lg:col-span-6 bg-white dark:bg-[#132624] rounded-2xl border border-[#344442]/10 dark:border-[#24423E] p-6 sm:p-8 flex flex-col justify-center">
          <div className="flex items-center gap-1 p-1 bg-[#F5F2EA] dark:bg-[#0D1B1A] rounded-lg mb-6 w-fit">
            <button
              type="button"
              onClick={() => { setMode('login'); setError(null); setInfoMessage(null); }}
              className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                mode === 'login'
                  ? 'bg-[#123C3A] text-white'
                  : 'text-[#788783] dark:text-[#96ACA8] hover:text-[#344442] dark:hover:text-white'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => { setMode('register'); setError(null); setInfoMessage(null); }}
              className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                mode === 'register'
                  ? 'bg-[#123C3A] text-white'
                  : 'text-[#788783] dark:text-[#96ACA8] hover:text-[#344442] dark:hover:text-white'
              }`}
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => { setMode('reset'); setError(null); setInfoMessage(null); }}
              className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                mode === 'reset'
                  ? 'bg-[#123C3A] text-white'
                  : 'text-[#788783] dark:text-[#96ACA8] hover:text-[#344442] dark:hover:text-white'
              }`}
            >
              Reset Password
            </button>
          </div>

          <h2 className="font-display text-2xl font-semibold text-[#123C3A] dark:text-[#DCECE5] mb-1">
            {mode === 'login'
              ? 'Sign in to PULSEORA'
              : mode === 'register'
                ? 'Create your private health account'
                : 'Request password reset'}
          </h2>
          <p className="text-sm text-[#788783] dark:text-[#96ACA8] mb-6">
            {mode === 'login'
              ? 'Access your encrypted health records, SHAKTI emergency system, and AI companion.'
              : mode === 'register'
                ? 'Your health data is isolated to your account unless you grant explicit permission.'
                : 'Enter the email address registered with your PULSEORA account.'}
          </p>

          {error && (
            <div role="alert" className="mb-4 p-3.5 rounded-lg bg-[#D97770]/15 border border-[#D97770]/40 text-sm text-[#9E352E] dark:text-[#F4B4AF]">
              {error}
            </div>
          )}

          {infoMessage && (
            <div role="status" className="mb-4 p-3.5 rounded-lg bg-[#DCECE5]/60 dark:bg-[#19312E] border border-[#123C3A]/20 text-sm text-[#123C3A] dark:text-[#DCECE5]">
              {infoMessage}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label htmlFor="auth-fullname" className="block text-xs font-semibold text-[#344442] dark:text-[#DCECE5] mb-1.5">
                  Full Name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#788783] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-fullname"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Ananya Rao"
                    className="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A] focus:outline-none focus:ring-2 focus:ring-[#123C3A]"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-semibold text-[#344442] dark:text-[#DCECE5] mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#788783] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A] focus:outline-none focus:ring-2 focus:ring-[#123C3A]"
                />
              </div>
            </div>

            {mode !== 'reset' && (
              <div>
                <label htmlFor="auth-password" className="block text-xs font-semibold text-[#344442] dark:text-[#DCECE5] mb-1.5">
                  Password {mode === 'register' && <span className="font-normal text-[#788783]">(minimum 8 characters)</span>}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#788783] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={mode === 'register' ? 8 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A] focus:outline-none focus:ring-2 focus:ring-[#123C3A]"
                  />
                </div>
              </div>
            )}

            {mode === 'register' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="auth-role" className="block text-xs font-semibold text-[#344442] dark:text-[#DCECE5] mb-1.5">
                    Account Role
                  </label>
                  <select
                    id="auth-role"
                    value={role}
                    onChange={(e) => setRole(e.target.value as 'patient' | 'caregiver' | 'family' | 'doctor')}
                    className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A] focus:outline-none focus:ring-2 focus:ring-[#123C3A]"
                  >
                    <option value="patient">Patient / Personal User</option>
                    <option value="caregiver">Caregiver</option>
                    <option value="family">Family Member</option>
                    <option value="doctor">Doctor</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="auth-language" className="block text-xs font-semibold text-[#344442] dark:text-[#DCECE5] mb-1.5">
                    Preferred Language
                  </label>
                  <div className="relative">
                    <Globe className="w-4 h-4 text-[#788783] absolute left-3 top-1/2 -translate-y-1/2" />
                    <select
                      id="auth-language"
                      value={preferredLanguage}
                      onChange={(e) => setPreferredLanguage(e.target.value as 'en' | 'kn' | 'hi')}
                      className="w-full pl-9 pr-3 py-2.5 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A] focus:outline-none focus:ring-2 focus:ring-[#123C3A]"
                    >
                      <option value="en">English</option>
                      <option value="kn">Kannada (ಕನ್ನಡ)</option>
                      <option value="hi">Hindi (हिन्दी)</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-4 rounded-lg bg-[#123C3A] hover:bg-[#194E4B] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
            >
              <span>
                {loading
                  ? 'Please wait...'
                  : mode === 'login'
                    ? 'Sign In'
                    : mode === 'register'
                      ? 'Create Account'
                      : 'Request Password Reset'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-[#344442]/10 dark:border-[#24423E] flex items-start gap-2.5 text-xs text-[#788783] dark:text-[#96ACA8]">
            <ShieldAlert className="w-4 h-4 text-[#D97770] shrink-0 mt-0.5" />
            <p>
              PULSEORA operates on real user data only. No pre-filled fake readings or simulated provider deliveries are generated.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
