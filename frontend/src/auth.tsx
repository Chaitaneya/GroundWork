import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Navigate } from "react-router-dom";
import { Reading } from "./brand";
import {
  fetchMe,
  hasToken,
  login as apiLogin,
  loginWithGoogle,
  setToken,
  watchToken,
  type User,
} from "./api";
import { invalidate } from "./cache";
import { clearFind } from "./find";

interface AuthContextValue {
  user: User | null;
  initializing: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signInWithGoogle: (credential: string) => Promise<void>;
  signOut: () => void;
  /** Re-fetch /me — call after a profile edit so the header updates without a reload. */
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** Clears what this tab remembers, so the next person on this computer can't see it. */
function forget() {
  clearFind(); // a passage from a document may be waiting there
  invalidate("");
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  // If a token survives from a previous visit, we don't know who the user
  // is until /me answers — "initializing" keeps protected pages from
  // bouncing to /login during that window.
  const [initializing, setInitializing] = useState(hasToken());

  useEffect(() => {
    if (!hasToken()) return;
    let gone = false;
    let timer = 0;
    const check = () => {
      fetchMe().then(
        (me) => {
          if (gone) return;
          setUser(me);
          setInitializing(false);
        },
        () => {
          if (gone) return;
          // The server said no, and request() dropped the token. Anything else
          // means it's asleep or out of reach, so keep the token and ask again.
          if (!hasToken()) setInitializing(false);
          else timer = window.setTimeout(check, 4000);
        },
      );
    };
    check();
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, []);

  // Signing out in one tab signs out the others. On a shared computer the next
  // person would find the tab you forgot.
  const id = useRef<number>(undefined);
  id.current = user?.id;
  useEffect(
    () =>
      watchToken(() => {
        forget();
        if (!hasToken()) return setUser(null);
        fetchMe().then(
          // Somebody else signed in. Start over, so nothing of yours stays on the screen.
          (me) => (id.current && id.current !== me.id ? window.location.reload() : setUser(me)),
          () => hasToken() || setUser(null),
        );
      }),
    [],
  );

  async function signIn(email: string, password: string) {
    await apiLogin(email, password);
    setUser(await fetchMe());
  }

  async function signInWithGoogle(credential: string) {
    await loginWithGoogle(credential);
    setUser(await fetchMe());
  }

  function signOut() {
    setToken(null);
    setUser(null);
    forget();
  }

  async function refreshUser() {
    setUser(await fetchMe());
  }

  return (
    <AuthContext.Provider
      value={{ user, initializing, signIn, signInWithGoogle, signOut, refreshUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}

/** Shows up when the wait gets long. The free server sleeps when nobody uses it. */
export function SlowNote() {
  return (
    <p className="rise max-w-xs text-center text-note text-quiet" style={{ "--delay": "3500ms" } as CSSProperties}>
      The library sleeps when nobody uses it. Waking it takes up to a minute.
    </p>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}

/** Shows until we know who you are. */
function Checking() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-6 p-6" role="status" aria-label="Loading">
      <Reading />
      <SlowNote />
    </div>
  );
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, initializing } = useAuth();
  if (initializing) return <Checking />;
  return user ? <>{children}</> : <Navigate to="/login" replace />;
}

/** The two pages for getting in. Once you're in, they lead to your library. */
export function GuestsOnly({ children }: { children: ReactNode }) {
  const { user, initializing } = useAuth();
  if (initializing) return <Checking />;
  return user ? <Navigate to="/dashboard" replace /> : <>{children}</>;
}
