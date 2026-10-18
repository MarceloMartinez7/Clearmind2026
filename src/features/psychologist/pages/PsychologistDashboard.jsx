import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, CalendarDays, Check, ChevronLeft, ChevronRight, Clock3, FileText, Heart, Plus, Search, Users, Video, MapPin, BookOpen, X } from 'lucide-react';
import Shell from '../../../components/workspace/Shell';
import Modal from '../../../components/workspace/Modal';
import EmotionChart from '../../../components/workspace/EmotionChart';
import RecordCard from '../../../components/workspace/RecordCard';
import PatientAccounts, { FollowupControl } from '../components/PatientAccounts';
import PsychologistAssignment from '../components/PsychologistAssignment';
import { demoTeam } from '../services/careTeam';
import useWorkspace from '../../workspace/useWorkspace';
import { DiaryEntries } from '../../workspace/Diary';
import { dateLabel, emotionFor, emotions, localDay, saveAppointment, saveNote } from '../../workspace/data';
import GoogleCalendar, { GoogleEventLink } from '../components/GoogleCalendar';
import '../../../styles/google-calendar.css';

function PatientAvatar({ patient }) { return <span className={`avatar ${patient.color || ['rose', 'blue', 'green'][patient.display_name.length % 3]}`}>{patient.initials || patient.display_name.split(' ').slice(0, 2).map((name) => name[0]).join('')}</span>; }
function Empty({ children }) { return <div className="empty-state"><BookOpen size={28} /><p>{children}</p></div>; }

export default function PsychologistDashboard({ demo = false }) {
  const [demoProfessionalId, setDemoProfessionalId] = useState('demo-psychologist');
  const { patients, entries, diaries, diaryError, appointments, notes, loading, error, refresh, userId, name, features, offline, cachedAt, persistenceError } = useWorkspace({ demo, professional: true, demoProfessionalId });
  const [active, setActive] = useState(() => new URLSearchParams(window.location.search).has('google_calendar') ? 'agenda' : 'overview');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [days, setDays] = useState(7);
  const [selectedId, setSelectedId] = useState(null);
  const selected = patients.find(patient => patient.id === selectedId);
  const setSelected = patient => setSelectedId(patient?.id || null);
  const [scheduling, setScheduling] = useState(false);
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [agendaOffset, setAgendaOffset] = useState(0);
  const [now] = useState(() => Date.now());
  const today = localDay(new Date(now));
  const agendaDate = new Date(); agendaDate.setDate(agendaDate.getDate() + agendaOffset);
  const recent = entries.filter((entry) => now - new Date(entry.recorded_at).getTime() <= days * 86400000);
  const filteredPatients = patients.filter((patient) => patient.display_name.toLocaleLowerCase().includes(search.toLocaleLowerCase()) && (filter === 'all' || patient.role === filter));
  const onDay = (item, day) => item.all_day ? item.start_date <= day && item.end_date > day : localDay(new Date(item.starts_at)) === day;
  const todaysAppointments = appointments.filter((item) => onDay(item, today)).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const visibleEntries = entries.filter((entry) => (patients.find((patient) => patient.id === entry.patient_id)?.display_name || '').toLocaleLowerCase().includes(search.toLocaleLowerCase()) && (filter === 'all' || entry.emotions.includes(filter)));
  const visibleDiaries = diaries.filter(entry => {
    const patient = patients.find(patient => patient.id === entry.patient_id);
    return patient && patient.display_name.toLocaleLowerCase().includes(search.toLocaleLowerCase()) && (filter === 'all' || patient.role === filter);
  });
  const getPatient = (id) => patients.find((patient) => patient.id === id);
  const navigate = (tab) => { setActive(tab); setSearch(''); setFilter('all'); };
  const openSchedule = () => { setFormError(''); setScheduling(true); };
  function chooseAgendaDate(value) {
    if (!value) return;
    const chosen = new Date(`${value}T12:00:00`);
    const base = new Date(); base.setHours(12, 0, 0, 0);
    if (Number.isFinite(chosen.getTime())) setAgendaOffset(Math.round((chosen - base) / 86400000));
  }

  async function handleSchedule(event) {
    event.preventDefault(); setSaving(true); setFormError('');
    const form = new FormData(event.currentTarget);
    const startsAt = new Date(`${form.get('date')}T${form.get('time')}`);
    try {
      if (startsAt.getTime() <= Date.now()) throw new Error('Elegí una fecha y hora futuras.');
      const result = await saveAppointment(demo, { psychologist_id: userId, patient_id: form.get('patient'), starts_at: startsAt.toISOString(), duration: Number(form.get('duration')), mode: form.get('mode') });
      await refresh(); setScheduling(false); setNotice(result?.sync_status ? 'Sesión guardada en este dispositivo. Se enviará al recuperar la conexión.' : 'Sesión agendada correctamente.');
    } catch (error) { setFormError(error.message || 'No pudimos agendar la sesión. Intentá nuevamente.'); } finally { setSaving(false); }
  }
  async function handleNote(event) {
    event.preventDefault(); setSaving(true); setFormError('');
    const form = event.currentTarget;
    try { const result = await saveNote(demo, { psychologist_id: userId, patient_id: selected.id, content: new FormData(form).get('note').trim() }); await refresh(); form.reset(); setNotice(result?.sync_status ? 'Nota guardada en este dispositivo. Se enviará al recuperar la conexión.' : 'Nota profesional guardada.'); } catch { setFormError('No pudimos guardar la nota. Intentá nuevamente.'); } finally { setSaving(false); }
  }
  const patientTable = (rows) => <div className="table-scroll"><table className="patients-table"><thead><tr><th>Paciente</th><th>Programa</th><th>Última emoción</th><th>Último registro</th><th aria-label="Ver detalle" /></tr></thead><tbody>{rows.map((patient) => {
    const last = entries.find((entry) => entry.patient_id === patient.id); const emotion = last && emotionFor(last.emotions[0]);
    return <tr key={patient.id}><td><button className="patient-name" onClick={() => { setSelected(patient); setFormError(''); }}><PatientAvatar patient={patient} /><span>{patient.display_name}<small>Ver proceso personal</small></span></button></td><td><span className={`program-badge ${patient.role === 'child_patient' ? 'kids' : ''}`}>{patient.role === 'child_patient' ? 'ClearMind Kids' : 'ClearMind'}</span>{patient.status === 'paused' && <small className="followup-badge">Seguimiento pausado</small>}</td><td>{emotion ? <span className="emotion-pill"><span>{emotion.emoji}</span>{last.emotions.map((id) => emotionFor(id).label).join(' + ')}</span> : <span className="muted">Sin registros</span>}</td><td className="muted">{last ? dateLabel(last.recorded_at) : '—'}</td><td><button className="icon-button" aria-label={`Ver a ${patient.display_name}`} onClick={() => { setSelected(patient); setFormError(''); }}><ArrowUpRight size={18} /></button></td></tr>;
  })}</tbody></table>{!rows.length && <Empty>No hay pacientes para mostrar.</Empty>}</div>;
  const appointmentList = (rows) => rows.length ? rows.map((appointment) => {
    const patient = getPatient(appointment.patient_id);
    return <div className="appointment" key={appointment.id}>
      <div className="appointment-time">{appointment.all_day ? 'Todo el día' : new Date(appointment.starts_at).toLocaleTimeString('es-NI', { hour: '2-digit', minute: '2-digit', hour12: false })}{!appointment.all_day && <small>{appointment.duration} min</small>}{appointment.sync_status && <small>Por enviar</small>}</div>
      <span className="appointment-line" /><div className="appointment-info"><strong>{patient?.display_name || appointment.title || 'Paciente'}</strong>
        {!appointment.all_day && <span>{appointment.mode === 'Videollamada' ? <Video size={13} /> : <MapPin size={13} />}{appointment.mode}</span>}
        {appointment.source === 'google' && <><span className="google-source">Google Calendar · {patient ? 'Paciente vinculado' : appointment.patient_id ? 'Paciente fuera de tu asignación actual' : 'Solo en tu agenda'}</span><GoogleEventLink key={`${appointment.id}:${appointment.patient_id}:${appointment.mode}`} demo={demo} userId={userId} appointment={appointment} patients={patients} onChanged={refresh} /></>}
      </div><button className="icon-button" disabled={!patient} aria-label={`Ver paciente de la sesión de ${patient?.display_name || 'paciente'}`} onClick={() => { setSelected(patient); setFormError(''); }}><ChevronRight size={17} /></button>
    </div>;
  }) : <Empty>{features.appointments || features.googleCalendar || demo ? 'No hay sesiones agendadas para este día.' : 'Conectá Google Calendar para consultar tus citas.'}</Empty>;
  const recordList = (rows) => rows.length ? rows.map((entry) => <RecordCard key={entry.id} entry={entry} patientName={getPatient(entry.patient_id)?.display_name || 'Paciente'} />) : <Empty>Todavía no hay registros emocionales.</Empty>;
  const diaryList = rows => features.diary ? <DiaryEntries entries={rows} patientName={id => getPatient(id)?.display_name || 'Paciente'} /> : <p className="error-notice" role="alert">{diaryError || 'El diario terapéutico todavía no está disponible.'}<button className="text-button" onClick={refresh}>Reintentar</button></p>;

  return <Shell demo={demo} professional name={name} active={active} onNavigate={navigate}>
    {demo && <div className="care-team-demo"><label htmlFor="demo-professional">Explorar equipo como</label><select id="demo-professional" value={demoProfessionalId} onChange={event => { setSelected(null); setDemoProfessionalId(event.target.value); }}>{demoTeam.map(row => <option key={row.id} value={row.id}>{row.full_name}</option>)}</select><Link to="/demo/admin" className="text-button">Ver administración de demo</Link></div>}
    <div className="page-heading"><div><div className="eyebrow"><span className="little-line" /> {new Date().toLocaleDateString('es-NI', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</div><h1>{active === 'diary' ? 'Diarios terapéuticos de mis pacientes.' : active === 'overview' ? 'Un nuevo día para acompañar.' : active === 'patients' ? 'Cada persona, un proceso.' : active === 'records' ? 'Lo que sienten, en sus palabras.' : 'Tu tiempo para acompañar.'}</h1><p>{active === 'diary' ? 'Leé las entradas que tus pacientes asignados comparten desde su diario terapéutico.' : active === 'overview' ? 'Una mirada a tus pacientes y a los pequeños avances de su semana.' : active === 'patients' ? 'Conocé el recorrido emocional de tus pacientes asignados.' : active === 'records' ? 'Un espacio para escuchar los registros de tus pacientes asignados.' : 'Organizá tus sesiones y encontrá espacio para cada proceso.'}</p></div>{!loading && features.appointments && patients.length > 0 && <button className="cm-button primary" onClick={openSchedule}><Plus size={17} /> Agendar sesión</button>}</div>
    {offline && cachedAt && <p className="offline-cache-note">Mostrando datos de la última consulta: {dateLabel(cachedAt)}. La información de tus pacientes se actualizará al volver la conexión.</p>}
    {persistenceError && <p className="error-notice" role="alert">{persistenceError}</p>}
    {notice && <div className="success-notice" role="status"><Check size={17} />{notice}<button className="icon-button" aria-label="Cerrar aviso" onClick={() => setNotice('')}><X size={16} /></button></div>}
    {error && <div className="error-notice" role="alert">{error}<button className="cm-button subtle" onClick={refresh}>Reintentar</button></div>}
    <PatientAccounts key={userId} demo={demo} onChanged={refresh} userId={userId} name={name} />
    {userId && <GoogleCalendar key={`calendar:${userId}`} demo={demo} userId={userId} visible={active === 'agenda'} onChanged={refresh} />}
    {loading ? <div className="empty-state" role="status">Cargando tu consultorio…</div> : <>
      {active === 'overview' && <>
        <section className="welcome-banner"><div><span className="banner-tag"><span /> EL VALOR DE ESTAR PRESENTE</span><h2>Detrás de cada emoción,<br />hay una historia que escuchar.</h2><p>Tu acompañamiento hace la diferencia.</p></div><div className="botanical-art" aria-hidden="true"><div className="art-orbit" /><span className="art-stem" /><i className="leaf leaf-one" /><i className="leaf leaf-two" /><i className="leaf leaf-three" /><i className="leaf leaf-four" /><span className="art-sun" /><span className="art-spark">✳</span><span className="art-dot" /></div><div className="banner-number"><span>CON CALMA.<br />CON PROPÓSITO.</span><Heart size={18} strokeWidth={1.3} /></div></section>
        <section className="stats-grid" aria-label="Resumen del consultorio">
          {[{ label: 'Pacientes asignados', value: patients.length, icon: Users, detail: `${patients.filter((patient) => patient.role === 'child_patient').length} en ClearMind Kids`, color: 'rose' }, { label: 'Registros esta semana', value: entries.filter((entry) => now - new Date(entry.recorded_at) <= 7 * 86400000).length, icon: BookOpen, detail: 'De pacientes asignados', color: 'green' }, { label: 'Sesiones de hoy', value: todaysAppointments.length, icon: CalendarDays, detail: 'Un espacio para cada proceso', color: 'yellow' }, { label: 'Pacientes con registros', value: new Set(entries.filter((entry) => now - new Date(entry.recorded_at) <= 7 * 86400000).map((entry) => entry.patient_id)).size, icon: Heart, detail: 'Durante los últimos 7 días', color: 'blue' }].map(({ label, value, icon: Icon, detail, color }) => <article className="stat-card" key={label}><div><span>{label}</span><span className={`stat-icon ${color}`}><Icon size={18} /></span></div><strong>{value.toString().padStart(2, '0')}</strong><small>{detail}</small></article>)}
        </section>
        <div className="overview-middle"><section className="panel trend-panel"><div className="panel-heading"><div><h2>El pulso de la semana</h2><p>Intensidad registrada de 0 a 10.</p></div><select className="compact-select" aria-label="Período de tendencia" value={days} onChange={(event) => setDays(Number(event.target.value))}><option value={7}>Últimos 7 días</option><option value={14}>Últimos 14 días</option></select></div><EmotionChart entries={recent} days={days} /><div className="insight-note"><span>✳</span><p>Cada emoción abre una conversación.<br /><strong>Esta vista orienta el seguimiento; cada historia necesita su contexto.</strong></p></div></section><section className="panel agenda-panel"><div className="panel-heading"><div><h2>Tu agenda de hoy <span className="count-badge">{todaysAppointments.length}</span></h2><p>{dateLabel(new Date(), { weekday: 'long' })}</p></div><CalendarDays size={19} className="muted" /></div>{appointmentList(todaysAppointments)}<button className="panel-link" onClick={() => navigate('agenda')}>Ver mi agenda <ArrowRight size={16} /></button></section></div>
        <section className="panel"><div className="panel-heading"><div><h2>Personas que acompañás</h2><p>Sus emociones más recientes, a un vistazo.</p></div><button className="text-button" onClick={() => navigate('patients')}>Ver todos los pacientes <ArrowRight size={15} /></button></div>{patientTable(patients.slice(0, 4))}</section>
        <section className="closing-note"><span>✧</span><p>Los pequeños avances también son grandes pasos.</p><span>CLEARMIND</span></section>
      </>}
      {active === 'patients' && <section className="panel"><div className="filter-bar"><label className="search-input"><Search size={17} /><input aria-label="Buscar paciente" placeholder="Buscar por nombre…" value={search} onChange={(event) => setSearch(event.target.value)} /></label><div className="segmented">{[['all', 'Todos'], ['patient', 'Adultos'], ['child_patient', 'Kids']].map(([id, label]) => <button key={id} className={filter === id ? 'selected' : ''} onClick={() => setFilter(id)}>{label}</button>)}</div><span className="muted">{filteredPatients.length} pacientes</span></div>{patientTable(filteredPatients)}</section>}
      {active === 'diary' && <section><div className="filter-bar"><label className="search-input"><Search size={17} /><input aria-label="Buscar diarios terapéuticos por paciente" placeholder="Buscar paciente…" value={search} onChange={event => setSearch(event.target.value)} /></label><div className="segmented">{[['all', 'Todos'], ['patient', 'Adultos'], ['child_patient', 'Kids']].map(([id, label]) => <button key={id} className={filter === id ? 'selected' : ''} onClick={() => setFilter(id)}>{label}</button>)}</div><span className="muted">{visibleDiaries.length} entradas compartidas</span></div>{diaryList(visibleDiaries)}</section>}
      {active === 'records' && <section className="panel"><div className="filter-bar"><label className="search-input"><Search size={17} /><input aria-label="Buscar registros por paciente" placeholder="Buscar paciente…" value={search} onChange={(event) => setSearch(event.target.value)} /></label><select className="compact-select" aria-label="Filtrar emoción" value={filter} onChange={(event) => setFilter(event.target.value)}><option value="all">Todas las emociones</option>{emotions.map((emotion) => <option value={emotion.id} key={emotion.id}>{emotion.label}</option>)}</select><span className="muted">Pacientes actualmente asignados</span></div><div className="records-list">{recordList(visibleEntries)}</div></section>}
      {active === 'agenda' && <section className="panel"><div className="panel-heading agenda-heading"><div><h2>{dateLabel(agendaDate, { weekday: 'long', year: 'numeric' })}</h2><p>Eventos y sesiones de la fecha elegida.</p></div><div className="agenda-controls"><label className="agenda-date-picker">Ir a fecha<input type="date" aria-label="Elegir fecha de la agenda" value={localDay(agendaDate)} onChange={event => chooseAgendaDate(event.target.value)} /></label><button className="icon-button" aria-label="Día anterior" onClick={() => setAgendaOffset((value) => value - 1)}><ChevronLeft size={20} /></button><button className="cm-button subtle" onClick={() => setAgendaOffset(0)}>Hoy</button><button className="icon-button" aria-label="Día siguiente" onClick={() => setAgendaOffset((value) => value + 1)}><ChevronRight size={20} /></button></div></div><div className="agenda-full">{appointmentList(appointments.filter((item) => onDay(item, localDay(agendaDate))).sort((a, b) => a.starts_at.localeCompare(b.starts_at)))}</div></section>}
    </>}
    {selected && <Modal wide title={selected.display_name} onClose={() => setSelected(null)}><div className="modal-body-content"><div className="patient-detail-top"><PatientAvatar patient={selected} /><span className={`program-badge ${selected.role === 'child_patient' ? 'kids' : ''}`}>{selected.role === 'child_patient' ? 'ClearMind Kids' : 'ClearMind'}</span><span className="muted">Registros emocionales</span></div><FollowupControl demo={demo} patient={selected} onChanged={refresh} /><PsychologistAssignment key={selected.id} demo={demo} patient={selected} currentId={userId} onChanged={async () => { setSelected(null); setNotice('Asignación actualizada. El paciente aparece en el espacio de su nuevo profesional.'); await refresh(); }} /><EmotionChart entries={entries.filter((entry) => entry.patient_id === selected.id)} /><h3 className="small-heading">Sus registros emocionales</h3><div className="detail-records">{recordList(entries.filter((entry) => entry.patient_id === selected.id))}</div><h3 className="small-heading">Su diario terapéutico · escritura libre</h3>{diaryList(diaries.filter(entry => entry.patient_id === selected.id))}{features.notes ? <><h3 className="small-heading"><FileText size={17} /> Notas profesionales privadas</h3><form onSubmit={handleNote} className="cm-form"><label htmlFor="professional-note">Observaciones para tu seguimiento</label><textarea name="note" id="professional-note" required minLength={2} maxLength={4000} placeholder="Escribí una nota sobre el proceso…" rows={3} /><small>Estas notas solo son visibles para vos.</small>{formError && <p className="error-text" role="alert">{formError}</p>}<button className="cm-button primary" disabled={saving}>{saving ? 'Guardando…' : 'Guardar nota'}</button></form>{notes.filter((note) => note.patient_id === selected.id).map((note) => <article className="saved-note" key={note.id}><time>{dateLabel(note.created_at)}</time>{note.sync_status && <span className="sync-badge">Guardado aquí · pendiente de enviar</span>}<p>{note.content}</p></article>)}</> : <p className="notice">Las notas profesionales requieren el módulo adicional de base de datos. El registro emocional ya funciona con el esquema principal.</p>}</div></Modal>}
    {scheduling && <Modal title="Un espacio para encontrarse" onClose={() => setScheduling(false)}><form className="cm-form modal-body-content" onSubmit={handleSchedule}><p className="muted">Agendá una nueva sesión con tu paciente.</p><label htmlFor="session-patient">Paciente</label><select name="patient" id="session-patient" required>{patients.map((patient) => <option key={patient.id} value={patient.id}>{patient.display_name}</option>)}</select><div className="form-row"><div><label htmlFor="session-date">Fecha</label><input id="session-date" name="date" type="date" min={today} defaultValue={today} required /></div><div><label htmlFor="session-time">Hora</label><input id="session-time" name="time" type="time" required /></div></div><div className="form-row"><div><label htmlFor="session-duration">Duración</label><select id="session-duration" name="duration" defaultValue="50"><option value="30">30 minutos</option><option value="45">45 minutos</option><option value="50">50 minutos</option><option value="60">60 minutos</option></select></div><div><label htmlFor="session-mode">Modalidad</label><select id="session-mode" name="mode"><option>Presencial</option><option>Videollamada</option></select></div></div>{formError && <p role="alert" className="error-text">{formError}</p>}<div className="notice"><Clock3 size={16} /> La sesión queda guardada en la agenda. No se envían notificaciones.</div><button className="cm-button primary" disabled={saving}>{saving ? 'Agendando…' : 'Confirmar sesión'}<Check size={16} /></button></form></Modal>}
  </Shell>;
}


