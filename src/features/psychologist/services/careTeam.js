import { supabase } from '../../../services/supabase/client';
import { demoData } from '../../workspace/data';
import { removeCachedPatient } from '../../../offline/storage';

export const demoTeam = [
  { id: 'demo-psychologist', full_name: 'Dra. Isabel Rivas' },
  { id: 'demo-psychologist-2', full_name: 'Lic. Ana Morales' },
];
async function rpc(name, params) {
  if (!supabase || navigator.onLine === false) throw new Error('La gestión del equipo y las asignaciones necesita conexión a internet.');
  const { data, error } = await supabase.rpc(name, params);
  if (error) {
    const messages = {
      forbidden: 'No tenés permiso para cambiar esta asignación.',
      assignment_changed: 'La asignación cambió mientras tenías abierta la ficha. Actualizá la lista antes de continuar.',
      invalid_psychologist: 'El profesional seleccionado ya no está disponible. Actualizá el equipo.',
      patient_unavailable: 'El paciente no está disponible para asignación.',
      account_busy: 'Primero completá el alta o el restablecimiento de contraseña del paciente.',
    };
    throw new Error(messages[error.message] || 'No pudimos completar la solicitud. Verificá la conexión y la instalación del módulo de equipo.');
  }
  return data;
}
export async function loadCareTeam(demo) {
  return demo ? demoTeam : (await rpc('list_care_team')) || [];
}
export async function loadAssignments(demo) {
  if (!demo) return (await rpc('list_patient_assignments')) || [];
  return demoData().patients.map(patient => ({ patient_id: patient.id, full_name: patient.display_name, service_line: patient.role === 'child_patient' ? 'clearmind_kids' : 'clearmind', status: patient.status || 'active', therapist_id: patient.therapist_id, therapist_name: demoTeam.find(row => row.id === patient.therapist_id)?.full_name }));
}
export async function assignPsychologist(demo, patientId, therapistId, previousId, actorId = 'demo-psychologist') {
  if (!demo) {
    await rpc('assign_patient_psychologist', { p_patient_id: patientId, p_therapist_id: therapistId, p_expected_therapist_id: previousId || null });
    if (previousId && previousId !== therapistId) await removeCachedPatient(previousId, patientId);
    return;
  }
  const data = demoData(); const patient = data.patients.find(row => row.id === patientId);
  if (!patient || !demoTeam.some(row => row.id === therapistId)) throw new Error('Paciente o profesional no disponible.');
  if (patient.therapist_id !== previousId) throw new Error('La asignación cambió. Actualizá la lista.');
  if (actorId !== 'demo-admin' && patient.therapist_id !== actorId) throw new Error('No tenés permiso para cambiar esta asignación.');
  patient.therapist_id = therapistId;
  localStorage.setItem('clearmind:demo:v2', JSON.stringify(data));
}
