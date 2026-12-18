'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Eye, EyeOff, QrCode, Warehouse } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('admin@scantrack.hub');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    if (isSupabaseConfigured && supabase) {
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (authError) {
        setError(authError.message);
        setLoading(false);
        return;
      }
    }

    router.push('/');
  };

  return (
    <main className="min-h-screen flex items-center justify-center bg-light-surface px-4 py-10">
      <div className="w-full max-w-md flex flex-col gap-6">
        {/* Brand Header */}
        <header className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-md bg-emerald flex items-center justify-center shadow-sm">
              <QrCode className="w-7 h-7 text-on-emerald" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-light-on-surface">ScanTrack Admin</h1>
              <p className="text-xs text-light-on-surface-variant">Warehouse Parcel Operations</p>
            </div>
          </div>
          <div>
            <h2 className="text-2xl font-bold text-light-on-surface">Admin sign in</h2>
            <p className="text-sm text-light-on-surface-variant">
              Sign in with Supabase Auth to manage central parcel records, batches, and CSV exports.
            </p>
          </div>
        </header>

        {/* Form Card */}
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-6 shadow-sm flex flex-col gap-5">
          <div className="flex items-center justify-between bg-light-surface-container-low rounded-md px-3 py-2.5 border border-light-outline-variant">
            <div className="flex items-center gap-2">
              <Warehouse className="w-4 h-4 text-light-primary" />
              <span className="text-xs font-semibold text-light-on-surface">
                ORD-North Distribution Hub
              </span>
            </div>
            <span className="text-xs font-semibold text-light-primary">
              {isSupabaseConfigured ? 'Supabase Live' : 'Demo Mode'}
            </span>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-light-on-surface">Admin email</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@scantrack.hub"
                className="w-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md px-3 py-2.5 text-sm text-light-on-surface focus:outline-none focus:border-emerald"
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-light-on-surface">Password</span>
              <div className="relative flex items-center">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required={isSupabaseConfigured}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md pl-3 pr-10 py-2.5 text-sm text-light-on-surface focus:outline-none focus:border-emerald"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label="Toggle password visibility"
                  className="absolute right-2.5 text-light-on-surface-variant hover:text-light-on-surface"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </label>

            {error ? (
              <div className="bg-duplicate-tint border border-duplicate/30 rounded-md px-3 py-2 text-xs font-semibold text-on-duplicate-tint">
                {error}
              </div>
            ) : null}

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 bg-light-primary text-light-on-primary px-4 py-3 rounded-md text-sm font-semibold shadow-sm hover:opacity-95"
            >
              <span>{loading ? 'Signing in...' : 'Sign in to Dashboard'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}
