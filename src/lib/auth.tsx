import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "./firebase";
import { setNativePushActive, stopOnlineService } from "./permissions";
import type { MechanicProfile } from "./types";

interface AuthState {
  user: User | null;
  profile: MechanicProfile | null;
  loading: boolean;
  refreshProfile: () => Promise<void>;
  patchProfile: (p: Partial<MechanicProfile>) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState>({
  user: null,
  profile: null,
  loading: true,
  refreshProfile: async () => {},
  patchProfile: () => {},
  logout: async () => {},
});

const PROFILE_CACHE = "ms_profile_cache_";
function readCachedProfile(uid: string): MechanicProfile | null {
  try {
    const raw = localStorage.getItem(PROFILE_CACHE + uid);
    return raw ? (JSON.parse(raw) as MechanicProfile) : null;
  } catch {
    return null;
  }
}
function writeCachedProfile(uid: string, p: MechanicProfile | null): void {
  try {
    if (p) localStorage.setItem(PROFILE_CACHE + uid, JSON.stringify(p));
    else localStorage.removeItem(PROFILE_CACHE + uid);
  } catch {
    // Cache is only a speed-up; ignore storage errors.
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<MechanicProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshProfile = async () => {
    const u = auth.currentUser;
    if (!u) {
      setProfile(null);
      return;
    }
    try {
      const snap = await getDoc(doc(db, "mechanics", u.uid));
      const fresh = snap.exists()
        ? ({ id: snap.id, ...snap.data() } as MechanicProfile)
        : null;
      setProfile(fresh);
      writeCachedProfile(u.uid, fresh);
    } catch {
      // Keep the existing profile on transient network errors instead of
      // kicking the mechanic back to the profile setup screen.
    }
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      try {
        if (u) {
          const cached = readCachedProfile(u.uid);
          if (cached) {
            setProfile(cached);
            setLoading(false);
          }
          const snap = await getDoc(doc(db, "mechanics", u.uid));
          const fresh = snap.exists()
            ? ({ id: snap.id, ...snap.data() } as MechanicProfile)
            : null;
          setProfile(fresh);
          writeCachedProfile(u.uid, fresh);
        } else {
          setProfile(null);
        }
      } catch {
        if (!u || !readCachedProfile(u.uid)) setProfile(null);
      } finally {
        setLoading(false);
      }
    });
    return unsub;
  }, []);

  // Local-only update so the UI reacts immediately; Firestore stays source of truth.
  const patchProfile = (p: Partial<MechanicProfile>) => {
    setProfile((cur) => {
      if (!cur) return cur;
      const next = { ...cur, ...p };
      if (auth.currentUser) writeCachedProfile(auth.currentUser.uid, next);
      return next;
    });
  };

  const logout = async () => {
    const uid = auth.currentUser?.uid ?? "";
    setNativePushActive(false);
    await stopOnlineService();
    try {
      if (uid) localStorage.removeItem(PROFILE_CACHE + uid);
    } catch {
      // ignore
    }
    await signOut(auth);
    setProfile(null);
    try {
      const { Capacitor } = await import("@capacitor/core");
      if (Capacitor.isNativePlatform()) {
        const { FirebaseAuthentication } = await import(
          "@capacitor-firebase/authentication"
        );
        await FirebaseAuthentication.signOut();
      }
    } catch {
      // Ignore — JS SDK logout already succeeded.
    }
  };

  return (
    <AuthContext.Provider
      value={{ user, profile, loading, refreshProfile, patchProfile, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
