import { useEffect, useRef, useState } from 'react';
import { BookOpen, AlertCircle, CheckCircle, ArrowLeft, MailCheck, UserPlus, LogIn } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { logActivity } from '../lib/activity';
import { track } from '../lib/track';
import { withBase } from '../lib/basePath';
import { recordReferralIfAny } from '../lib/referral';
import { passwordProblem } from '../lib/password';
import Turnstile, { type TurnstileHandle, turnstileEnabled } from './Turnstile';

type Mode = 'login' | 'signup' | 'forgot';
// Signup is email-only: fill the form → we email a 6-digit code → enter it.
type SignupStage = 'form' | 'otp';

interface AuthFormProps {
  // Called after a successful login (or signup that returns an active session).
  onAuthenticated: () => void;
  initialMode?: Mode;
  // Where to return after the Google OAuth round-trip (full-page redirect).
  oauthRedirectPath?: string;
}

// Bot / brute-force guards (client side; Supabase also rate-limits server side).
const MIN_FILL_MS = 2500; // humans don't complete the signup form in under ~2.5s
const MAX_FAILED_LOGINS = 5; // then a cooldown that grows with each further failure

export default function AuthForm({ onAuthenticated, initialMode = 'login', oauthRedirectPath = '/' }: AuthFormProps) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [signupStage, setSignupStage] = useState<SignupStage>('form');
  const [otp, setOtp] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [oauthBusy, setOauthBusy] = useState(false);
  // Email account exists but isn't verified yet → offer a fresh code.
  const [needsConfirm, setNeedsConfirm] = useState(false);
  const [captcha, setCaptcha] = useState('');
  const captchaRef = useRef<TurnstileHandle>(null);
  const [hp, setHp] = useState(''); // honeypot — real people never see or fill it
  const openedAt = useRef(Date.now());
  const [failedLogins, setFailedLogins] = useState(0);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [, setTick] = useState(0);
  const lockLeft = Math.max(0, Math.ceil((lockedUntil - Date.now()) / 1000));

  useEffect(() => {
    if (lockLeft <= 0) return;
    const t = setTimeout(() => setTick((n) => n + 1), 1000);
    return () => clearTimeout(t);
  }, [lockLeft]);

  // Turnstile tokens are single-use; get a fresh one after every attempt.
  const resetCaptcha = () => captchaRef.current?.reset();
  const captchaMissing = () => {
    if (turnstileEnabled && !captcha) {
      setError('Please wait a moment for the security check to finish, then try again.');
      return true;
    }
    return false;
  };

  // Full reset back to a fresh signup form (used by "change email" and mode switches).
  const resetSignupFlow = () => {
    setSignupStage('form');
    setOtp('');
  };

  // Google sign-in: full-page redirect to Google, then back to oauthRedirectPath.
  const signInWithGoogle = async () => {
    setError('');
    setOauthBusy(true);
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}${withBase(oauthRedirectPath)}` },
    });
    if (oauthError) {
      setError(oauthError.message);
      setOauthBusy(false);
    }
  };

  // (Re)send the 6-digit signup code and show the code-entry step. Used by
  // "Resend code" and by "verify your email" after a login attempt.
  const resendConfirmation = async () => {
    if (!email.trim()) {
      setError('Enter your email above first.');
      return;
    }
    setError('');
    setInfo('');
    if (captchaMissing()) return;
    setBusy(true);
    try {
      const { error: resendError } = await supabase.auth.resend({
        type: 'signup',
        email: email.trim(),
        options: { captchaToken: captcha || undefined },
      });
      if (resendError) throw resendError;
      setMode('signup');
      setSignupStage('otp');
      setOtp('');
      setNeedsConfirm(false);
      setInfo(`We emailed a new code to ${email.trim()}. Check your inbox (and spam).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resend the code. Please try again shortly.');
    } finally {
      resetCaptcha();
      setBusy(false);
    }
  };

  // Step 2 of signup: the author enters the code we emailed them.
  const verifyEmailOtp = async () => {
    const token = otp.trim();
    if (token.length < 6) {
      setError('Please enter the code from the email.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { data, error: otpError } = await supabase.auth.verifyOtp({
        email: email.trim(),
        token,
        type: 'email',
      });
      if (otpError) throw otpError;
      try {
        localStorage.removeItem('cursive_ref');
      } catch {
        /* ignore */
      }
      await recordReferralIfAny(data.user);
      track('sign_up', { method: 'email_otp' });
      onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That code is invalid or expired. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError('');
    setInfo('');

    if (mode === 'forgot') {
      if (!email.trim()) {
        setError('Please enter your email address.');
        return;
      }
      if (captchaMissing()) return;
      setBusy(true);
      try {
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}${withBase('/reset-password')}`,
          captchaToken: captcha || undefined,
        });
        if (resetError) throw resetError;
        setInfo('If an account exists for that email, a password reset link is on its way.');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not send the reset email.');
      } finally {
        resetCaptcha();
        setBusy(false);
      }
      return;
    }

    if (mode === 'signup' && signupStage === 'otp') {
      await verifyEmailOtp();
      return;
    }

    if (mode === 'signup' && !firstName.trim()) {
      setError('First name is required.');
      return;
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }

    if (mode === 'signup') {
      // Bot traps: hidden field filled, or the form "completed" impossibly fast.
      if (hp.trim()) {
        setInfo('Thanks! Please check your email to continue.');
        return;
      }
      if (Date.now() - openedAt.current < MIN_FILL_MS) {
        setError('That was quick! Please check your details and press the button again.');
        return;
      }
      const problem = passwordProblem(password);
      if (problem) {
        setError(problem);
        return;
      }
    } else {
      if (!password) {
        setError('Please enter your password.');
        return;
      }
      if (lockLeft > 0) {
        setError(`Too many failed attempts. Please wait ${lockLeft}s, or reset your password.`);
        return;
      }
    }

    if (captchaMissing()) return;
    const captchaToken = captcha || undefined;

    setBusy(true);
    try {
      if (mode === 'signup') {
        const fullName = `${firstName.trim()} ${lastName.trim()}`.trim();
        let referredBy: string | undefined;
        try {
          referredBy = localStorage.getItem('cursive_ref') || undefined;
        } catch {
          referredBy = undefined;
        }

        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            captchaToken,
            data: {
              first_name: firstName.trim(),
              last_name: lastName.trim(),
              full_name: fullName,
              ...(referredBy ? { referred_by: referredBy } : {}),
            },
          },
        });
        if (signUpError) throw signUpError;

        // Supabase hides whether an email is registered: for an existing,
        // verified account it returns a user with no identities and sends no
        // email. Tell the author instead of leaving them waiting for a code.
        if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          setMode('login');
          setError('An account with this email already exists. Please log in, or use “Forgot password?” to reset it.');
          return;
        }

        if (data.session) {
          // Email confirmation switched off in Supabase — already signed in.
          await recordReferralIfAny(data.user);
          track('sign_up', { method: 'email' });
          onAuthenticated();
        } else {
          setInfo(`We emailed a 6-digit code to ${email.trim()}. Enter it below to finish creating your account.`);
          setSignupStage('otp');
          setOtp('');
        }
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
          options: { captchaToken },
        });
        if (signInError) {
          if (/not confirmed/i.test(signInError.message)) {
            setNeedsConfirm(true);
            throw new Error('Your email isn’t verified yet. Tap “Send me a code” below to verify it.');
          }
          const fails = failedLogins + 1;
          setFailedLogins(fails);
          if (fails >= MAX_FAILED_LOGINS) {
            // 30s, 60s, 120s … capped at 15 minutes
            const secs = Math.min(900, 30 * 2 ** (fails - MAX_FAILED_LOGINS));
            setLockedUntil(Date.now() + secs * 1000);
          }
          throw signInError;
        }
        setFailedLogins(0);
        await logActivity('auth.login');
        track('login', { method: 'email' });
        onAuthenticated();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      resetCaptcha();
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="bg-white rounded-3xl shadow-xl p-8 md:p-10 w-full">
      <div className="flex items-center space-x-3 mb-6">
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-500 to-amber-800 flex items-center justify-center">
          <BookOpen className="w-6 h-6 text-white" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            {mode === 'login' ? 'Welcome back' : mode === 'signup' ? 'Create your account' : 'Reset your password'}
          </h1>
          <p className="text-sm text-gray-500">Cursive author portal</p>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border-2 border-red-300 text-red-800 p-3 rounded-xl mb-4 text-sm flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {info && (
        <div className="bg-green-50 border-2 border-green-300 text-green-800 p-3 rounded-xl mb-4 text-sm flex items-center space-x-2">
          <CheckCircle className="w-4 h-4 flex-shrink-0" />
          <span>{info}</span>
        </div>
      )}

      {mode !== 'forgot' && !(mode === 'signup' && signupStage === 'otp') && (
        <>
          <button
            type="button"
            onClick={signInWithGoogle}
            disabled={oauthBusy || busy}
            className="w-full flex items-center justify-center gap-3 border-2 border-gray-300 rounded-xl py-3 font-semibold text-gray-700 hover:bg-gray-50 transition-colors disabled:opacity-50"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.99.66-2.26 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" />
              <path fill="#FBBC05" d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z" />
            </svg>
            {oauthBusy ? 'Redirecting…' : 'Continue with Google'}
          </button>
          <div className="flex items-center gap-3 my-5">
            <div className="h-px bg-gray-200 flex-1" />
            <span className="text-xs text-gray-400 uppercase tracking-wide">or</span>
            <div className="h-px bg-gray-200 flex-1" />
          </div>
        </>
      )}

      {mode === 'signup' && signupStage === 'otp' ? (
        <div className="mb-2">
          <button
            type="button"
            onClick={() => {
              resetSignupFlow();
              setError('');
              setInfo('');
            }}
            className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-amber-700 mb-4"
          >
            <ArrowLeft className="w-4 h-4" /> Change email
          </button>

          <div className="flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-xl p-4 mb-5">
            <MailCheck className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
            <p className="text-sm text-gray-700">
              We emailed a verification code to <strong>{email.trim()}</strong>. Enter it below — check your spam
              folder if you don’t see it within a minute.
            </p>
          </div>

          <label className="block text-gray-700 font-semibold mb-2">Verification code</label>
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={10}
            autoComplete="one-time-code"
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
            required
            autoFocus
            className="w-full px-4 py-3 border-2 border-gray-300 rounded-xl focus:border-amber-500 focus:ring-2 focus:ring-amber-200 outline-none transition-all tracking-[0.5em] text-center text-lg font-semibold"
            placeholder="······"
          />
          <div className="text-right mt-2 mb-3">
            <button
              type="button"
              onClick={resendConfirmation}
              disabled={busy}
              className="text-sm text-amber-700 hover:underline disabled:opacity-50"
            >
              Resend code
            </button>
          </div>
        </div>
      ) : (
        <>
          {mode === 'signup' && (
            <div className="grid grid-cols-2 gap-3 mb-4">
              <div>
                <label className="block text-gray-700 font-semibold mb-2">
                  First Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  required
                  className="w-full px-4 py-3 border-2 border-gray-300 rounded-xl focus:border-amber-500 focus:ring-2 focus:ring-amber-200 outline-none transition-all"
                  placeholder="Jane"
                />
              </div>
              <div>
                <label className="block text-gray-700 font-semibold mb-2">Last Name</label>
                <input
                  type="text"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="w-full px-4 py-3 border-2 border-gray-300 rounded-xl focus:border-amber-500 focus:ring-2 focus:ring-amber-200 outline-none transition-all"
                  placeholder="Author"
                />
              </div>
            </div>
          )}

          <div className="mb-4">
            <label className="block text-gray-700 font-semibold mb-2">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full px-4 py-3 border-2 border-gray-300 rounded-xl focus:border-amber-500 focus:ring-2 focus:ring-amber-200 outline-none transition-all"
              placeholder="you@example.com"
            />
          </div>

          {mode !== 'forgot' && (
            <div className="mb-2">
              <label className="block text-gray-700 font-semibold mb-2">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full px-4 py-3 border-2 border-gray-300 rounded-xl focus:border-amber-500 focus:ring-2 focus:ring-amber-200 outline-none transition-all"
                placeholder="••••••••"
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              />
              {mode === 'signup' && (
                <p className="text-xs text-gray-500 mt-1">At least 8 characters, with letters and numbers.</p>
              )}
            </div>
          )}
          {mode === 'signup' && (
            <input
              type="text"
              name="company_website"
              tabIndex={-1}
              autoComplete="off"
              value={hp}
              onChange={(e) => setHp(e.target.value)}
              className="hidden"
              aria-hidden="true"
            />
          )}
        </>
      )}

      {mode === 'login' && (
        <div className="text-right mb-5">
          <button
            type="button"
            onClick={() => {
              setMode('forgot');
              setError('');
              setInfo('');
            }}
            className="text-sm text-amber-700 hover:underline"
          >
            Forgot password?
          </button>
        </div>
      )}

      {mode === 'login' && needsConfirm && (
        <p className="text-sm text-gray-600 -mt-3 mb-5">
          Haven’t verified your email yet?{' '}
          <button
            type="button"
            onClick={resendConfirmation}
            disabled={busy}
            className="text-amber-700 font-semibold hover:underline disabled:opacity-50"
          >
            Send me a code
          </button>
        </p>
      )}

      {mode === 'forgot' && (
        <p className="text-sm text-gray-500 mb-5 -mt-1">
          Enter your account email and we’ll send you a link to reset your password.
        </p>
      )}

      <Turnstile ref={captchaRef} onToken={setCaptcha} className="flex justify-center mb-3" />

      <button
        type="submit"
        disabled={busy || (mode === 'login' && lockLeft > 0)}
        className="w-full bg-gradient-to-r from-amber-600 to-amber-800 text-white py-3 rounded-xl font-semibold hover:from-amber-700 hover:to-amber-900 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {busy
          ? 'Please wait…'
          : mode === 'login' && lockLeft > 0
          ? `Try again in ${lockLeft}s`
          : mode === 'login'
          ? 'Log In'
          : mode === 'signup'
          ? signupStage === 'otp'
            ? 'Verify & Create Account'
            : 'Email me a code'
          : 'Send reset link'}
      </button>

      {!(mode === 'signup' && signupStage === 'otp') &&
        (mode === 'forgot' ? (
          <p className="text-center text-sm text-gray-600 mt-6">
            Remembered your password?{' '}
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
                setInfo('');
              }}
              className="text-amber-700 font-semibold hover:underline"
            >
              Back to log in
            </button>
          </p>
        ) : (
          // Prominent switch between log in and sign up — most visitors are new
          // to the site and won't have an account yet.
          <div
            className={`mt-6 rounded-2xl border-2 p-5 text-center ${
              mode === 'login' ? 'border-amber-300 bg-amber-50' : 'border-gray-200 bg-gray-50'
            }`}
          >
            <p className="text-lg font-bold text-gray-900">
              {mode === 'login' ? 'New to Cursive?' : 'Already have an account?'}
            </p>
            <p className="text-sm text-gray-600 mt-1 mb-4">
              {mode === 'login'
                ? 'Create your free author account in under a minute — just your name, email and a password.'
                : 'Log in with your email and password, or continue with Google.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setMode(mode === 'login' ? 'signup' : 'login');
                resetSignupFlow();
                setError('');
                setInfo('');
              }}
              className={`w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl text-base font-bold transition-colors ${
                mode === 'login'
                  ? 'border-2 border-amber-600 bg-white text-amber-700 hover:bg-amber-600 hover:text-white'
                  : 'border-2 border-gray-300 bg-white text-gray-800 hover:bg-gray-100'
              }`}
            >
              {mode === 'login' ? (
                <>
                  <UserPlus className="w-5 h-5" /> Create a free account
                </>
              ) : (
                <>
                  <LogIn className="w-5 h-5" /> Log in instead
                </>
              )}
            </button>
          </div>
        ))}
    </form>
  );
}
