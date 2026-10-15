import { supabase } from '../../services/supabase/client';
import { recordPayload } from './recordModel';
export { emotions, emotionFor, localDay, localDateTime, dateLabel } from './recordModel';

const daysAgo = (days, hour = 9) => { const date = new Date(); date.setDate(date.getDate() - days); date.setHours(hour, 15, 0, 0); return date.toISOString(); };
const patients = [
  { id: 'demo-paula', display_name: 'Paula Méndez', role: 'patient', initials: 'PM', color: 'rose' },
  { id: 'demo-mateo', display_name: 'Mateo García', role: 'child_patient', initials: 'MG', color: 'blue' },
  { id: 'demo-valeria', display_name: 'Valeria López', role: 'patient', initials: 'VL', color: 'green' },
  { id: 'demo-sofia', display_name: 'Sofía Martínez', role: 'child_patient', initials: 'SM', color: 'yellow' },
  { id: 'demo-andres', display_name: 'Andrés Ruiz', role: 'patient', initials: 'AR', color: 'purple' },
  { id: 'demo-lucia', display_name: 'Lucía Torres', role: 'patient', initials: 'LT', color: 'rose' },
];
function seed() {
  const entries = patients.flatMap((patient, p) => Array.from({ length: 7 }, (_, i) => ({
    id: `sample-${p}-${i}`, patient_id: patient.id,
    emotions: [['calma'], ['alegría', 'esperanza'], ['ansiedad', 'miedo'], ['calma'], ['tristeza'], ['alegría'], ['frustración']][(i + p) % 7],
    intensity: [6, 8, 0, 6, 7, 5, 4][i],
    context: patient.role === 'child_patient' ? 'Estaba en casa con mi familia después de la escuela.' : 'Estaba en el trabajo y tenía varias tareas pendientes.',
    associated_thought: patient.role === 'child_patient' ? 'Pensé que quería contar lo que me pasó.' : 'Pensé que necesitaba hacer una cosa a la vez.',
    behavior: 'Me tomé un momento y hablé con alguien de confianza.',
    coping_strategy: 'Escribir lo que siento y pedir compañía.',
    current_feeling: 'Ahora me siento más acompañado y puedo seguir con mi día.',
    recorded_at: daysAgo(i, 9 + p), created_at: daysAgo(i, 9 + p),
  })));
  return { patients, entries, notes: [], appointments: [
    { id: 'appointment-1', patient_id: patients[0].id, starts_at: daysAgo(0, 10), duration: 50, mode: 'Presencial' },
    { id: 'appointment-2', patient_id: patients[1].id, starts_at: daysAgo(0, 14), duration: 45, mode: 'Videollamada' },
    { id: 'appointment-3', patient_id: patients[2].id, starts_at: daysAgo(-1, 9), duration: 50, mode: 'Presencial' },
  ] };
}
const DEMO_KEY = 'clearmind:demo:v2';
export function demoData() {
  try { const data = JSON.parse(localStorage.getItem(DEMO_KEY)); if (Array.isArray(data?.entries) && Array.isArray(data?.patients) && Array.isArray(data?.appointments) && Array.isArray(data?.notes)) return data; } catch { /* Start a fresh fictitious dataset if storage is unavailable. */ }
  return seed();
}
function demoWrite(collection, item) {
  const data = demoData();
  const row = { ...item, id: crypto.randomUUID(), created_at: new Date().toISOString() };
  data[collection].unshift(row); localStorage.setItem(DEMO_KEY, JSON.stringify(data)); return row;
}
function requireClient() { if (!supabase) throw new Error('La conexión con Supabase todavía no está configurada.'); }
function unwrap(result) { if (result.error) throw result.error; return result.data || []; }
export async function loadWorkspace({ demo, professional, userId }) {
  if (demo) {
    const data = demoData(); data.entries.sort((a, b) => b.recorded_at.localeCompare(a.recorded_at));
    return { ...data, features: { appointments: true, notes: true }, consentActive: true, followupActive: professional || data.patients.find(patient => patient.id === userId)?.status !== 'paused',
      entries: professional ? data.entries : data.entries.filter((entry) => entry.patient_id === userId),
      notes: professional ? data.notes : [], appointments: professional ? data.appointments : data.appointments.filter((item) => item.patient_id === userId) };
  }
  requireClient();
  const recordsQuery = supabase.from('emotional_records').select('*').order('recorded_at', { ascending: false });
  const coreQueries = professional
    ? [recordsQuery, supabase.from('therapist_patients').select('patient:patients!therapist_patients_patient_id_fkey(user_id,status,service_line,profile:profiles!patients_user_id_fkey(id,full_name,role))').eq('therapist_id', userId).eq('status', 'active')]
    : [recordsQuery.eq('patient_id', userId), supabase.from('consent_events').select('event_type,created_at,id').eq('patient_id', userId).eq('consent_type', 'emotional_data_processing').order('created_at', { ascending: false }).order('id', { ascending: false }).limit(1), supabase.from('patients').select('status').eq('user_id', userId).single()];
  // Optional modules never block the primary diary if their extra tables are absent.
  const [core, appointmentResult, noteResult] = await Promise.all([
    Promise.all(coreQueries),
    supabase.from('appointments').select('*').order('starts_at'),
    professional ? supabase.from('clinical_notes').select('*').order('created_at', { ascending: false }) : Promise.resolve({ data: [], error: null }),
  ]);
  const [entries, related, patientStatus] = core.map(unwrap);
  return { entries, patients: professional ? related.map(({ patient }) => patient?.profile ? { ...patient.profile, display_name: patient.profile.full_name, service_line: patient.service_line, status: patient.status } : null).filter(Boolean) : [],
    consentActive: professional ? null : related[0]?.event_type === 'accepted',
    followupActive: professional ? true : patientStatus?.status === 'active',
    appointments: appointmentResult.error ? [] : appointmentResult.data || [], notes: noteResult.error ? [] : noteResult.data || [],
    features: { appointments: !appointmentResult.error, notes: professional && !noteResult.error } };
}
export async function saveEntry(demo, entry) {
  const payload = recordPayload(entry);
  if (demo) {
    if (demoData().patients.find(patient => patient.id === payload.patient_id)?.status === 'paused') throw new Error('Tu seguimiento está pausado. Contactá a tu psicóloga para reactivarlo.');
    return demoWrite('entries', payload);
  }
  requireClient();
  const result = await supabase.from('emotional_records').insert(payload).select().single();
  if (result.error?.code === '42501') throw new Error('No se pudo guardar: verificá que tu ficha de paciente y el consentimiento de tratamiento de datos estén activos.');
  return unwrap(result);
}
export async function saveNote(demo, note) {
  if (demo) return demoWrite('notes', note);
  requireClient(); return unwrap(await supabase.from('clinical_notes').insert(note).select().single());
}
export async function saveAppointment(demo, appointment) {
  if (demo) return demoWrite('appointments', appointment);
  requireClient(); return unwrap(await supabase.from('appointments').insert(appointment).select().single());
}
