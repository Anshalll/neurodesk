import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, BookOpen, Loader2, AlertCircle, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import GoogleSignInButton from '../components/GoogleSignInButton';

export default function RegisterPage() {
  const navigate = useNavigate();
  const { register, loginWithGoogle, loading, error, clearError } = useAuth();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [googleError, setGoogleError] = useState('');

  const handleRegister = async (e) => {
    e.preventDefault();
    clearError();
    try {
      await register(name, email, password, confirm);
      navigate('/dashboard');
    } catch {
      // error shown via context
    }
  };

  const handleGoogleSignup = async (credential) => {
    clearError();
    setGoogleError('');
    setGoogleLoading(true);
    try {
      await loginWithGoogle(credential);
      navigate('/dashboard');
    } catch {
      // error shown via context
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleGoogleError = () => {
    setGoogleError('Google sign-up could not be completed. Please try again.');
  };

  const strength = (() => {
    if (password.length === 0) return null;
    if (password.length < 6) return 'weak';
    if (password.length < 10) return 'fair';
    return 'strong';
  })();

  const strengthStyles = {
    weak:   { bars: 1, color: '#ef4444', label: 'Weak' },
    fair:   { bars: 2, color: '#f59e0b', label: 'Fair' },
    strong: { bars: 3, color: '#22c55e', label: 'Strong' },
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-[#0e0e11] relative overflow-hidden py-10">
      {/* Ambient gradient blobs */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute top-0 right-1/4 w-96 h-96 bg-violet-600/12 rounded-full blur-[120px]" />
        <div className="absolute bottom-0 left-1/4 w-80 h-80 bg-indigo-600/10 rounded-full blur-[100px]" />
      </div>

      <div className="relative z-10 w-full max-w-md px-6">
        {/* Logo & Branding */}
        <div className="flex flex-col items-center mb-8">
          <div className="w-12 h-12 rounded-2xl bg-violet-600/20 border border-violet-500/30 flex items-center justify-center mb-4 shadow-lg shadow-violet-500/20">
            <BookOpen className="w-6 h-6 text-violet-400" />
          </div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight">Create your account</h1>
          <p className="text-sm text-[#a1a1aa] mt-1">Start tracking your learning journey today</p>
        </div>

        <div className="rounded-2xl border border-[#27272a] bg-[#141416]/90 backdrop-blur-sm p-6 shadow-2xl space-y-5">
          {/* Error Banner */}
          {(error || googleError) && (
            <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg bg-rose-950/60 border border-rose-800/60 text-rose-300 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error || googleError}</span>
            </div>
          )}

          {/* Google Sign-Up Button */}
          <GoogleSignInButton
            onCredential={handleGoogleSignup}
            onError={handleGoogleError}
            disabled={loading || googleLoading}
            label="Sign up with Google"
          />

          {/* Divider */}
          <div className="flex items-center gap-3">
            <div className="flex-1 h-px bg-[#27272a]" />
            <span className="text-[11px] text-[#71717a] font-medium">or register with email</span>
            <div className="flex-1 h-px bg-[#27272a]" />
          </div>

          {/* Registration Form */}
          <form onSubmit={handleRegister} className="space-y-4">
            {/* Display Name */}
            <div>
              <label className="block text-xs font-semibold text-[#a1a1aa] mb-1.5">Display Name</label>
              <div className="relative">
                <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#71717a]" />
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Student"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#18181b] border border-[#27272a] focus:border-violet-500 focus:ring-2 focus:ring-violet-500/15 text-white text-sm placeholder-[#71717a] outline-none transition-all"
                />
              </div>
            </div>

            {/* Email */}
            <div>
              <label className="block text-xs font-semibold text-[#a1a1aa] mb-1.5">Email address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#18181b] border border-[#27272a] focus:border-violet-500 focus:ring-2 focus:ring-violet-500/15 text-white text-sm placeholder-[#71717a] outline-none transition-all"
              />
            </div>

            {/* Password */}
            <div>
              <label className="block text-xs font-semibold text-[#a1a1aa] mb-1.5">Password</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min. 6 characters"
                  className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-[#18181b] border border-[#27272a] focus:border-violet-500 focus:ring-2 focus:ring-violet-500/15 text-white text-sm placeholder-[#71717a] outline-none transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#71717a] hover:text-white transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {/* Strength Meter */}
              {strength && (
                <div className="mt-2 space-y-1">
                  <div className="flex gap-1">
                    {[1, 2, 3].map((bar) => (
                      <div
                        key={bar}
                        className="h-1 flex-1 rounded-full transition-all duration-300"
                        style={{
                          backgroundColor:
                            bar <= (strengthStyles[strength]?.bars || 0)
                              ? strengthStyles[strength].color
                              : '#27272a',
                        }}
                      />
                    ))}
                  </div>
                  <p className="text-[10px] font-medium" style={{ color: strengthStyles[strength].color }}>
                    {strengthStyles[strength].label}
                  </p>
                </div>
              )}
            </div>

            {/* Confirm Password */}
            <div>
              <label className="block text-xs font-semibold text-[#a1a1aa] mb-1.5">Confirm Password</label>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="Re-enter password"
                className={`w-full px-3.5 py-2.5 rounded-xl bg-[#18181b] border text-white text-sm placeholder-[#71717a] outline-none transition-all ${
                  confirm && password !== confirm
                    ? 'border-rose-500 focus:ring-2 focus:ring-rose-500/15'
                    : 'border-[#27272a] focus:border-violet-500 focus:ring-2 focus:ring-violet-500/15'
                }`}
              />
              {confirm && password !== confirm && (
                <p className="text-[10px] text-rose-400 mt-1">Passwords do not match.</p>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-bold text-sm transition-all shadow-lg shadow-violet-500/20 disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              {loading && !googleLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Creating account...</span>
                </>
              ) : (
                'Create Account'
              )}
            </button>
          </form>

          {/* Login Link */}
          <p className="text-center text-xs text-[#71717a] pt-2 border-t border-[#27272a]">
            Already have an account?{' '}
            <Link to="/login" className="text-violet-400 hover:text-violet-300 font-semibold">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
