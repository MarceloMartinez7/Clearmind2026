import { useState } from 'react';
import { Eye, EyeOff, Check } from 'lucide-react';
import { supabase } from '../../../services/supabase/client';
import { useAuth } from '../../../contexts/useAuth';
import { validateTemporaryPassword } from '../../../../supabase/functions/patient-accounts/validation.js';
import useConnection from '../../../offline/useConnection';

export default function PasswordForm({ demo = false, requiredChange = false, onDone }) {
  const { refreshProfile } = useAuth();
  const online = useConnection();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [visible, setVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [passwordSaved, setPasswordSaved] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    if (saving) return;
    if (!demo && !online) { setError('Para cambiar tu contraseña necesitás conexión a internet.'); return; }
    setError('');
    if (!passwordSaved) {
      try { validateTemporaryPassword(password); } catch (error) { setError(error.message); return; }
      if (password !== confirmation) { setError('Las contraseñas no coinciden.'); return; }
    }
    setSaving(true);
    try {
      if (!demo && !passwordSaved) {
        if (!supabase) throw new Error('La conexión todavía no está configurada.');
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw new Error(error.code === 'same_password' ? 'Elegí una contraseña diferente a la temporal o anterior.' : error.code === 'reauthentication_needed' ? 'Por seguridad, cerrá sesión y volvé a entrar antes de cambiar tu contraseña.' : 'No pudimos guardar la contraseña. Revisá tu conexión y volvé a intentar.');
        setPasswordSaved(true);
      }
      if (!demo && requiredChange) {
        const { error } = await supabase.rpc('complete_patient_password_change');
        if (error) throw new Error('La contraseña se guardó, pero no pudimos habilitar el acceso. Reintentá la confirmación o contactá a tu psicóloga.');
        await refreshProfile();
      }
      setPassword(''); setConfirmation(''); setDone(true); onDone?.();
    } catch (error) { setError(error.message); } finally { setSaving(false); }
  }
  if (done) return <p className="success-notice" role="status"><Check size={17} />{demo ? 'Cambio simulado. La demo no cambia ni guarda contraseñas.' : 'Tu contraseña personal quedó guardada.'}</p>;
  return <form className="cm-form password-form" onSubmit={submit}>
    {!demo && !online && <p className="notice">Para cambiar tu contraseña necesitás conexión a internet.</p>}
    {demo && <p className="notice">Estás en una demo. Usá una contraseña ficticia; no se guardará ni se cambiará ninguna cuenta.</p>}
    <label htmlFor="personal-password">Nueva contraseña</label><div className="password-input"><input id="personal-password" name="password" type={visible ? 'text' : 'password'} autoComplete="new-password" minLength={12} maxLength={72} required value={password} onChange={event => setPassword(event.target.value)} disabled={saving || passwordSaved} /><button type="button" className="icon-button" aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={18} /> : <Eye size={18} />}</button></div>
    <small>Al menos 12 caracteres y como máximo 72 bytes. Elegí una diferente a la temporal o anterior.</small>
    <label htmlFor="personal-confirmation">Repetí tu nueva contraseña</label><input id="personal-confirmation" name="confirmation" type={visible ? 'text' : 'password'} autoComplete="new-password" minLength={12} maxLength={72} required value={confirmation} onChange={event => setConfirmation(event.target.value)} disabled={saving || passwordSaved} />
    {error && <p className="error-text" role="alert">{error}</p>}
    <button className="cm-button primary" disabled={saving || (!demo && !online)}>{saving ? 'Guardando…' : passwordSaved ? 'Confirmar cambio de contraseña' : 'Guardar mi contraseña'}</button>
  </form>;
}
