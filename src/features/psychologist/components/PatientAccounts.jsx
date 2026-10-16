import { useCallback, useState } from 'react';
import { KeyRound, Plus, RefreshCw } from 'lucide-react';
import Modal from '../../../components/workspace/Modal';
import { localDay } from '../../workspace/data';
import TemporaryPasswordFields from './TemporaryPasswordFields';
import { createPatientAccount, loadPatientAccounts, needsRepresentative, resetPatientPassword, setFollowupStatus } from '../services/accounts';
import { loadCareTeam } from '../services/careTeam';

function statusLabel(account) {
  if (!account.credentials_ready_at) return 'Alta pendiente · reintentá desde Agregar paciente';
  if (account.simulated) return account.password_change_required ? 'Simulada · cambio de contraseña pendiente' : 'Cuenta ficticia';
  return account.password_change_required ? 'Cambio de contraseña pendiente' : 'Acceso habilitado';
}

export default function PatientAccounts({ demo, onChanged, userId, name }) {
  const [adding, setAdding] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [invitations, setInvitations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(null);
  const [program, setProgram] = useState('clearmind');
  const [birth, setBirth] = useState('');
  const [team, setTeam] = useState([]);
  const [teamError, setTeamError] = useState('');
  const [therapistId, setTherapistId] = useState(userId);
  const representative = Boolean(birth) && needsRepresentative(birth, program);
  const refresh = useCallback(async () => {
    setLoading(true); setError('');
    try { setInvitations(await loadPatientAccounts(demo, userId)); } catch (error) { setError(error.message); } finally { setLoading(false); }
  }, [demo, userId]);

  async function openAdd() {
    setProgram('clearmind'); setBirth(''); setFormError(''); setTherapistId(userId); setTeam([]); setTeamError(''); setAdding(true);
    try { setTeam(await loadCareTeam(demo)); } catch (error) { setTeamError(error.message); }
  }

  async function submit(event) {
    event.preventDefault();
    const patient = Object.fromEntries(new FormData(event.currentTarget));
    if (patient.temporary_password !== patient.password_confirmation) { setFormError('Las contraseñas no coinciden.'); return; }
    setSaving(true); setFormError(''); setNotice('');
    try {
      await createPatientAccount(demo, { ...patient, assigned_psychologist_id: team.length ? therapistId : undefined }, patient.temporary_password, userId);
      setAdding(false); setExpanded(true);
      setNotice((demo ? 'Cuenta ficticia creada. La demo no guarda contraseñas ni crea accesos reales.' : 'Cuenta creada. Entregale el correo y la contraseña temporal al paciente; deberá cambiarla al ingresar.') + (therapistId !== userId ? ` Quedó asignado a ${team.find(row => row.id === therapistId)?.full_name}; aparecerá en su lista de pacientes.` : ''));
      await onChanged(); await refresh();
    } catch (error) { setFormError(error.message); setExpanded(true); await refresh(); await onChanged(); } finally { setSaving(false); }
  }
  async function submitReset(event) {
    event.preventDefault(); setFormError('');
    const form = new FormData(event.currentTarget);
    if (form.get('temporary_password') !== form.get('password_confirmation')) { setFormError('Las contraseñas no coinciden.'); return; }
    setSaving(true);
    try {
      await resetPatientPassword(demo, resetting.patient_id, form.get('temporary_password'));
      setResetting(null); setNotice(demo ? 'Restablecimiento simulado. No se guardó ninguna contraseña.' : 'Contraseña temporal restablecida. Entregásela al paciente; deberá cambiarla al ingresar.');
      await refresh();
    } catch (error) { setFormError(error.message); } finally { setSaving(false); }
  }
  return <section className="accounts-section" aria-label="Gestión de cuentas de pacientes">
    <div className="accounts-toolbar"><button className="cm-button primary" onClick={openAdd}><Plus size={17} />Agregar paciente</button><button className="cm-button subtle" aria-expanded={expanded} onClick={() => { if (!expanded) void refresh(); setExpanded(value => !value); }}><KeyRound size={16} />Cuentas de pacientes</button></div>
    {notice && <p className="success-notice" role="status">{notice}</p>}
    {expanded && <div className="panel invitation-panel"><div className="panel-heading"><div><h2>Acceso a su espacio</h2><p>Creá accesos y restablecé contraseñas temporales desde tu consultorio.</p></div><button className="icon-button" aria-label="Actualizar cuentas" onClick={refresh} disabled={loading}><RefreshCw size={17} /></button></div>
      {error && <p className="error-text account-message" role="alert">{error}</p>}
      {loading ? <p className="account-message" role="status">Cargando cuentas…</p> : <ul className="invitation-list">{invitations.map(invitation => <li key={invitation.id || invitation.patient_id}><div><strong>{invitation.full_name}</strong><span>{invitation.email}</span><small>{statusLabel(invitation)}</small>{invitation.guardian_name && <small>Contacto del representante registrado · verificación por completar</small>}</div>{invitation.patient_id && <button className="cm-button subtle" onClick={() => { setFormError(''); setResetting(invitation); }}>Restablecer contraseña</button>}</li>)}</ul>}
      {!loading && !error && !invitations.length && <p className="account-message muted">Todavía no hay cuentas. Agregá un paciente para comenzar.</p>}
    </div>}
    {adding && <Modal title="Agregar paciente" onClose={() => { if (!saving) setAdding(false); }}><form className="cm-form modal-body-content" onSubmit={submit}>
      <p className="muted">Creá su ficha y establecé una contraseña temporal.</p>
      {demo && <p className="notice">Usá datos ficticios. La demo no crea accesos reales ni guarda contraseñas.</p>}
      <fieldset disabled={saving} className="account-fields">
        <label htmlFor="patient-full-name">Nombre completo del paciente</label><input id="patient-full-name" name="full_name" autoComplete="off" required minLength={2} maxLength={150} />
        <label htmlFor="patient-email">Correo de acceso del paciente</label><input id="patient-email" name="email" type="email" autoComplete="off" maxLength={254} required /><small>Usá un correo exclusivo para esta cuenta.</small>
        <div className="form-row"><div><label htmlFor="patient-birth">Fecha de nacimiento</label><input id="patient-birth" name="date_of_birth" type="date" min="1900-01-01" max={localDay(new Date())} value={birth} onChange={event => setBirth(event.target.value)} required /></div><div><label htmlFor="patient-program">Programa</label><select id="patient-program" name="service_line" value={program} onChange={event => setProgram(event.target.value)}><option value="clearmind">Adultos</option><option value="clearmind_kids">Kids</option></select></div></div>
        <label htmlFor="patient-psychologist">Psicólogo responsable</label><select id="patient-psychologist" value={therapistId || ''} onChange={event => setTherapistId(event.target.value)} required>{team.length ? team.map(row => <option key={row.id} value={row.id}>{row.full_name}{row.id === userId ? ' (vos)' : ''}</option>) : <option value={userId}>{name || 'Vos'}</option>}</select>
        {teamError && <p className="notice">{teamError} Podés crear el paciente asignado a vos.</p>}
        {representative && <div className="guardian-fields"><h3 className="small-heading">Contacto del representante</h3><label htmlFor="guardian-name">Nombre del representante</label><input id="guardian-name" name="guardian_name" minLength={2} maxLength={150} required /><label htmlFor="guardian-email">Correo del representante</label><input id="guardian-email" name="guardian_email" type="email" maxLength={254} required /><label htmlFor="guardian-relationship">Vínculo con el paciente</label><select id="guardian-relationship" name="guardian_relationship" required defaultValue=""><option value="" disabled>Elegí un vínculo</option><option value="mother">Madre</option><option value="father">Padre</option><option value="guardian">Tutor/a legal</option><option value="other">Otro</option></select><p className="notice">Este contacto queda pendiente de verificación. El representante necesita su propio acceso y completar el consentimiento antes de habilitar registros del menor.</p></div>}
        <TemporaryPasswordFields />
      </fieldset>
      <p className="notice">El paciente quedará asignado al profesional seleccionado. Los consentimientos se completan por separado.</p>
      {formError && <p className="error-text" role="alert">{formError}</p>}
      <button className="cm-button primary" disabled={saving}>{saving ? 'Creando cuenta…' : demo ? 'Simular creación de cuenta' : 'Crear cuenta'}<KeyRound size={16} /></button>
    </form></Modal>}
    {resetting && <Modal title="Restablecer contraseña" onClose={() => { if (!saving) setResetting(null); }}><form className="cm-form modal-body-content" onSubmit={submitReset}><p><strong>{resetting.full_name}</strong><br /><span className="muted">{resetting.email}</span></p><p className="notice">La contraseña anterior dejará de servir para iniciar sesión. El paciente deberá cambiar la nueva contraseña temporal antes de acceder a su diario terapéutico.</p><TemporaryPasswordFields prefix="reset" disabled={saving} />{formError && <p className="error-text" role="alert">{formError}</p>}<button className="cm-button primary" disabled={saving}>{saving ? 'Guardando…' : 'Guardar contraseña temporal'}</button></form></Modal>}
  </section>;
}

export function FollowupControl({ demo, patient, onChanged }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const paused = patient.status === 'paused';
  async function toggle() {
    setSaving(true); setError('');
    const status = paused ? 'active' : 'paused';
    try { await setFollowupStatus(demo, patient.id, status); await onChanged(status); } catch (error) { setError(error.message); } finally { setSaving(false); }
  }
  return <div className="followup-control"><p>{paused ? 'Seguimiento pausado. Puede consultar su historial; los nuevos registros están deshabilitados.' : 'Seguimiento activo. Al pausarlo se conserva el historial y se deshabilitan nuevos registros.'}</p><button className="cm-button subtle" disabled={saving || patient.status === 'closed'} onClick={toggle}>{saving ? 'Guardando…' : paused ? 'Reactivar seguimiento' : 'Pausar seguimiento'}</button>{error && <p className="error-text" role="alert">{error}</p>}</div>;
}
