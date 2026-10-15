
import { supabase } from "../../../services/supabase/client";

export async function signIn(email, password) {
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

  const { error } = await supabase.auth.signOut();

  if (error) throw error;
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
