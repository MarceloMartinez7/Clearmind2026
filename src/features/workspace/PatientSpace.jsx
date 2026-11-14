import { useEffect, useState } from 'react';
import { ArrowRight, BookOpen, Check, Heart, Plus, ShieldCheck, Sprout, X, KeyRound, PenLine } from 'lucide-react';
import Shell from '../../components/workspace/Shell';
import EmotionChart from '../../components/workspace/EmotionChart';
import RecordCard from '../../components/workspace/RecordCard';
import RecordForm from './RecordForm';
import RecordCompletion from './RecordCompletion';
import Diary from './Diary';
import PasswordForm from '../auth/components/PasswordForm';
import useWorkspace from './useWorkspace';
import { dateLabel, emotions, localDay } from './data';

function Breathing() {
  const [running, setRunning] = useState(false);
  const [seconds, setSeconds] = useState(0);
  useEffect(() => { if (!running) return; const timer = setInterval(() => setSeconds((value) => { if (value >= 31) { setRunning(false); return 0; } return value + 1; }), 1000); return () => clearInterval(timer); }, [running]);
  const inhale = seconds % 8 < 4;
  return <section className="panel breathing-panel"><span className="eyebrow">UNA PAUSA SUAVE</span><h2>Volvé a este momento.</h2><p>Si te resulta cómodo, acompañá el círculo con tu respiración natural.</p><div className={`breathing-circle ${running ? 'running' : ''}`}><Sprout size={38} /><strong>{running ? inhale ? 'Inhalá suave' : 'Exhalá suave' : 'A tu ritmo'}</strong></div><button className="cm-button primary" onClick={() => { setSeconds(0); setRunning(!running); }}>{running ? 'Terminar la pausa' : 'Comenzar · 32 segundos'}</button><small>Podés parar cuando quieras. No necesitás forzar la respiración.</small></section>;
}

export default function PatientSpace({ demo = false, kids = false }) {
  const { entries, diaries, diaryError, features, appointments, userId, name, loading, error, refresh, consentActive, followupActive, offline, cachedAt, persistenceError } = useWorkspace({ demo, kids });
  const [active, setActive] = useState('overview');
  const [registering, setRegistering] = useState(false);
  const [completedRecord, setCompletedRecord] = useState(null);
  const [notice, setNotice] = useState('');
  const [filter, setFilter] = useState('all');
  const todayEntries = entries.filter((entry) => localDay(new Date(entry.recorded_at)) === localDay());
  const latest = entries[0];
  const nextAppointment = appointments.filter((item) => new Date(item.starts_at) > new Date()).sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0];
  const openRegister = () => { if (followupActive) setRegistering(true); };
  async function saved(result) { await refresh(); setRegistering(false); setCompletedRecord(result); setNotice(result?.sync_status ? 'Tu registro quedó guardado en este dispositivo. Se enviará al recuperar la conexión y abrir la app con esta cuenta.' : kids ? '¡Lo hiciste! Tu registro completo ya tiene un lugar en tu libro.' : 'Tu registro emocional completo quedó guardado. Gracias por darte este momento.'); }
  const cards = (rows) => rows.length ? rows.map((entry) => <RecordCard key={entry.id} entry={entry} kids={kids} />) : <div className="empty-state"><BookOpen size={30} /><h3>{entries.length ? 'No hay registros de esta emoción.' : 'Tu historia empieza con una emoción.'}</h3><p>Cuando quieras, podés guardar un nuevo registro.</p><button className="cm-button primary" onClick={openRegister} disabled={!followupActive}>Crear un registro</button></div>;
  return <Shell demo={demo} kids={kids} name={name} active={active} onNavigate={setActive}>
    <div className="page-heading"><div><div className="eyebrow"><span className="little-line" /> {kids ? 'UN LUGAR PARA TODAS TUS EMOCIONES' : 'TU ESPACIO PARA EXPRESARTE'}</div><h1>{active === 'diary' ? kids ? 'Mi diario terapéutico, mis palabras.' : 'Mi diario terapéutico.' : active === 'security' ? 'Tu contraseña personal.' : active === 'records' ? kids ? 'Mi libro de emociones.' : 'Cada día cuenta una historia.' : active === 'care' ? 'Un poquito de calma.' : kids ? `¡Hola, ${name}! ¿Cómo te sentís?` : `Hola, ${name}. Este espacio es tuyo.`}</h1><p>{active === 'diary' ? 'Un espacio para escribir con libertad y compartir con tu psicóloga.' : active === 'security' ? 'Elegí una contraseña que solo vos conozcas para entrar a tu espacio.' : kids ? 'Lo que pasó, lo que pensaste y cómo te sentís ahora. Vamos paso a paso.' : 'Reconocé la situación, tus pensamientos y tu respuesta. Un momento a la vez.'}</p></div>{!['diary', 'security'].includes(active) && <button className="cm-button primary" onClick={openRegister} disabled={loading || Boolean(error) || !followupActive}><Plus size={17} />{kids ? 'Contar cómo me siento' : 'Registrar una emoción'}</button>}</div>
    {offline && cachedAt && <p className="offline-cache-note">Mostrando datos de la última consulta: {dateLabel(cachedAt)}. Las entradas pendientes se conservan en este dispositivo.</p>}
    {persistenceError && <p className="error-notice" role="alert">{persistenceError}</p>}
    {notice && <div className="success-notice" role="status"><Check size={17} />{notice}<button className="icon-button" aria-label="Cerrar aviso" onClick={() => setNotice('')}><X size={17} /></button></div>}
    {error && <div className="error-notice" role="alert">{error}<button className="cm-button subtle" onClick={refresh}>Reintentar</button></div>}
    {!loading && !error && !consentActive && <div className="notice consent-notice" role="alert"><ShieldCheck size={18} />Antes de guardar registros, hace falta habilitar tu consentimiento de tratamiento de datos. Contactá a tu psicóloga para completar ese paso.</div>}
    {!loading && !error && !followupActive && <div className="notice" role="alert">Tu seguimiento está pausado. Podés consultar tu historial. Contactá a tu psicóloga para reactivar los registros.</div>}
    {active === 'security' && <section className="panel password-panel"><KeyRound size={27} className="text-brand" /><h2>{kids ? 'Una llave para tu espacio' : 'Cambiar mi contraseña'}</h2><p>{kids ? 'Elegí una contraseña que puedas recordar. Si necesitás ayuda, pedísela a un adulto de confianza.' : 'Podés cambiar tu contraseña cuando lo necesités. Tu psicóloga no podrá ver la que elijas.'}</p><PasswordForm demo={demo} /></section>}
    {loading ? <div className="empty-state" role="status">Preparando tu espacio…</div> : <>
      {active === 'overview' && <>
        <section className={`patient-welcome ${kids ? 'kids-welcome' : ''}`}><div><span className="banner-tag">{kids ? 'MI PEQUEÑO GRAN MUNDO' : 'UN DÍA A LA VEZ'}</span><h2>{kids ? 'Tus emociones son de todos los colores.' : <>Darte un momento<br />también es cuidarte.</>}</h2><p>{kids ? 'Hoy podemos descubrir juntos qué pasó, qué sentiste y qué te puede ayudar.' : 'Registrá lo que pasó, lo que pensaste, cómo reaccionaste y cómo te sentís ahora.'}</p><button className="cm-button primary" onClick={openRegister} disabled={Boolean(error) || !followupActive}>{kids ? '¡Vamos a descubrirlo!' : '¿Cómo me siento hoy?'}<ArrowRight size={17} /></button></div><div className="feeling-garden" aria-hidden="true"><span className="garden-spark">✳</span><div className="feeling-blob blob-one">{kids ? '😊' : '✳'}</div><div className="feeling-blob blob-two">{kids ? '😌' : '♡'}</div><div className="feeling-blob blob-three">{kids ? '😮' : '✧'}</div><span className="garden-dot" /></div></section>
        <section className="patient-stats"><article className="panel"><BookOpen size={21} /><strong>{entries.length}</strong><span>{kids ? 'Páginas en mi libro' : 'Momentos registrados'}</span></article><article className="panel"><Heart size={21} /><strong>{todayEntries.length}</strong><span>{kids ? 'Momentos de hoy' : 'Registros de hoy'}</span></article><article className="panel"><Sprout size={21} /><strong>{new Set(entries.flatMap((entry) => entry.emotions)).size}</strong><span>{kids ? 'Emociones que descubrí' : 'Emociones reconocidas'}</span></article></section>
        <div className="patient-middle"><section className="panel"><div className="panel-heading"><div><h2>{kids ? 'Así se siente mi semana' : 'Mi semana, en emociones'}</h2><p>Intensidad registrada de 0 a 10.</p></div><span className="program-badge">7 días</span></div><EmotionChart entries={entries} /></section><section className="panel personal-note"><Sprout size={27} /><h2>{kids ? 'Un superpoder: escucharme.' : 'Tu proceso tiene su propio ritmo.'}</h2><p>{kids ? 'Sentir mucho también está bien. Podés contarle a un adulto de confianza cómo te sentís.' : 'Tu registro ayuda a conversar sobre el contexto, los pensamientos y las estrategias que vas descubriendo.'}</p><button className="text-button" onClick={() => setActive('care')}>Tomarme una pausa <ArrowRight size={16} /></button>{nextAppointment && <div className="next-session">Próxima sesión<strong>{dateLabel(nextAppointment.starts_at)} · {new Date(nextAppointment.starts_at).toLocaleTimeString('es-NI', { hour: '2-digit', minute: '2-digit' })}</strong></div>}</section></div>
        <section className="panel diary-shortcut"><div><h2>{kids ? 'También podés contarlo con palabras' : '¿Hay algo que querés poner en palabras?'}</h2><p>Escribí libremente en tu diario terapéutico. Tu psicóloga podrá leer lo que guardes.</p></div><button className="cm-button primary" onClick={() => setActive('diary')}><PenLine size={17} />Escribir en mi diario terapéutico</button></section>
        <div className="section-top"><h2>{kids ? 'La última página de mi libro' : 'Mi último momento'}</h2><button className="text-button" onClick={() => setActive('records')}>Ver mis registros <ArrowRight size={16} /></button></div><div className="journal-grid single">{cards(latest ? [latest] : [])}</div>
      </>}
      {active === 'records' && <><div className="filter-bar journal-filters"><span>{entries.length} momentos en tu historia</span><select className="compact-select" aria-label="Filtrar mis registros por emoción" value={filter} onChange={(event) => setFilter(event.target.value)}><option value="all">Todas las emociones</option>{emotions.map((item) => <option key={item.id} value={item.id}>{kids ? item.kids : item.label}</option>)}</select></div><div className="journal-grid">{cards(entries.filter((entry) => filter === 'all' || entry.emotions.includes(filter)))}</div></>}
      {active === 'care' && <Breathing />}
      {active === 'diary' && <Diary demo={demo} kids={kids} userId={userId} entries={diaries} available={features.diary} loadError={diaryError} consentActive={consentActive} followupActive={followupActive} onSaved={refresh} onRetry={refresh} />}
    </>}
    {registering && <RecordForm demo={demo} kids={kids} userId={userId} consentActive={consentActive} onClose={() => setRegistering(false)} onSaved={saved} />}
    {completedRecord && <RecordCompletion entry={completedRecord} kids={kids} onClose={() => setCompletedRecord(null)} />}
  </Shell>;
}
