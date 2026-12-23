export const SESSION_STORAGE_KEY = 'luxemoon:user-session';
export const SESSION_STORAGE_TTL_MS = 5 * 60 * 1000;
export const SESSION_CHANGED_EVENT = 'luxemoon:session-changed';

export type SessionState = {
  authenticated: boolean;
  user?: {
    userId?: string;
    email?: string;
    name?: string;
  };
};

type CachedSession = {
  data: SessionState;
  timestamp: number;
};

export function readCachedSession(): SessionState | null {
  if (typeof window === 'undefined') return null;

  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;

    const cached = JSON.parse(raw) as CachedSession;
    if (Date.now() - cached.timestamp > SESSION_STORAGE_TTL_MS) {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }

    return cached.data;
  } catch {
    try {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // Ignore storage access errors in strict privacy modes
    }
    return null;
  }
}

export function writeCachedSession(session: SessionState) {
  if (typeof window === 'undefined') return;

  try {
    window.sessionStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        data: session,
        timestamp: Date.now(),
      } satisfies CachedSession)
    );
  } catch {
    // Ignore storage quota/privacy errors
  }
}

export function clearCachedSession() {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
}

export function emitSessionChanged(session: SessionState) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(SESSION_CHANGED_EVENT, { detail: session }));
}

let inFlightSessionPromise: Promise<SessionState> | null = null;

/**
 * Return cached session if fresh, or share a single in-flight `/api/auth/session` request
 * across concurrently mounted components (Navbar, Checkout, ProductReviewsSection).
 */
export async function getOrFetchSession(): Promise<SessionState> {
  const cached = readCachedSession();
  if (cached) return cached;

  if (inFlightSessionPromise) {
    return inFlightSessionPromise;
  }

  inFlightSessionPromise = (async () => {
    try {
      const response = await fetch('/api/auth/session', { cache: 'no-store' });
      const data = (await response.json()) as SessionState;
      const nextSession: SessionState = data?.authenticated ? data : { authenticated: false };
      writeCachedSession(nextSession);
      return nextSession;
    } catch {
      clearCachedSession();
      return { authenticated: false };
    } finally {
      inFlightSessionPromise = null;
    }
  })();

  return inFlightSessionPromise;
}
