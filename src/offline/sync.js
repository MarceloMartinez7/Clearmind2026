import { supabase } from '../services/supabase/client';
import { isNetworkError, operations, putOperation, readOperation, readState, removeOperation } from './storage';

const tables = { entries: 'emotional_records', diaries: 'patient_diary_entries', notes: 'clinical_notes', appointments: 'appointments' };
const running = new Map();
export const pendingLabel = status => status === 'blocked' ? 'Guardado aquí · requiere revisión' : 'Guardado aquí · pendiente de enviar';
export function mergeOperations(data, ops, owner) {
  const result = { ...data };
  for (const collection of Object.keys(tables)) {
    // Preserve only imported events already supplied by this owner's workspace.
    // Outbox payloads cannot opt out of assignment checks by claiming a source.
    const calendarRows = new Set(collection === 'appointments' && owner
      ? (data[collection] || []).filter(row => row.source === 'google' && row.psychologist_id === owner) : []);
    const rows = new Map((data[collection] || []).map(row => [row.client_entry_id || row.id, row]));
    for (const op of ops.filter(item => item.collection === collection)) {
      if (!rows.has(op.id) || rows.get(op.id).sync_status) rows.set(op.id, { ...op.payload, ...(op.serverRow || {}), id: op.serverRow?.id || op.id, created_at: op.serverRow?.created_at || op.createdAt, sync_status: op.status === 'sent' ? undefined : op.status });
    }
    const time = row => collection === 'entries' ? row.recorded_at : collection === 'appointments' ? row.starts_at : row.written_at || row.created_at;
    // Retain pending work in the outbox, but never reintroduce a transferred
    // patient's clinical content into a refreshed professional workspace.
    const visible = [...rows.values()].filter(row => data.workspaceRole !== 'psychologist' || calendarRows.has(row) || data.patients.some(patient => patient.id === row.patient_id));
    result[collection] = visible.sort((a, b) => String(time(b)).localeCompare(String(time(a))));
  }
  return result;
}
function rejection(error, op) {
  if (['PGRST301', 'PGRST303'].includes(error.code) || error.status === 401) return 'Volvé a iniciar sesión en esta cuenta para enviar lo pendiente.';
  if (op.collection === 'appointments' && new Date(op.payload.starts_at) <= new Date()) return 'La fecha de esta sesión ya pasó. Revisá la agenda antes de programar una nueva.';
  if (error.code === '42501') return 'No se pudo enviar: verificá el consentimiento, seguimiento, contraseña y asignación con tu psicóloga.';
  if (['PGRST204', 'PGRST205', '42703'].includes(error.code)) return 'La app necesita actualizar su módulo de sincronización. Contactá a la persona encargada.';
  return 'El servidor no aceptó este envío. Conservamos el contenido en este dispositivo para revisarlo y reintentar.';
}
function sameSubmission(row, payload) {
  return row && Object.entries(payload).every(([key, value]) => ['written_at', 'recorded_at', 'starts_at'].includes(key) ? new Date(row[key]).getTime() === new Date(value).getTime() : JSON.stringify(row[key]) === JSON.stringify(value));
}
function existingSubmission(op, owner) {
  return supabase.from(tables[op.collection]).select('*').eq('client_entry_id', op.id).eq(op.collection === 'notes' || op.collection === 'appointments' ? 'psychologist_id' : 'patient_id', owner).maybeSingle();
}
async function upload(owner, retryBlocked) {
  if (!supabase || navigator.onLine === false) return;
  const { data, error } = await supabase.auth.getSession();
  if (error || data.session?.user.id !== owner) return;
  for (const op of await operations(owner)) {
    if (op.status === 'sent' || (op.status === 'blocked' && !retryBlocked)) continue;
    if (navigator.onLine === false) break;
    // A session can change in another tab while the queue is being drained.
    const current = await readState('active');
    if (current?.id !== owner) break;
    let result;
    try {
      if (op.attempted) {
        // Confirm an uncertain earlier response before re-inserting. This
        // also works when a previously scheduled session has since passed.
        const existing = await existingSubmission(op, owner);
        if (existing.error && isNetworkError(existing.error)) break;
        if (sameSubmission(existing.data, op.payload)) { await putOperation({ ...op, status: 'sent', serverRow: existing.data, message: '' }); continue; }
      }
      await putOperation({ ...op, attempted: true });
      result = await supabase.from(tables[op.collection]).insert(op.payload).select().single();
      if (result.error?.code === '23505') {
        const existing = await existingSubmission(op, owner);
        // A retry after a lost response is acknowledged only if it is exactly
        // the same submission, never merely another row with the same key.
        if (sameSubmission(existing.data, op.payload)) result = existing;
      }
    } catch (error) { result = { error }; }
    if (result.error) {
      if (isNetworkError(result.error) || isNetworkError({ status: result.status })) break;
      const message = rejection({ ...result.error, status: result.status || result.error.status }, op);
      if (op.status !== 'blocked' || op.message !== message) await putOperation({ ...op, status: 'blocked', message });
      continue;
    }
    await putOperation({ ...op, status: 'sent', serverRow: result.data, message: '' });
  }
}
export function syncPending(owner, { retryBlocked = false } = {}) {
  if (!owner || navigator.onLine === false) return Promise.resolve();
  if (running.has(owner)) return running.get(owner);
  const task = () => upload(owner, retryBlocked);
  const promise = (navigator.locks ? navigator.locks.request(`clearmind-sync:${owner}`, task) : task()).finally(() => { running.delete(owner); });
  running.set(owner, promise);
  return promise;
}
export async function savePersistent(collection, payload, owner) {
  if (!supabase) throw new Error('La conexión con Supabase todavía no está configurada.');
  const active = await readState('active');
  if (active?.id !== owner) throw new Error('Volvé a iniciar sesión en tu cuenta antes de guardar.');
  const snapshot = await readState(`workspace:${owner}`);
  if (!snapshot) throw new Error('Abrí tu espacio con conexión al menos una vez antes de guardar sin internet.');
  if (collection === 'entries' || collection === 'diaries') {
    if (!snapshot.consentActive || !snapshot.followupActive) throw new Error('Para guardar, tu consentimiento y seguimiento deben estar activos.');
    if (collection === 'diaries' && !snapshot.features.diary) throw new Error('El diario terapéutico todavía no está habilitado.');
  }
  const id = crypto.randomUUID(); const createdAt = new Date().toISOString();
  const op = { id, owner, collection, payload: { ...payload, client_entry_id: id, ...(collection === 'diaries' ? { written_at: createdAt } : {}) }, createdAt, status: 'pending' };
  await putOperation(op);
  // Request browser persistence as a best effort; a denial never makes a
  // successful IndexedDB transaction look like a failed save.
  navigator.storage?.persist?.().catch(() => {});
  if (navigator.onLine !== false) {
    try { await syncPending(owner); } catch { /* Durable local copy survives transient or storage read failures. */ }
  }
  const saved = await readOperation(id);
  if (saved?.status === 'blocked') {
    // A definite foreground rejection leaves the form intact, rather than
    // creating a second pending copy when the patient presses Save again.
    await removeOperation(id);
    throw new Error(`${saved.message} Tu texto sigue aquí.`);
  }
  const confirmed = saved?.serverRow || (await readState(`workspace:${owner}`))?.[collection]?.find(row => row.client_entry_id === id);
  return confirmed || { ...op.payload, id, created_at: createdAt, sync_status: 'pending' };
}
