import { ArrowLeft } from 'lucide-react';
import AuthForm from './AuthForm';
import { go, stripBase } from '../lib/basePath';
import { peekReturnPath, takeReturnPath } from '../lib/authRedirect';

export default function AuthPage() {
  // /signup opens straight on the sign-up form; after logging in, return to
  // the page the visitor was trying to reach (e.g. a link from an email).
  const initialMode = stripBase(window.location.pathname).startsWith('/signup') ? 'signup' : 'login';
  const returnTo = peekReturnPath();
  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-amber-50 via-stone-50 to-amber-50 px-4 py-12">
      <div className="w-full max-w-md">
        <button
          onClick={() => go('/')}
          className="flex items-center space-x-2 text-gray-500 hover:text-amber-700 mb-4 text-sm"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to site</span>
        </button>

        <AuthForm
          initialMode={initialMode}
          oauthRedirectPath={returnTo}
          onAuthenticated={() => go(takeReturnPath())}
        />
      </div>
    </div>
  );
}
