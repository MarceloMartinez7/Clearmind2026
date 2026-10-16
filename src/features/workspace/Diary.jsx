import { useState } from 'react';
import { BookOpen, Check, PenLine, ShieldCheck } from 'lucide-react';
import { dateLabel, saveDiaryEntry } from './data';
import { pendingLabel } from '../../offline/sync';

export function DiaryEntries({ entries, patientName }) {
  return entries.length ? <div className="diary-entries">{entries.map(entry => <article className="panel diary-entry" key={entry.id}>
    <div className="diary-entry-meta"><span>{patientName ? patientName(entry.patient_id) : 'Mi diario terapéutico'}</span><time dateTime={entry.written_at || entry.created_at}>{dateLabel(entry.written_at || entry.created_at, { year: 'numeric' })} · {new Date(entry.written_at || entry.created_at).toLocaleTimeString('es-NI', { hour: '2-digit', minute: '2-digit' })}</time></div>
    {entry.sync_status && <p className="sync-badge">{pendingLabel(entry.sync_status)}</p>}
    <h3>{entry.title || 'Un momento en palabras'}</h3><p className="diary-content">{entry.content}</p>
  </article>)}</div> : <div className="empty-state"><BookOpen size={28} /><h3>Todavía no hay páginas escritas.</h3><p>Cada entrada guardada tendrá un lugar aquí.</p></div>;
}

export default function Diary({ demo, kids, userId, entries, available, loadError, consentActive, followupActive, onSaved, onRetry }) {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [queued, setQueued] = useState(false);
  const canWrite = available && consentActive && followupActive;
  async function submit(event) {
    event.preventDefault();
    if (saving || !canWrite) return;
    setSaving(true); setError(''); setSaved(false);
    try {
      const result = await saveDiaryEntry(demo, { patient_id: userId, title, content });
      setQueued(Boolean(result.sync_status));
      setTitle(''); setContent(''); setSaved(true);
      await onSaved();
    } catch (error) { setError(error.message || 'No pudimos guardar. Tu texto sigue aquí; intentá de nuevo.'); }
    finally { setSaving(false); }
  }
  return <div className="diary-space">
    <section className="panel diary-compose"><span className="eyebrow"><PenLine size={17} /> UN LUGAR PARA TUS PALABRAS</span><h2>{kids ? '¿Qué querés contar hoy?' : 'Escribí lo que llevás dentro.'}</h2><p>{kids ? 'Podés contar algo que pasó, algo que soñás o cómo te sentís. No hay respuestas buenas o malas.' : 'Podés hablar de tu día, de algo que te preocupa o de lo que todavía cuesta decir en voz alta. Escribí a tu ritmo.'}</p>
      <p className="notice"><ShieldCheck size={18} />{kids ? 'Tu psicóloga puede leer lo que guardás aquí para conocerte y acompañarte mejor.' : 'Las entradas que guardás se comparten con tu psicóloga asignada para acompañar tu proceso.'}</p>
      {!available && <p className="error-notice" role="alert">{loadError || 'El diario terapéutico todavía no está disponible.'}<button type="button" className="text-button" onClick={onRetry}>Reintentar</button></p>}
      <form className="cm-form" onSubmit={submit}><label htmlFor="diary-title">Título <span className="muted">(opcional)</span></label><input id="diary-title" maxLength={150} value={title} onChange={event => { setTitle(event.target.value); setSaved(false); }} placeholder={kids ? 'Un nombre para esta página…' : 'Un nombre para este momento…'} disabled={!canWrite || saving} />
        <label htmlFor="diary-content">{kids ? 'Hoy quiero contar…' : 'Tus palabras'}</label><textarea id="diary-content" rows={9} required maxLength={10000} value={content} onChange={event => { setContent(event.target.value); setSaved(false); }} placeholder={kids ? 'Podés empezar con: Hoy me pasó que…' : 'Podés empezar con: Hoy me quedé pensando en…'} disabled={!canWrite || saving} />
        <small className="diary-count">{content.length.toLocaleString('es-NI')}/10 000 caracteres</small>
        {error && <p className="error-text" role="alert">{error}</p>}{saved && <p className="success-notice" role="status"><Check size={17} />{queued ? 'Tu página quedó guardada en este dispositivo. Tu psicóloga podrá leerla cuando se envíe al recuperar la conexión.' : 'Tu página quedó guardada. Tu psicóloga podrá leerla.'}</p>}
        <div className="diary-save"><small>Se comparte al guardar. Este espacio no se revisa en tiempo real.</small><button className="cm-button primary" disabled={!canWrite || saving || !content.trim()}><PenLine size={17} />{saving ? 'Guardando…' : 'Guardar en mi diario terapéutico'}</button></div>
      </form>
    </section>
    <div className="section-top"><h2>{kids ? 'Las páginas de mi diario terapéutico' : 'Mis páginas anteriores'}</h2><span className="muted">{entries.length} {entries.length === 1 ? 'entrada' : 'entradas'}</span></div>
    {available && <DiaryEntries entries={entries} />}
  </div>;
}
