import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { KeyRound } from 'lucide-react';
import Brand from '../../../components/workspace/Brand';
import { useAuth } from '../../../contexts/useAuth';
import PasswordForm from '../components/PasswordForm';

export default function ChangePasswordPage() {
  const { user, profile, loading, profileError, signOut } = useAuth();
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  if (loading) return <main className="activation-page" role="status">Verificando tu acceso…</main>;
  if (!user) return <Navigate to="/login" replace />;
  const kids = profile?.role === 'child_patient';
  return <main className={`activation-page ${kids ? 'theme-kids' : ''}`}><section className="auth-card activation-card"><Brand kids={kids} /><KeyRound size={25} className="text-brand" /><h1>{done ? 'Tu acceso está listo.' : 'Elegí tu contraseña personal.'}</h1><p className="muted">{done ? 'Ya podés entrar a tu espacio. Los consentimientos se completan por separado.' : profile?.password_change_required ? 'Antes de acceder al diario terapéutico, reemplazá la contraseña temporal que te entregó tu psicóloga por una que solo vos conozcas.' : 'Podés elegir una nueva contraseña para acceder a tu espacio.'}</p>
    {(error || profileError) && <p className="error-text" role="alert">{error || profileError}</p>}
    {!done && !profileError && <PasswordForm requiredChange={profile?.password_change_required} onDone={() => setDone(true)} />}
    {done && <Link className="cm-button primary" to="/">Entrar a mi espacio</Link>}
    <button className="text-button" onClick={async () => { try { await signOut(); } catch { setError('No pudimos cerrar la sesión. Intentá nuevamente.'); } }}>Cerrar sesión</button>
  </section></main>;
}
