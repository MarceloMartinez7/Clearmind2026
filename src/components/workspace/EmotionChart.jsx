import { localDay } from '../../features/workspace/data';

export default function EmotionChart({ entries, days = 7 }) {
  const points = Array.from({ length: days }, (_, index) => {
    const date = new Date(); date.setDate(date.getDate() - (days - 1 - index));
    const rows = entries.filter((entry) => localDay(new Date(entry.recorded_at)) === localDay(date));
    const value = rows.length ? rows.reduce((sum, row) => sum + row.intensity, 0) / rows.length : null;
    return { label: date.toLocaleDateString('es-NI', { weekday: 'short' }).replace('.', ''), x: 35 + index * 520 / (days - 1), y: value === null ? null : 175 - value * 14, count: rows.length };
  });
  const segments = []; let segment = [];
  for (const point of points) { if (point.y === null) { if (segment.length) segments.push(segment); segment = []; } else segment.push(point); }
  if (segment.length) segments.push(segment);
  return <div className="emotion-chart"><div className="chart-plot"><div className="chart-y" aria-label="Intensidad de 0 a 10"><span>10</span><span>7,5</span><span>5</span><span>2,5</span><span>0</span></div><svg viewBox="0 0 590 215" role="img" aria-label={`Intensidad promedio de los registros de los últimos ${days} días, de 0 a 10. No es una evaluación clínica.`}>
    <defs><linearGradient id="chart-fill" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#c09387" stopOpacity=".24" /><stop offset="1" stopColor="#c09387" stopOpacity="0" /></linearGradient></defs>
    {[35, 70, 105, 140, 175].map((y) => <line key={y} x1="20" x2="570" y1={y} y2={y} stroke="#ece6e2" strokeDasharray="4 5" />)}
    {segments.map((group, i) => <g key={i}>{group.length > 1 && <><polygon points={`${group[0].x},185 ${group.map((p) => `${p.x},${p.y}`).join(' ')} ${group.at(-1).x},185`} fill="url(#chart-fill)" /><polyline points={group.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="#794341" strokeWidth="2.5" strokeLinejoin="round" /></>}{group.map((p, j) => <circle key={j} cx={p.x} cy={p.y} r="4.5" fill="#fff" stroke="#794341" strokeWidth="2.5"><title>{p.label}: {p.count} registros</title></circle>)}</g>)}
    {points.map((point, i) => <text key={i} x={point.x} y="210" textAnchor="middle" fill="#948980" fontSize="11">{point.label}</text>)}
  </svg></div><p className="chart-caption"><span className="legend-dot" /> Intensidad promedio · escala de 0 a 10 <span>Los días sin registros aparecen como espacios.</span></p></div>;
}
