import { go, stripBase } from './basePath';

// Remember where a signed-out visitor was heading (e.g. a link from a
// notification email to /project?id=…), send them to log in, then bring them
// back there afterwards instead of the homepage.
const KEY = 'cursive_after_login';

const safe = (p: string | null) =>
  !!p && p.startsWith('/') && !p.startsWith('//') && !/^\/(login|signup)\b/.test(p);

export function goToLogin(mode: 'login' | 'signup' = 'login') {
  try {
    const here = stripBase(window.location.pathname) + window.location.search + window.location.hash;
    if (safe(here)) sessionStorage.setItem(KEY, here);
  } catch {
    /* storage unavailable — fall back to the homepage after login */
  }
  go(mode === 'signup' ? '/signup' : '/login');
}

/** Where to go after a successful login (doesn't clear it). */
export function peekReturnPath(): string {
  try {
    const p = sessionStorage.getItem(KEY);
    return safe(p) ? (p as string) : '/';
  } catch {
    return '/';
  }
}

/** Same as peek, but forgets it. */
export function takeReturnPath(): string {
  const p = peekReturnPath();
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  return p;
}
