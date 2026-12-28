import React from 'react';
import { GoogleLogin } from '@react-oauth/google';
import { Loader2 } from 'lucide-react';

export default function GoogleSignInButton({ onCredential, onError, disabled, label }) {
  if (!import.meta.env.VITE_GOOGLE_CLIENT_ID) {
    return (
      <p className="text-center text-xs text-amber-300">
        Google sign-in is unavailable. Configure VITE_GOOGLE_CLIENT_ID.
      </p>
    );
  }

  if (disabled) {
    return (
      <div className="flex h-10 w-full items-center justify-center rounded-xl bg-white opacity-60">
        <Loader2 className="h-4 w-4 animate-spin text-gray-500" />
      </div>
    );
  }

  return (
    <div className="flex w-full justify-center" aria-label={label}>
      <GoogleLogin
        onSuccess={({ credential }) => {
          if (credential) onCredential(credential);
          else onError();
        }}
        onError={onError}
        text={label === 'Sign up with Google' ? 'signup_with' : 'continue_with'}
        shape="rectangular"
        theme="outline"
        width="340"
      />
    </div>
  );
}
