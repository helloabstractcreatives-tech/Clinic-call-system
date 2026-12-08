import { useState, type FormEvent } from 'react';
import { sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { ArrowRight, LockKeyhole, Mail, ShieldCheck } from 'lucide-react';
import { firebaseAuth } from '../lib/firebaseClient';

export function LoginView() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!firebaseAuth) return;

    setLoading(true);
    setError(null);
    setNotice(null);

    try {
      const credential = await signInWithEmailAndPassword(firebaseAuth, email.trim(), password);
      if (!credential.user.emailVerified) {
        await sendEmailVerification(credential.user);
        await signOut(firebaseAuth);
        setNotice('Please verify your email address using the link we just sent, then sign in again.');
      }
    } catch (signInError) {
      const code = (signInError as { code?: string }).code;
      if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
        setError('Email or password is incorrect.');
      } else if (code === 'auth/too-many-requests') {
        setError('Too many attempts. Please try again later.');
      } else if (code === 'auth/invalid-email') {
        setError('Enter a valid email address.');
      } else {
        setError('Unable to sign in. Check your Firebase Authentication setup and try again.');
      }
    } finally {
      setLoading(false);
    }
  }

  async function handlePasswordReset() {
    if (!firebaseAuth || !email.trim()) {
      setError('Enter your email address first.');
      return;
    }

    setResetLoading(true);
    setError(null);
    setNotice(null);
    try {
      await sendPasswordResetEmail(firebaseAuth, email.trim());
      setNotice('Password reset instructions have been sent if this account exists.');
    } catch {
      setError('Could not send the reset email. Check the address and Firebase email settings.');
    } finally {
      setResetLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-zinc-100 px-4 py-10 flex items-center justify-center">
      <div className="w-full max-w-md">
        <div className="mb-7 text-center">
          <div className="mx-auto mb-4 h-12 w-12 rounded-2xl bg-zinc-950 text-white flex items-center justify-center">
            <LockKeyhole className="h-5 w-5" aria-hidden="true" />
          </div>
          <p className="text-xs uppercase tracking-[0.22em] font-semibold text-zinc-500">Tanvi Gastro &amp; Skin Clinic</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-zinc-950">Tanvi Call Assistant</h1>
          <p className="mt-2 text-sm text-zinc-600">Sign in with your authorised clinic account.</p>
        </div>

        <form onSubmit={handleSubmit} className="rounded-2xl border border-zinc-200 bg-white p-6 sm:p-8 shadow-sm space-y-5">
          <div className="flex items-center gap-2 text-xs text-zinc-500">
            <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            Secure staff access
          </div>

          <label className="block space-y-2">
            <span className="text-sm font-medium text-zinc-800">Email address</span>
            <span className="flex items-center gap-2 rounded-lg border border-zinc-300 px-3 focus-within:border-zinc-950">
              <Mail className="h-4 w-4 text-zinc-400" aria-hidden="true" />
              <input
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="name@clinic.com"
                className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none"
              />
            </span>
          </label>

          <label className="block space-y-2">
            <span className="text-sm font-medium text-zinc-800">Password</span>
            <span className="flex items-center gap-2 rounded-lg border border-zinc-300 px-3 focus-within:border-zinc-950">
              <LockKeyhole className="h-4 w-4 text-zinc-400" aria-hidden="true" />
              <input
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter your password"
                className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none"
              />
            </span>
          </label>

          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
          {notice && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{notice}</p>}

          <button
            type="submit"
            disabled={loading}
            className="w-full h-11 rounded-lg bg-zinc-950 px-4 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {loading ? 'Signing in…' : 'Sign in'}
            {!loading && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
          </button>

          <button
            type="button"
            disabled={resetLoading}
            onClick={handlePasswordReset}
            className="w-full text-xs font-medium text-zinc-600 hover:text-zinc-950 disabled:opacity-50"
          >
            {resetLoading ? 'Sending reset email…' : 'Forgot password?'}
          </button>
        </form>

        <p className="mt-5 text-center text-[11px] leading-5 text-zinc-500">
          Access is restricted to verified accounts authorised by the clinic administrator.
        </p>
      </div>
    </main>
  );
}
