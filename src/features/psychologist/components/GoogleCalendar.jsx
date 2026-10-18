import { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarDays, Check, Link2, RefreshCw, Unplug } from 'lucide-react';
import { calendarAction, takeCalendarCallback } from '../services/googleCalendar';

export default function GoogleCalendar({ demo, userId, visible, onChanged }) {
  const [status, setStatus] = useState(null);
  const [calendars, setCalendars] = useState([]);
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const callbackTask = useRef(null);
  const refreshRef = useRef(onChanged);
  useEffect(() => { refreshRef.current = onChanged; }, [onChanged]);
  const load = useCallback(async () => {
    const next = await calendarAction(demo, userId, 'status');
    setStatus(next); setSelected(next.calendar_id || '');
    if (next.connected && !next.reconnect) {
      const result = await calendarAction(demo, userId, 'calendars');
      setCalendars(result.calendars);
    } else setCalendars([]);
    return next;
  }, [demo, userId]);
  useEffect(() => {
    let active = true;
    (async () => {
      // Share the single-use exchange across StrictMode effect replays.
      if (!callbackTask.current) {
        const callback = !demo ? takeCalendarCallback() : null;
        callbackTask.current = (async () => {
          if (!callback) return false;
          if (callback.error || !callback.code || !callback.state) throw new Error('La conexión con Google no se completó. Podés intentarlo nuevamente.');
          await calendarAction(false, userId, 'exchange', { code: callback.code, state: callback.state });
          return true;
        })();
      }
      const exchanged = await callbackTask.current;
      if (active && exchanged) setMessage('Cuenta conectada. Elegí el calendario de tus consultas.');
      if (active) await load();
    })().catch(error => { if (active) setError(error.message); }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [demo, userId, load]);
  useEffect(() => {
    if (demo || !status?.calendar_id || status.reconnect) return;
    const timer = setInterval(() => {
      if (navigator.onLine !== false && document.visibilityState !== 'hidden') load().catch(() => {});
    }, 60000);
    return () => clearInterval(timer);
  }, [demo, status?.calendar_id, status?.reconnect, load]);
  async function run(action) {
    setBusy(true); setError(''); setMessage('');
    try {
      if (action === 'authorize') {
        const result = await calendarAction(demo, userId, action);
        if (result.url) { window.location.assign(result.url); return; }
      } else await calendarAction(demo, userId, action, action === 'select' ? { calendar_id: selected } : {});
      await load(); await refreshRef.current(); setConfirmDisconnect(false);
      setMessage(action === 'disconnect' ? 'Calendario desconectado. Las citas de Google siguen en tu cuenta de Google.'
        : action === 'authorize' ? 'Cuenta de demostración conectada. Elegí un calendario.' : 'Agenda actualizada.');
    } catch (error) { setError(error.message); await load().catch(() => {}); }
    finally { setBusy(false); }
  }
  return <section className="panel google-calendar-panel" hidden={!visible} aria-label="Conexión con Google Calendar">
    <div className="panel-heading"><div><h2><CalendarDays size={18} /> Google Calendar {demo && <span className="program-badge">Demostración</span>}</h2><p>Seguí agendando en Google y consultá tus citas aquí.</p></div>{status?.connected && <span className="calendar-connected">{status.reconnect ? 'Requiere reconexión' : 'Cuenta conectada'}</span>}</div>
    <div className="calendar-content">
      {error && <p className="error-notice" role="alert">{error}<button className="text-button" disabled={busy} onClick={() => { setError(''); load().catch(error => setError(error.message)); }}>Reintentar</button></p>}
      {message && <p className="calendar-message" role="status"><Check size={16} />{message}</p>}
      {!status ? <p className="muted">{error ? 'La conexión todavía no está disponible.' : 'Consultando conexión…'}</p> : <>
        {!status.configured && <p className="notice">Falta configurar Google Calendar en el servidor. Contactá a la persona encargada de ClearMind.</p>}
        {(!status.connected || status.reconnect) && <><p>Conectá la cuenta donde llevás tus consultas. ClearMind pedirá permiso para leer calendarios y eventos.</p><button className="cm-button primary" disabled={busy || !status.configured} onClick={() => run('authorize')}><Link2 size={17} />{busy ? 'Conectando…' : status.reconnect ? 'Volver a conectar Google' : 'Conectar Google Calendar'}</button></>}
        {status.connected && !status.reconnect && <>
          <div className="calendar-selection"><label htmlFor="google-calendar-choice">Calendario de consultas</label><div><select id="google-calendar-choice" value={selected} disabled={busy} onChange={event => setSelected(event.target.value)}><option value="">Elegí un calendario</option>{calendars.map(row => <option key={row.id} value={row.id}>{row.name}{row.primary ? ' · Principal' : ''}</option>)}</select><button className="cm-button primary" disabled={busy || !selected || selected === status.calendar_id} onClick={() => run('select')}>{busy ? 'Actualizando…' : 'Usar calendario'}</button></div></div>
          {status.calendar_id && <><p className="muted">{status.last_synced_at ? `Última actualización: ${new Date(status.last_synced_at).toLocaleString('es-NI')}` : 'La primera actualización está pendiente.'} {demo ? 'Las actualizaciones se simulan en esta demo.' : 'Se actualiza cada cinco minutos, incluso con ClearMind cerrado.'}</p><p className="muted">Se consultan los últimos 30 días y los próximos 180 días. Modificá o cancelá las citas desde Google.</p></>}
          {selected && status.calendar_id && selected !== status.calendar_id && <p className="notice">Al cambiar de calendario, se quitarán los eventos importados y sus vínculos actuales. Los eventos del calendario elegido se importarán sin paciente asignado.</p>}
          {status.sync_error && <p className="error-notice" role="alert">{status.sync_error}</p>}
          <p className="notice">Los eventos sin vincular solo aparecen en tu agenda. Vinculá cada consulta con su paciente para mostrarle su próxima sesión. Las notas y los diarios permanecen en ClearMind.</p>
        </>}
        {status.connected && <div className="calendar-actions">{status.calendar_id && !status.reconnect && <button className="cm-button subtle" disabled={busy} onClick={() => run('sync')}><RefreshCw size={16} />Actualizar ahora</button>}<button className="cm-button subtle" disabled={busy} onClick={() => setConfirmDisconnect(true)}><Unplug size={16} />Desconectar</button></div>}
        {confirmDisconnect && <div className="notice"><p>Se quitarán de ClearMind los eventos importados y sus vínculos con pacientes. Si volvés a conectar, tendrás que vincularlos nuevamente. Para retirar también el permiso de Google, administrá las conexiones desde tu Cuenta de Google.</p><div className="calendar-actions"><button className="cm-button primary" disabled={busy} onClick={() => run('disconnect')}>Confirmar desconexión</button><button className="cm-button subtle" disabled={busy} onClick={() => setConfirmDisconnect(false)}>Volver</button></div></div>}
      </>}
    </div>
  </section>;
}

export function GoogleEventLink({ demo, userId, appointment, patients, onChanged }) {
  const [patient, setPatient] = useState(appointment.patient_id || '');
  const [mode, setMode] = useState(appointment.mode || 'Presencial');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save(event) {
    event.preventDefault(); setBusy(true); setError('');
    try { await calendarAction(demo, userId, 'link', { id: appointment.id, patient_id: patient || null, mode }); await onChanged(); setEditing(false); }
    catch (error) { setError(error.message); } finally { setBusy(false); }
  }
  if (appointment.all_day) return <span className="muted">Evento de día completo. Agregá una hora en Google para vincularlo con un paciente.</span>;
  return <div className="google-event-link">{!editing ? <button className="text-button" onClick={() => { setPatient(appointment.patient_id || ''); setMode(appointment.mode || 'Presencial'); setEditing(true); }}>{appointment.patient_id ? 'Cambiar vínculo' : 'Vincular paciente'}</button>
    : <form className="calendar-link-form" onSubmit={save}><label>Paciente<select value={patient} disabled={busy} onChange={event => setPatient(event.target.value)}><option value="">Sin vincular · solo en mi agenda</option>{patients.map(row => <option key={row.id} value={row.id}>{row.display_name}</option>)}</select></label><label>Modalidad<select value={mode} disabled={busy} onChange={event => setMode(event.target.value)}><option>Presencial</option><option>Videollamada</option></select></label><div className="calendar-actions"><button className="cm-button primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar vínculo'}</button><button type="button" className="cm-button subtle" disabled={busy} onClick={() => setEditing(false)}>Cancelar</button></div>{error && <p className="error-text" role="alert">{error}</p>}</form>}</div>;
}
