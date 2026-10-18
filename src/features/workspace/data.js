import { supabase } from '../../services/supabase/client';
import { recordPayload } from './recordModel';
import { diaryPayload } from './diaryModel';
import { cacheWorkspace, isNetworkError, operations, readState } from '../../offline/storage';
import { mergeOperations, savePersistent, syncPending } from '../../offline/sync';
import { calendarAppointments, demoCalendar } from '../psychologist/services/googleCalendar';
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
  return { patients, entries, diaries: [], notes: [], appointments: [
    { id: 'appointment-1', patient_id: patients[0].id, starts_at: daysAgo(0, 10), duration: 50, mode: 'Presencial' },
    { id: 'appointment-2', patient_id: patients[1].id, starts_at: daysAgo(0, 14), duration: 45, mode: 'Videollamada' },
    { id: 'appointment-3', patient_id: patients[2].id, starts_at: daysAgo(-1, 9), duration: 50, mode: 'Presencial' },
  ] };
}
const DEMO_KEY = 'clearmind:demo:v2';
export function demoData() {
  let result;
  try { const data = JSON.parse(localStorage.getItem(DEMO_KEY)); if (Array.isArray(data?.entries) && Array.isArray(data?.patients) && Array.isArray(data?.appointments) && Array.isArray(data?.notes)) result = { ...data, diaries: Array.isArray(data.diaries) ? data.diaries : [] }; } catch { /* Start a fresh fictitious dataset if storage is unavailable. */ }
  result ||= seed();
  // Upgrade the existing demo without discarding any fictitious history.
  result.patients = result.patients.map(patient => ({ ...patient, therapist_id: patient.therapist_id || 'demo-psychologist' }));
  result.notes = result.notes.map(row => ({ ...row, psychologist_id: row.psychologist_id || 'demo-psychologist' }));
  result.appointments = result.appointments.map(row => ({ ...row, psychologist_id: row.psychologist_id || 'demo-psychologist' }));
  return result;
}
function demoWrite(collection, item) {
  const data = demoData();
  const row = { ...item, id: crypto.randomUUID(), created_at: new Date().toISOString() };
  data[collection].unshift(row); localStorage.setItem(DEMO_KEY, JSON.stringify(data)); return row;
}
function requireClient() { if (!supabase) throw new Error('La conexión con Supabase todavía no está configurada.'); }
function unwrap(result) { if (result.error) throw Object.assign(new Error(result.error.message), result.error, { status: result.status }); return result.data || []; }
async function loadServerWorkspace({ demo, professional, userId }) {
  if (demo) {
    const data = demoData(); data.entries.sort((a, b) => b.recorded_at.localeCompare(a.recorded_at));
    const assigned = data.patients.filter(patient => patient.therapist_id === userId);
    const canRead = row => professional ? assigned.some(patient => patient.id === row.patient_id) : row.patient_id === userId;
    const calendarOwner = professional ? userId : data.patients.find(patient => patient.id === userId)?.therapist_id;
    const imported = calendarAppointments((demoCalendar(calendarOwner).events || []).filter(row => professional || row.patient_id === userId), professional);
    return { ...data, features: { appointments: true, notes: true, diary: true }, diaryError: '', consentActive: true, followupActive: professional || data.patients.find(patient => patient.id === userId)?.status !== 'paused',
      workspaceRole: professional ? 'psychologist' : 'patient', patients: professional ? assigned : [],
      entries: data.entries.filter(canRead),
      diaries: data.diaries.filter(canRead).sort((a, b) => b.created_at.localeCompare(a.created_at)),
      notes: professional ? data.notes.filter(row => canRead(row) && row.psychologist_id === userId) : [], appointments: [...data.appointments.filter(row => professional ? canRead(row) && row.psychologist_id === userId : canRead(row)), ...imported] };
  }
  requireClient();
  const recordsQuery = supabase.from('emotional_records').select('*').order('recorded_at', { ascending: false });
  const coreQueries = professional
    ? [recordsQuery, supabase.from('therapist_patients').select('patient:patients!therapist_patients_patient_id_fkey(user_id,status,service_line,profile:profiles!patients_user_id_fkey(id,full_name,role))').eq('therapist_id', userId).eq('status', 'active')]
    : [recordsQuery.eq('patient_id', userId), supabase.from('consent_events').select('event_type,created_at,id').eq('patient_id', userId).eq('consent_type', 'emotional_data_processing').order('created_at', { ascending: false }).order('id', { ascending: false }).limit(1), supabase.from('patients').select('status').eq('user_id', userId).single()];
  // Optional modules never block emotional records if their extra tables are absent.
  const diaryQuery = supabase.from('patient_diary_entries').select('*').order('created_at', { ascending: false });
  const [core, appointmentResult, noteResult, diaryResult, googleResult] = await Promise.all([
    Promise.all(coreQueries),
    supabase.from('appointments').select('*').order('starts_at'),
    professional ? supabase.from('clinical_notes').select('*').order('created_at', { ascending: false }) : Promise.resolve({ data: [], error: null }),
    professional ? diaryQuery : diaryQuery.eq('patient_id', userId),
    professional ? supabase.from('google_calendar_events').select('*').eq('psychologist_id', userId).eq('cancelled', false).order('starts_at') : supabase.rpc('list_google_appointments'),
  ]);
  const [entries, related, patientStatus] = core.map(unwrap);
  for (const result of [appointmentResult, noteResult, diaryResult, googleResult]) if (result.error && isNetworkError({ ...result.error, status: result.status })) throw Object.assign(new Error(result.error.message), result.error, { status: result.status });
  return { workspaceRole: professional ? 'psychologist' : 'patient', entries, patients: professional ? related.map(({ patient }) => patient?.profile ? { ...patient.profile, display_name: patient.profile.full_name, service_line: patient.service_line, status: patient.status, therapist_id: userId } : null).filter(Boolean) : [],
    consentActive: professional ? null : related[0]?.event_type === 'accepted',
    followupActive: professional ? true : patientStatus?.status === 'active',
    appointments: [...(appointmentResult.error ? [] : appointmentResult.data || []), ...(googleResult.error ? [] : professional ? calendarAppointments(googleResult.data || []) : (googleResult.data || []).map(row => ({ ...row, source: 'google' })))], notes: noteResult.error ? [] : noteResult.data || [],
    diaries: diaryResult.error ? [] : diaryResult.data || [],
    diaryError: !diaryResult.error ? '' : ['PGRST205', '42P01'].includes(diaryResult.error.code) ? 'El diario terapéutico requiere habilitar el módulo del diario terapéutico en la base de datos. Contactá a la persona encargada de la app.' : 'No pudimos cargar el diario terapéutico. Revisá tu conexión y reintentá.',
    features: { appointments: !appointmentResult.error, googleCalendar: !googleResult.error, notes: professional && !noteResult.error, diary: !diaryResult.error } };
}
export async function loadCachedWorkspace(userId) {
  const cached = await readState(`workspace:${userId}`);
  if (!cached) throw new Error('Abrí tu espacio con internet al menos una vez para prepararlo para usar sin conexión.');
  return { ...mergeOperations(cached, await operations(userId), userId), offline: navigator.onLine === false };
}
export async function loadWorkspace(options) {
  if (options.demo) return loadServerWorkspace(options);
  if (!options.userId) throw new Error('Iniciá sesión para abrir tu espacio.');
  if (navigator.onLine === false) return loadCachedWorkspace(options.userId);
  try {
    await syncPending(options.userId).catch(() => {});
    const data = await loadServerWorkspace(options);
    try {
      await cacheWorkspace(options.userId, data);
      return { ...mergeOperations(data, await operations(options.userId), options.userId), cachedAt: new Date().toISOString(), offline: false };
    } catch { return { ...data, persistenceError: 'No pudimos preparar el almacenamiento sin conexión en este dispositivo. Revisá el espacio disponible.' }; }
  } catch (error) {
    if (!isNetworkError(error)) throw error;
    return { ...await loadCachedWorkspace(options.userId), offline: true };
  }
}
export async function saveDiaryEntry(demo, entry) {
  const payload = diaryPayload(entry);
  if (demo) {
    const patient = demoData().patients.find(patient => patient.id === payload.patient_id);
    if (!patient || (patient.status && patient.status !== 'active')) throw new Error('Tu seguimiento está pausado. Contactá a tu psicóloga para reactivarlo.');
    try { return demoWrite('diaries', payload); }
    catch { throw new Error('No pudimos guardar el diario terapéutico en este navegador. Tu texto sigue aquí; intentá de nuevo.'); }
  }
  return savePersistent('diaries', payload, payload.patient_id);
}
export async function saveEntry(demo, entry) {
  const payload = recordPayload(entry);
  if (demo) {
    if (demoData().patients.find(patient => patient.id === payload.patient_id)?.status === 'paused') throw new Error('Tu seguimiento está pausado. Contactá a tu psicóloga para reactivarlo.');
    return demoWrite('entries', payload);
  }
  return savePersistent('entries', payload, payload.patient_id);
}
export async function saveNote(demo, note) {
  if (demo) return demoWrite('notes', note);
  return savePersistent('notes', note, note.psychologist_id);
}
export async function saveAppointment(demo, appointment) {
  if (demo) return demoWrite('appointments', appointment);
  return savePersistent('appointments', appointment, appointment.psychologist_id);
}
