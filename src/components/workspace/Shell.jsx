import { useState } from 'react';
import { Link } from 'react-router-dom';
import { LayoutDashboard, Users, BookOpen, CalendarDays, Heart, Sprout, ArrowUpRight, ShieldCheck, Menu, X, ChevronDown, PenLine, KeyRound } from 'lucide-react';
import Brand from './Brand';
import Modal from './Modal';
import LogoutButton from '../common/LogoutButton';
import OfflineStatus from '../../offline/OfflineStatus';

const professionalNav = [{ id: 'overview', label: 'Vista general', icon: LayoutDashboard }, { id: 'patients', label: 'Mis pacientes', icon: Users }, { id: 'records', label: 'Registros emocionales', icon: BookOpen }, { id: 'diary', label: 'Diarios terapéuticos', icon: PenLine }, { id: 'agenda', label: 'Mi agenda', icon: CalendarDays }];
const patientNav = [{ id: 'overview', label: 'Mi espacio', icon: LayoutDashboard }, { id: 'records', label: 'Mis registros emocionales', icon: BookOpen }, { id: 'calendar', label: 'Mi calendario emocional', icon: CalendarDays }, { id: 'diary', label: 'Mi diario terapéutico', icon: PenLine }, { id: 'care', label: 'Un momento para mí', icon: Sprout }, { id: 'security', label: 'Cambiar contraseña', icon: KeyRound }];
export default function Shell({ children, demo, professional, kids, name, active, onNavigate }) {
  const [menu, setMenu] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  return <div className={`app-shell ${kids ? 'theme-kids' : ''}`}>
    <aside className={`sidebar ${menu ? 'open' : ''}`}>
      <div className="sidebar-brand"><Brand kids={kids} to={demo ? '/demo/psicologa' : '/'} /><button className="icon-button mobile-close" aria-label="Cerrar menú" onClick={() => setMenu(false)}><X size={20} /></button></div>
      <span className="nav-caption">{professional ? 'ESPACIO PROFESIONAL' : kids ? 'MI PEQUEÑO GRAN MUNDO' : 'TU BIENESTAR, PASO A PASO'}</span>
      <nav aria-label="Navegación principal">{(professional ? professionalNav : patientNav).map(({ id, label, icon: Icon }) => <button key={id} className={`nav-item ${active === id ? 'active' : ''}`} aria-current={active === id ? 'page' : undefined} onClick={() => { onNavigate(id); setMenu(false); }}><Icon size={19} strokeWidth={1.7} />{label}{active === id && <span className="nav-dot" />}</button>)}</nav>
      <div className="sidebar-note"><span className="note-flower">✳</span><p>{professional ? 'Acompañar también es cuidar los pequeños avances.' : 'No tenés que tener todo resuelto para dar un pequeño paso.'}</p><span>Un día a la vez.</span></div>
      <div className="sidebar-bottom"><button className="privacy-link" onClick={() => setPrivacy(true)}><ShieldCheck size={17} /> Privacidad y cuidado</button>{demo ? <Link to="/" className="privacy-link"><ArrowUpRight size={17} /> Salir de la demo</Link> : <LogoutButton />}</div>
    </aside>
    {menu && <button className="sidebar-backdrop" aria-label="Cerrar menú" onClick={() => setMenu(false)} />}
    <div className="main-shell"><header className="topbar"><div className="topbar-title"><button className="icon-button mobile-menu" aria-label="Abrir menú" onClick={() => setMenu(true)}><Menu size={22} /></button><span>{professional ? 'Mi consultorio' : kids ? 'ClearMind Kids' : 'Mi espacio personal'}</span><span className="topbar-divider">/</span><strong>{(professional ? professionalNav : patientNav).find((item) => item.id === active)?.label}</strong></div><div className="account"><span className="status-dot" /><span className="account-name">{name}<small>{professional ? 'Psicóloga' : kids ? 'Explorador de emociones' : 'Mi proceso personal'}</small></span><span className="avatar avatar-small">{name.split(' ').filter((word) => word !== 'Dra.').slice(0, 2).map((word) => word[0]).join('')}</span></div></header>
      {demo && <div className="demo-bar"><span><span className="demo-dot" /> Modo demo · datos ficticios</span><label className="demo-switch">Explorar como <select aria-label="Cambiar interfaz de demo" value={professional ? 'psicologa' : kids ? 'kids' : 'adultos'} onChange={(event) => { window.location.assign(`/demo/${event.target.value}`); }}><option value="psicologa">Psicóloga</option><option value="adultos">Adulto</option><option value="kids">Kids</option></select><ChevronDown size={13} /></label></div>}
      <main className="workspace-main" id="contenido"><OfflineStatus demo={demo} />{children}</main><footer className="workspace-footer"><span>ClearMind <Heart size={12} /> Un espacio para sentir.</span><span>{professional ? 'Cada proceso tiene su propio ritmo.' : 'Todas tus emociones tienen un lugar aquí.'}</span></footer>
    </div>
    {privacy && <Modal title="Tu espacio, tu privacidad" onClose={() => setPrivacy(false)}><div className="modal-body-content"><ShieldCheck className="text-brand" size={36} /><p>Tus registros emocionales y las entradas de tu diario terapéutico pueden ser leídos por vos y por tu psicóloga actualmente asignada. Cada entrada del diario terapéutico se comparte al guardarla.</p><p>Para usar la app sin conexión se guardan copias de tus datos y envíos pendientes en este dispositivo. Al cerrar sesión se borra el historial descargado; los envíos pendientes se conservan para enviarlos al volver a entrar en la misma cuenta. Usá tu dispositivo personal y protegelo con bloqueo de pantalla.</p><p>El borrador del registro también se conserva en este dispositivo al cerrar sesión y solo se retoma desde la misma cuenta. Tu psicóloga no lo recibe hasta que guardés el registro completo. Podés descartarlo cuando quieras; no se sincroniza entre dispositivos.</p><p>Guardar requiere consentimiento activo de tratamiento de datos. Las notas profesionales, cuando el módulo está habilitado, solo son visibles para la psicóloga que las escribió.</p>{demo && <p className="notice">Esta demo usa información ficticia guardada en este navegador. Evitá ingresar información personal real.</p>}<button className="cm-button primary" onClick={() => setPrivacy(false)}>Entendido</button></div></Modal>}
  </div>;
}

