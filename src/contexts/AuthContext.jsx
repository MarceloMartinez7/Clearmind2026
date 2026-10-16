
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { AuthContext } from "./AuthContext";
import { supabase } from "../services/supabase/client";
import { forgetSession, isNetworkError, offlineProfile, readState, rememberProfile } from '../offline/storage';

import {
  getProfile,
  signOut as signOutService,
} from "../features/auth/services/auth.service";

const VALID_ROLES = [
  "patient",
  "child_patient",
  "psychologist",
  "admin",
];

const SUPABASE_ERROR =
  "Configura las variables de entorno de Supabase.";

export function AuthProvider({ children }) {
  const identity = useRef(null);
  const generation = useRef(0);
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(Boolean(supabase));
  const [profileError, setProfileError] = useState(
    supabase ? "" : SUPABASE_ERROR
  );

  const loadUser = useCallback(async (sessionUser) => {
    const turn = ++generation.current;
    identity.current = sessionUser?.id || null;
    setUser(sessionUser);
    setProfile(current => current?.id === sessionUser?.id ? current : null);
    setProfileError("");

    if (!sessionUser) return;

    try {
      let userProfile;
      if (navigator.onLine === false) userProfile = await readState(`profile:${sessionUser.id}`);
      else {
        try { userProfile = await getProfile(sessionUser.id); }
        catch (error) { if (!isNetworkError(error)) throw error; userProfile = await readState(`profile:${sessionUser.id}`); }
      }

      if (!userProfile || !VALID_ROLES.includes(userProfile.role)) {
        throw new Error("El usuario tiene un rol no reconocido.");
      }

      if (turn !== generation.current) return;
      await rememberProfile(userProfile).catch(() => {});
      if (turn === generation.current) setProfile(userProfile);
    } catch {
      if (turn !== generation.current) return;
      setProfile(null);
      setProfileError(navigator.onLine === false ? 'Necesitás iniciar sesión con internet una vez para preparar tu espacio sin conexión.' : 'No se pudo verificar tu perfil. Contacta a la psicóloga.');
    }
  }, []);

  useEffect(() => {
    if (!supabase) return;

    let active = true;
    if (navigator.onLine === false) {
      offlineProfile().then(cached => {
        if (!active || navigator.onLine !== false) return;
        if (cached && VALID_ROLES.includes(cached.role)) { identity.current = cached.id; setUser({ id: cached.id }); setProfile(cached); setProfileError(''); }
        setLoading(false);
      }).catch(() => { if (active) setLoading(false); });
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      if (navigator.onLine === false && !session && _event === 'INITIAL_SESSION') return;
      if (_event === 'SIGNED_OUT') {
        const previous = identity.current;
        generation.current++; identity.current = null;
        setUser(null); setProfile(null); setProfileError(''); setLoading(false);
        void forgetSession(previous).catch(() => {});
        return;
      }

      // A password update does not change the app profile. Keep the form
      // mounted so it can finish confirming the temporary-password change.
      if (_event === 'USER_UPDATED') { setUser(session?.user ?? null); return; }

      if (identity.current !== session?.user?.id) setLoading(true);
      const eventGeneration = generation.current;

      queueMicrotask(async () => {
        if (!active || eventGeneration !== generation.current) return;

        try {
          await loadUser(session?.user ?? null);
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      });
    });

    const reconnect = async () => {
      const before = generation.current;
      const { data } = await supabase.auth.getSession();
      if (active && before === generation.current) { await loadUser(data.session?.user || null); setLoading(false); }
    };
    const loggedOutElsewhere = event => {
      if (event.key !== 'clearmind:logout' || !event.newValue) return;
      try { if (JSON.parse(event.newValue).owner !== identity.current) return; } catch { return; }
      generation.current++; identity.current = null; setUser(null); setProfile(null); setLoading(false);
    };
    window.addEventListener('online', reconnect); window.addEventListener('storage', loggedOutElsewhere);
    return () => {
      active = false;
      subscription.unsubscribe();
      window.removeEventListener('online', reconnect); window.removeEventListener('storage', loggedOutElsewhere);
    };
  }, [loadUser]);

  const signOut = async () => {
    const previous = identity.current;
    generation.current++;
    await signOutService();
    await forgetSession(previous).catch(() => {});
    identity.current = null;
    try { localStorage.setItem('clearmind:logout', JSON.stringify({ owner: previous, at: Date.now() })); } catch { /* UI session still closes. */ }
    setUser(null);
    setProfile(null);
    setProfileError("");
  };

  const value = {
    user,
    profile,
    role: profile?.role ?? null,
    loading,
    profileError,
    signOut,
    refreshProfile: () => loadUser(user),
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}
