import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, Search, Users } from 'lucide-react';
import Brand from '../../../components/workspace/Brand';
import LogoutButton from '../../../components/common/LogoutButton';
import Modal from '../../../components/workspace/Modal';
import PsychologistAssignment from '../../psychologist/components/PsychologistAssignment';
import { loadAssignments, loadCareTeam } from '../../psychologist/services/careTeam';

export default function AdminDashboard({ demo = false }) {
  const [team, setTeam] = useState([]);
  const [patients, setPatients] = useState([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [selectedId, setSelectedId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const refresh = useCallback(async () => {
    setLoading(true); setError('');
    try { const [team, patients] = await Promise.all([loadCareTeam(demo), loadAssignments(demo)]); setTeam(team); setPatients(patients); }
    catch (error) { setError(error.message); } finally { setLoading(false); }
  }, [demo]);
  useEffect(() => {
    let active = true;
    Promise.all([loadCareTeam(demo), loadAssignments(demo)]).then(([team, patients]) => { if (active) { setTeam(team); setPatients(patients); } }).catch(error => { if (active) setError(error.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [demo]);
  const selected = patients.find(row => row.patient_id === selectedId);
  const visible = patients.filter(row => row.full_name.toLocaleLowerCase().includes(search.toLocaleLowerCase()) && (filter === 'all' || (filter === 'unassigned' ? !row.therapist_id : row.therapist_id === filter)));
  return <main className="admin-workspace">
    <header className="admin-header"><Brand /><div>{demo ? <Link to="/demo/psicologa" className="cm-button subtle">Volver a la demo profesional</Link> : <LogoutButton />}</div></header>
    {demo && <p className="notice">Administración de demostración · solo datos ficticios.</p>}
    <div className="page-heading"><div><div className="eyebrow">ADMINISTRACIÓN</div><h1>Un equipo para acompañar.</h1><p>Organizá los profesionales y la asignación de pacientes del consultorio.</p></div><button className="cm-button subtle" onClick={refresh} disabled={loading}><RefreshCw size={17} />Actualizar</button></div>
    {notice && <p className="success-notice" role="status">{notice}</p>}
    {error && <p className="error-notice" role="alert">{error}</p>}
    {loading ? <p role="status">Cargando equipo y asignaciones…</p> : <>
      <section className="panel"><div className="panel-heading"><div><h2><Users size={20} /> Equipo de psicología</h2><p>{team.length} {team.length === 1 ? 'profesional registrado' : 'profesionales registrados'}. Cada profesional entra con su propia cuenta.</p></div></div><ul className="invitation-list">{team.map(row => <li key={row.id}><strong>{row.full_name}</strong><span>{patients.filter(patient => patient.therapist_id === row.id).length} pacientes asignados</span></li>)}</ul><p className="account-message muted">Para incorporar profesionales, la persona que administra Supabase crea su cuenta y habilita el rol de psicólogo.</p></section>
      <section className="panel"><div className="panel-heading"><div><h2>Asignaciones de pacientes</h2><p>Esta vista muestra datos administrativos. Los diarios y registros se consultan desde la cuenta del psicólogo responsable.</p></div></div>
        <div className="filter-bar"><label className="search-input"><Search size={17} /><input aria-label="Buscar paciente para asignar" placeholder="Buscar paciente…" value={search} onChange={event => setSearch(event.target.value)} /></label><select className="compact-select" aria-label="Filtrar por psicólogo" value={filter} onChange={event => setFilter(event.target.value)}><option value="all">Todos los profesionales</option><option value="unassigned">Sin asignar</option>{team.map(row => <option key={row.id} value={row.id}>{row.full_name}</option>)}</select></div>
        <div className="table-scroll"><table className="patients-table"><thead><tr><th>Paciente</th><th>Programa</th><th>Psicólogo responsable</th><th>Asignación</th></tr></thead><tbody>{visible.map(row => <tr key={row.patient_id}><td>{row.full_name}{row.status !== 'active' && <small className="followup-badge">{row.status === 'paused' ? 'Seguimiento pausado' : 'Seguimiento cerrado'}</small>}</td><td>{row.service_line === 'clearmind_kids' ? 'Kids' : 'Adultos'}</td><td>{row.therapist_name || 'Sin asignar'}</td><td><button className="cm-button subtle" disabled={row.status === 'closed'} onClick={() => setSelectedId(row.patient_id)}>{row.therapist_id ? 'Cambiar psicólogo' : 'Asignar psicólogo'}</button></td></tr>)}</tbody></table>{!visible.length && <p className="account-message muted">No hay pacientes para este filtro.</p>}</div>
      </section>
    </>}
    {selected && <Modal title={selected.full_name} onClose={() => setSelectedId(null)}><div className="modal-body-content"><PsychologistAssignment key={`${selected.patient_id}:${selected.therapist_id}`} demo={demo} admin patient={{ id: selected.patient_id, status: selected.status }} currentId={selected.therapist_id} onChanged={async () => { setSelectedId(null); setNotice('Asignación actualizada.'); await refresh(); }} /></div></Modal>}
  </main>;
}
