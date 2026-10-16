
import { clearLocalAuthSession, supabase } from "../../../services/supabase/client";
import { forgetSession, isNetworkError, offlineProfile } from '../../../offline/storage';

export async function signIn(email, password) {
  if (navigator.onLine === false) throw new Error('Para iniciar sesión por primera vez o cambiar de cuenta necesitás conexión a internet.');
  if (!supabase) {
    throw new Error("Falta configurar la conexión con Supabase.");
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });

  if (error) throw error;

  return data;
}

export async function signOut() {
  if (!supabase) {
    throw new Error("Supabase no está configurado.");
  }

  const cached = await offlineProfile().catch(() => null);
  if (navigator.onLine === false) {
    clearLocalAuthSession();
  } else {
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error && !isNetworkError(error)) throw error;
    clearLocalAuthSession();
  }
  await forgetSession(cached?.id).catch(() => {});
}

export async function getProfile(userId) {
  if (!supabase) {
    throw new Error("Supabase no está configurado.");
  }

  const { data, error } = await supabase
    .from("profiles")
    .select("id, role, full_name")
    .eq("id", userId)
    .single();

  if (error) throw error;

  if (["patient", "child_patient"].includes(data.role)) {
    const { data: required, error: stateError } = await supabase.rpc('patient_password_change_required');
    if (stateError || typeof required !== 'boolean') throw new Error('No se pudo verificar el estado de la contraseña.');
    return { ...data, password_change_required: required };
  }
  return { ...data, password_change_required: false };
}
