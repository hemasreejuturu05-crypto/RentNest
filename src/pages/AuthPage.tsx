import React, { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api, extractErrorMessage } from '../lib/api';
import type { UserPublic, UserRole } from '../types/rentnest';

interface AdminStatus {
  needsAdminSetup: boolean;
  hasAdminAccount: boolean;
  envPasscodeConfigured: boolean;
}

export function AuthPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { setSession } = useAuth();

  const initialRole = (searchParams.get('role') as UserRole) || 'tenant';
  const [roleTab, setRoleTab] = useState<UserRole>(
    ['tenant', 'owner', 'admin'].includes(initialRole) ? initialRole : 'tenant'
  );
  const [mode, setMode] = useState<'login' | 'register'>('login');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [password, setPassword] = useState('');
  const [passcode, setPasscode] = useState('');

  const [adminStatus, setAdminStatus] = useState<AdminStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const paramRole = searchParams.get('role') as UserRole;
    if (paramRole && ['tenant', 'owner', 'admin'].includes(paramRole)) {
      setRoleTab(paramRole);
    }
  }, [searchParams]);

  useEffect(() => {
    if (roleTab === 'admin') {
      api
        .get<AdminStatus>('/auth/admin-status')
        .then((res) => setAdminStatus(res.data))
        .catch(() => setAdminStatus(null));
    }
  }, [roleTab]);

  const redirectForRole = (role: UserRole) => {
    if (role === 'admin') navigate('/admin');
    else if (role === 'owner') navigate('/owner');
    else navigate('/');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      if (roleTab === 'admin') {
        if (adminStatus?.needsAdminSetup) {
          const res = await api.post<{ token: string; user: UserPublic }>('/auth/setup-admin', {
            name,
            email,
            password,
            passcode,
          });
          setSession(res.data.token, res.data.user);
          redirectForRole('admin');
          return;
        }

        const res = await api.post<{ token: string; user: UserPublic }>('/auth/admin-login', {
          email,
          password,
          passcode,
        });
        setSession(res.data.token, res.data.user);
        redirectForRole('admin');
        return;
      }

      if (mode === 'register') {
        const res = await api.post<{ token: string; user: UserPublic }>('/auth/register', {
          name,
          email,
          phone,
          city,
          password,
          role: roleTab,
        });
        setSession(res.data.token, res.data.user);
        redirectForRole(res.data.user.role);
      } else {
        const res = await api.post<{ token: string; user: UserPublic }>('/auth/login', {
          email,
          password,
          expectedRole: roleTab,
        });
        setSession(res.data.token, res.data.user);
        redirectForRole(res.data.user.role);
      }
    } catch (err) {
      setError(extractErrorMessage(err, 'Authentication failed.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl px-4 py-12 sm:px-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-8">
        <h1 className="font-display text-2xl font-bold text-slate-950">
          {roleTab === 'admin'
            ? adminStatus?.needsAdminSetup
              ? 'Claim Administrator Account'
              : 'Administrator Sign In'
            : mode === 'register'
              ? `Create ${roleTab === 'owner' ? 'Property Owner' : 'Tenant'} Account`
              : `${roleTab === 'owner' ? 'Property Owner' : 'Tenant'} Sign In`}
        </h1>
        <p className="mt-1.5 text-sm text-slate-600">
          Select your RentNest portal role below to continue.
        </p>

        {/* Role Selector */}
        <div className="mt-6 flex items-center gap-1 rounded-lg bg-slate-100 p-1">
          {(
            [
              { id: 'tenant', label: 'Tenant' },
              { id: 'owner', label: 'Property Owner' },
              { id: 'admin', label: 'Administrator' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setRoleTab(tab.id);
                setError('');
              }}
              className={`flex-1 rounded-md py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                roleTab === tab.id
                  ? 'bg-white text-slate-950 shadow-sm'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Sign In / Register Mode Switch for Tenant & Owner */}
        {roleTab !== 'admin' && (
          <div className="mt-5 flex border-b border-slate-200 text-sm">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`pb-2.5 pr-6 font-medium ${
                mode === 'login'
                  ? 'border-b-2 border-[#0F2922] text-[#0F2922]'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`pb-2.5 px-4 font-medium ${
                mode === 'register'
                  ? 'border-b-2 border-[#0F2922] text-[#0F2922]'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Create Account
            </button>
          </div>
        )}

        {roleTab === 'admin' && adminStatus?.needsAdminSetup && (
          <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#0F2922]" />
            <span>
              First-run setup: create the primary platform administrator credentials below. Once
              claimed, this setup form locks permanently.
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {((roleTab !== 'admin' && mode === 'register') ||
            (roleTab === 'admin' && adminStatus?.needsAdminSetup)) && (
            <div>
              <label className="block text-xs font-medium text-slate-700">Full Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Priya Sharma"
                className="mt-1 h-11 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0F2922] focus:outline-none"
              />
            </div>
          )}

          {!(roleTab === 'admin' && adminStatus?.envPasscodeConfigured) && (
            <div>
              <label className="block text-xs font-medium text-slate-700">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1 h-11 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0F2922] focus:outline-none"
              />
            </div>
          )}

          {roleTab !== 'admin' && mode === 'register' && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">Phone Number</label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98..."
                  className="mt-1 h-11 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0F2922] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">City</label>
                <input
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Bengaluru"
                  className="mt-1 h-11 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0F2922] focus:outline-none"
                />
              </div>
            </div>
          )}

          {roleTab === 'admin' && adminStatus?.envPasscodeConfigured ? (
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Server Administrator Passcode
              </label>
              <input
                type="password"
                required
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Enter configured ADMIN_PASSCODE"
                className="mt-1 h-11 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0F2922] focus:outline-none"
              />
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-slate-700">Password</label>
              <input
                type="password"
                required
                minLength={roleTab === 'admin' && adminStatus?.needsAdminSetup ? 8 : 6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  roleTab === 'admin' && adminStatus?.needsAdminSetup
                    ? 'Minimum 8 characters'
                    : 'Enter your password'
                }
                className="mt-1 h-11 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#0F2922] focus:outline-none"
              />
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="h-11 w-full rounded-lg bg-[#0F2922] px-4 text-sm font-medium text-white transition-colors hover:bg-[#173d33] disabled:opacity-60"
          >
            {loading
              ? 'Authenticating...'
              : roleTab === 'admin'
                ? adminStatus?.needsAdminSetup
                  ? 'Claim Administrator Access'
                  : 'Sign In to Admin Console'
                : mode === 'register'
                  ? 'Create Account'
                  : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  );
}
