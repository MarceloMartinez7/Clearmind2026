import { useEffect, useState } from 'react';
import { assignPsychologist, loadCareTeam } from '../services/careTeam';

export default function PsychologistAssignment({ demo, patient, currentId, admin = false, onChanged }) {
  const [team, setTeam] = useState([]);
  const [target, setTarget] = useState(currentId || '');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    loadCareTeam(demo).then(rows => { if (active) { setTeam(rows); setError(''); } }).catch(error => { if (active) setError(error.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [demo, attempt]);
  async function submit(event) {
    event.preventDefault();
    if (!confirming || saving || !target || target === currentId) return;
    setSaving(true); setError('');
    try { await assignPsychologist(demo, patient.id, target, currentId, admin ? 'demo-admin' : currentId); await onChanged(); }
    catch (error) { setError(error.message); } finally { setSaving(false); }
  }
  const next = team.find(row => row.id === target);
  return <form className="cm-form assignment-control" onSubmit={submit}>
    <h3 className="small-heading">Psicólogo responsable</h3>
    <p className="muted">{currentId ? `Actual: ${team.find(row => row.id === currentId)?.full_name || 'profesional asignado'}.` : 'Este paciente todavía no tiene un profesional asignado.'} Cada paciente tiene un responsable a la vez.</p>
    {loading ? <p role="status">Cargando equipo…</p> : <>
      <label htmlFor={`psychologist-${patient.id}`}>Asignar psicólogo</label>
      <select id={`psychologist-${patient.id}`} value={target} required disabled={saving || !team.length || patient.status === 'closed'} onChange={event => { setTarget(event.target.value); setConfirming(false); }}>
        <option value="" disabled>Elegí un profesional</option>{team.map(row => <option key={row.id} value={row.id}>{row.full_name}</option>)}
      </select>
      {confirming ? <div className="notice"><p>Asignar a <strong>{next?.full_name}</strong> permite que lea el historial emocional y el diario. {admin ? 'El profesional anterior dejará de tener acceso al paciente.' : 'El paciente saldrá de tu lista y dejarás de acceder a su historial.'} Las notas privadas y las citas conservan su autor; las citas no se trasladan a la agenda del nuevo profesional.</p><div className="assignment-actions"><button className="cm-button primary" disabled={saving}>{saving ? 'Asignando…' : 'Confirmar asignación'}</button><button type="button" className="cm-button subtle" disabled={saving} onClick={() => setConfirming(false)}>Cancelar</button></div></div> : <button type="button" className="cm-button subtle" disabled={!target || target === currentId || saving || patient.status === 'closed'} onClick={() => setConfirming(true)}>Cambiar asignación</button>}
    </>}
    {error && <p className="error-text" role="alert">{error}<button type="button" className="text-button" onClick={() => { setLoading(true); setAttempt(value => value + 1); }}>Actualizar equipo</button></p>}
  </form>;
}
