import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { KeyRound } from 'lucide-react';
import Brand from '../../../components/workspace/Brand';
import { useAuth } from '../../../contexts/useAuth';
import { supabase } from '../../../services/supabase/client';
import { validateTemporaryPassword } from '../../../../supabase/functions/patient-accounts/validation.js';

export default function ChangePasswordPage() {
  const { user, loading, profileError, refreshProfile, signOut } = useAuth();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [passwordSaved, setPasswordSaved] = useState(false);
  const [done, setDone] = useState(false);
  async function submit(event) {
    event.preventDefault(); setError('');
    const form = new FormData(event.currentTarget);
    const password = form.get('password');
    if (!passwordSaved) {
      try { validateTemporaryPassword(password); } catch (error) { setError(error.message); return; }
      if (password !== form.get('confirmation')) { setError('Las contraseñas no coinciden.'); return; }
    }
    setSaving(true);
    try {
      if (!passwordSaved) {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw new Error(error.code === 'same_password' ? 'Elegí una contraseña diferente a la temporal o anterior.' : 'No pudimos guardar la contraseña. Revisá sus requisitos y volvé a intentar.');
        setPasswordSaved(true);
      }
      const { error } = await supabase.rpc('complete_patient_password_change');
      if (error) throw new Error('La contraseña se guardó, pero no pudimos habilitar el acceso. Reintentá la confirmación o contactá a tu psicóloga.');
      await refreshProfile(); setDone(true);
    } catch (error) { setError(error.message); } finally { setSaving(false); }
  }
  if (loading) return <main className="activation-page" role="status">Verificando tu acceso…</main>;
  if (!user) return <Navigate to="/login" replace />;
  return <main className="activation-page"><section className="auth-card activation-card"><Brand /><KeyRound size={25} className="text-brand" /><h1>{done ? 'Tu acceso está listo.' : 'Elegí tu contraseña personal.'}</h1><p className="muted">{done ? 'Ya podés entrar a tu espacio. Los consentimientos se completan por separado.' : 'Antes de acceder al diario, reemplazá la contraseña temporal que te entregó tu psicóloga por una que solo vos conozcas.'}</p>
    {(error || profileError) && <p className="error-text" role="alert">{error || profileError}</p>}
    {!done && !profileError && <form className="cm-form" onSubmit={submit}><label htmlFor="personal-password">Nueva contraseña</label><input id="personal-password" name="password" type="password" autoComplete="new-password" minLength={12} maxLength={72} required disabled={saving || passwordSaved} /><small>Al menos 12 caracteres. Elegí una diferente a la temporal.</small><label htmlFor="personal-confirmation">Repetí tu nueva contraseña</label><input id="personal-confirmation" name="confirmation" type="password" autoComplete="new-password" minLength={12} maxLength={72} required disabled={saving || passwordSaved} /><button className="cm-button primary" disabled={saving}>{saving ? 'Guardando…' : passwordSaved ? 'Confirmar cambio de contraseña' : 'Guardar mi contraseña'}</button></form>}
    {done && <Link className="cm-button primary" to="/">Entrar a mi espacio</Link>}
    <button className="text-button" disabled={saving} onClick={async () => { try { await signOut(); } catch { setError('No pudimos cerrar la sesión. Intentá nuevamente.'); } }}>Cerrar sesión</button>
  </section></main>;
}
