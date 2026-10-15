
import {
  useCallback,
  useEffect,
  useState,
} from "react";

import { AuthContext } from "./AuthContext";
import { supabase } from "../services/supabase/client";

import {
  getProfile,
  signOut as signOutService,
} from "../features/auth/services/auth.service";

const VALID_ROLES = [
  "patient",
  "child_patient",
  "psychologist",
];

const SUPABASE_ERROR =
  "Configura las variables de entorno de Supabase.";

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(Boolean(supabase));
  const [profileError, setProfileError] = useState(
    supabase ? "" : SUPABASE_ERROR
  );

  const loadUser = useCallback(async (sessionUser) => {
    setUser(sessionUser);
    setProfile(null);
    setProfileError("");

    if (!sessionUser) return;

    try {
      const userProfile = await getProfile(sessionUser.id);

      if (!VALID_ROLES.includes(userProfile.role)) {
        throw new Error("El usuario tiene un rol no reconocido.");
      }

      setProfile(userProfile);
    } catch (error) {
      console.error("Error obteniendo perfil:", error);

      setProfileError(
        "No se pudo verificar tu perfil. Contacta a la psicóloga."
      );
    }
  }, []);

  useEffect(() => {
    if (!supabase) return;

    let active = true;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;

      setLoading(true);

      queueMicrotask(async () => {
        if (!active) return;

        try {
          await loadUser(session?.user ?? null);
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      });
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [loadUser]);

  const signOut = async () => {
    await signOutService();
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
