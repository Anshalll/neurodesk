const backendUri = import.meta.env.VITE_APP_BACKEND_URI?.replace(/\/+$/, '');
const AUTH_TOKEN_KEY = 'nurodesk_access_token';

if (!backendUri) {
  throw new Error('VITE_APP_BACKEND_URI must be configured.');
}

export function getAuthToken() {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token) {
  try {
    if (token) {
      localStorage.setItem(AUTH_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(AUTH_TOKEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function apiFetch(path, options = {}) {
  const endpoint = path.startsWith('/') ? path : `/${path}`;
  const token = getAuthToken();
  const headers = new Headers(options.headers || {});
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  return fetch(`${backendUri}${endpoint}`, {
    credentials: 'include',
    ...options,
    headers,
  });
}
