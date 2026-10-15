import { Link } from 'react-router-dom';

export default function Brand({ kids = false, to = '/' }) {
  return <Link to={to} className={`brand ${kids ? 'brand-kids' : ''}`} aria-label={kids ? 'ClearMind Kids, inicio' : 'ClearMind, inicio'}><img src={`/brand/${kids ? 'kids' : 'adult'}-logo.png`} alt={kids ? 'ClearMind Kids' : 'ClearMind · Clínica Integral Psicológica'} /></Link>;
}
