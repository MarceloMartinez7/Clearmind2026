import { useId, useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import RecordCard from '../../components/workspace/RecordCard';
import { emotionFor, localDay } from './recordModel';
import { calendarCells, calendarMonth, dateFromDay, dayEmotions, moveCalendarMonth, recordsByDay } from './emotionCalendarModel';
import '../../styles/emotion-calendar.css';

const weekdays = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const fullDate = (date) => date.toLocaleDateString('es-NI', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

export default function EmotionCalendar({ entries, kids = false }) {
  const headingId = useId();
  const monthId = useId();
  const detailsId = useId();
  const [month, setMonth] = useState(() => calendarMonth());
  const [selected, setSelected] = useState(() => localDay());
  const grouped = useMemo(() => recordsByDay(entries), [entries]);
  const cells = calendarCells(month);
  const monthLabel = month.toLocaleDateString('es-NI', { month: 'long', year: 'numeric' });
  const selectedEntries = grouped.get(selected) || [];
  const monthEntries = entries.filter(entry => localDay(new Date(entry.recorded_at)).slice(0, 7) === localDay(month).slice(0, 7));
  const monthDayCount = new Set(monthEntries.map(entry => localDay(new Date(entry.recorded_at)))).size;
  const today = localDay();
  function changeMonth(amount) {
    const next = moveCalendarMonth(month, amount);
    setMonth(next);
    setSelected(localDay(next).slice(0, 7) === today.slice(0, 7) ? today : localDay(next));
  }
  function showToday() { setMonth(calendarMonth()); setSelected(localDay()); }

  return <section className="emotion-calendar" aria-labelledby={headingId}>
    <div className="panel emotion-calendar-panel">
      <div className="panel-heading emotion-calendar-heading"><div><h2 id={headingId}>{kids ? 'Mis días, mis caritas' : 'Tus emociones, día a día'}</h2><p>{kids ? 'Tocá un día para abrir las páginas de tu libro.' : 'Elegí un día para volver a tus registros.'}</p></div><CalendarDays size={24} aria-hidden="true" /></div>
      <div className="emotion-calendar-controls"><div className="emotion-calendar-month-navigation"><button type="button" className="icon-button" aria-label="Mes anterior" onClick={() => changeMonth(-1)}><ChevronLeft size={20} /></button><h3 id={monthId} aria-live="polite" data-calendar-month={localDay(month).slice(0, 7)}>{monthLabel}</h3><button type="button" className="icon-button" aria-label="Mes siguiente" onClick={() => changeMonth(1)}><ChevronRight size={20} /></button></div><button type="button" className="cm-button subtle" onClick={showToday}>Hoy</button></div>
      <p className="emotion-calendar-month-summary">{monthEntries.length} {monthEntries.length === 1 ? 'registro' : 'registros'} · {monthDayCount} {monthDayCount === 1 ? 'día con registros' : 'días con registros'}</p>
      <table className="emotion-calendar-table" aria-labelledby={monthId}>
        <thead><tr>{weekdays.map(day => <th key={day} scope="col"><abbr title={day}>{day.slice(0, 3)}</abbr></th>)}</tr></thead>
        <tbody>{Array.from({ length: cells.length / 7 }, (_, week) => <tr key={week}>{cells.slice(week * 7, week * 7 + 7).map((cell, index) => {
          if (!cell) return <td key={`empty-${index}`} aria-hidden="true" />;
          const rows = grouped.get(cell.key) || [];
          const feelings = dayEmotions(rows).map(emotionFor);
          const isToday = cell.key === today;
          const isSelected = cell.key === selected;
          const label = `${fullDate(cell.date)}${isToday ? ', hoy' : ''}: ${rows.length} ${rows.length === 1 ? 'registro' : 'registros'}${feelings.length ? `. ${feelings.map(emotion => kids ? emotion.kids : emotion.label).join(', ')}` : ''}`;
          return <td key={cell.key}><button type="button" className={`emotion-calendar-day ${isSelected ? 'selected' : ''} ${isToday ? 'today' : ''} ${rows.length ? 'has-records' : ''}`} aria-label={label} aria-pressed={isSelected} aria-current={isToday ? 'date' : undefined} aria-controls={detailsId} data-calendar-day={cell.key} onClick={() => setSelected(cell.key)}>
            <span className="emotion-calendar-day-number">{cell.day}</span>
            <span className="emotion-calendar-day-emojis" aria-hidden="true">{feelings.slice(0, 2).map(emotion => <span key={emotion.id}>{emotion.emoji}</span>)}{feelings.length > 2 && <small>+{feelings.length - 2}</small>}</span>
            {isToday && <span className="emotion-calendar-today-label" aria-hidden="true">Hoy</span>}
            {rows.length > 0 && <span className="emotion-calendar-day-count" aria-hidden="true">{rows.length}<span className="emotion-calendar-count-word"> reg.</span></span>}
          </button></td>;
        })}</tr>)}</tbody>
      </table>
      <p className="emotion-calendar-hint">{kids ? 'Cada carita cuenta una emoción que guardaste. Los días vacíos también tienen su lugar.' : 'Los emojis reúnen las emociones registradas. Un día vacío significa que no hay registros guardados.'}</p>
    </div>
    <section className="emotion-calendar-details" id={detailsId} data-selected-day={selected} aria-labelledby={`${detailsId}-heading`}>
      <div className="emotion-calendar-detail-heading"><h2 id={`${detailsId}-heading`}>{fullDate(dateFromDay(selected))}</h2><p role="status">{selectedEntries.length ? `${selectedEntries.length} ${selectedEntries.length === 1 ? 'registro para revisar' : 'registros para revisar'}` : 'Sin registros este día'}</p></div>
      {selectedEntries.length ? <div className="journal-grid">{selectedEntries.map(entry => <RecordCard key={entry.id} entry={entry} kids={kids} />)}</div> : <div className="panel empty-state emotion-calendar-empty"><CalendarDays size={28} aria-hidden="true" /><h3>{kids ? 'Todavía no hay una página para este día.' : 'Este día todavía no tiene registros.'}</h3><p>{kids ? 'Podés explorar otro día de tu calendario.' : 'Elegí otra fecha para consultar los momentos que guardaste.'}</p></div>}
    </section>
  </section>;
}
