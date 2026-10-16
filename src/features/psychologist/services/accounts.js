import { supabase } from '../../../services/supabase/client';
import { demoData } from '../../workspace/data';
import { validateInvitation, validateTemporaryPassword } from '../../../../supabase/functions/patient-accounts/validation.js';
export { needsRepresentative } from '../../../../supabase/functions/patient-accounts/validation.js';

const DEMO_KEY = 'clearmind:demo:v2';
function writeDemo(data) { localStorage.setItem(DEMO_KEY, JSON.stringify(data)); }
function requireClient() { if (!supabase) throw new Error('Falta configurar la conexión con Supabase.'); if (navigator.onLine === false) throw new Error('La gestión de cuentas, contraseñas y seguimiento necesita conexión a internet.'); }
async function invoke(body) {
  requireClient();
  const { data, error } = await supabase.functions.invoke('patient-accounts', { body });
  if (error) {
    let message;
    try { message = (await error.context?.json())?.error; } catch { /* Offline or gateway response. */ }
    throw new Error(message || 'No pudimos contactar el servicio de cuentas. Verificá tu sesión y que la función esté desplegada.');
  }
  if (!data?.ok) throw new Error(data?.error || 'No se pudo completar la solicitud.');
  return data;
}
export async function loadPatientAccounts(demo, therapistId = 'demo-psychologist') {
  if (demo) {
    const data = demoData();
    return data.patients.filter(patient => patient.therapist_id === therapistId).map(patient => {
      const row = data.invitations?.find(account => account.patient_id === patient.id);
      return { id: null, patient_id: patient.id, full_name: patient.display_name, email: `${patient.id}@example.invalid`,
        credentials_ready_at: '2026-01-01T00:00:00Z', password_change_required: false, ...row, simulated: true };
    });
  }
  requireClient();
  const { data, error } = await supabase.rpc('list_patient_accounts');
  if (error) throw new Error('El módulo de cuentas no está disponible. Verificá su instalación y tus permisos.');
  return data || [];
}
export async function createPatientAccount(demo, input, password, actorId = 'demo-psychologist') {
  const patient = validateInvitation(input);
  validateTemporaryPassword(password);
  const therapistId = input.assigned_psychologist_id || actorId;
  if (!demo) return invoke({ action: 'create', patient, temporary_password: password, ...(input.assigned_psychologist_id ? { assigned_psychologist_id: input.assigned_psychologist_id } : {}) });
  const data = demoData();
  if ((data.invitations || []).some(row => row.email === patient.email)) throw new Error('Ese correo ya tiene una cuenta en la demo.');
  const id = crypto.randomUUID();
  data.invitations ||= [];
  data.patients.unshift({ id, display_name: patient.full_name, role: patient.service_line === 'clearmind_kids' ? 'child_patient' : 'patient', status: 'active', therapist_id: therapistId });
  data.invitations.unshift({ ...patient, id: crypto.randomUUID(), patient_id: id, created_at: new Date().toISOString(), credentials_ready_at: new Date().toISOString(), password_change_required: true, simulated: true });
  // The password is intentionally absent from the demo dataset as well.
  writeDemo(data); return { ok: true, patient_id: id };
}
export async function resetPatientPassword(demo, patientId, password) {
  validateTemporaryPassword(password);
  if (!demo) return invoke({ action: 'reset_password', patient_id: patientId, temporary_password: password });
  const data = demoData();
  const patient = data.patients.find(row => row.id === patientId);
  if (!patient) throw new Error('Paciente no encontrado.');
  data.invitations ||= [];
  let account = data.invitations.find(row => row.patient_id === patientId);
  if (!account) { account = { id: crypto.randomUUID(), patient_id: patientId, full_name: patient.display_name, email: `${patient.id}@example.invalid` }; data.invitations.push(account); }
  account.password_change_required = true; account.credentials_ready_at = new Date().toISOString();
  writeDemo(data); return { ok: true };
}
export async function setFollowupStatus(demo, patientId, status) {
  if (!['active', 'paused'].includes(status)) throw new Error('Estado inválido.');
  if (!demo) return invoke({ action: 'status', patient_id: patientId, status });
  const data = demoData(); const patient = data.patients.find(row => row.id === patientId);
  if (!patient) throw new Error('Paciente no encontrado.');
  patient.status = status; writeDemo(data); return { ok: true };
}
