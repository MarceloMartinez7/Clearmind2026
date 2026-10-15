import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export default function TemporaryPasswordFields({ prefix = 'patient', disabled = false }) {
  const [visible, setVisible] = useState(false);
  return <div className="temporary-password-fields"><label htmlFor={`${prefix}-password`}>Contraseña temporal</label><div className="password-input"><input id={`${prefix}-password`} name="temporary_password" type={visible ? 'text' : 'password'} autoComplete="new-password" minLength={12} maxLength={72} required disabled={disabled} /><button type="button" className="icon-button" aria-label={visible ? 'Ocultar contraseña temporal' : 'Mostrar contraseña temporal'} onClick={() => setVisible(value => !value)} disabled={disabled}>{visible ? <EyeOff size={18} /> : <Eye size={18} />}</button></div><small>Al menos 12 caracteres. Entregásela al paciente personalmente.</small><label htmlFor={`${prefix}-password-confirmation`}>Repetí la contraseña temporal</label><input id={`${prefix}-password-confirmation`} name="password_confirmation" type={visible ? 'text' : 'password'} autoComplete="new-password" minLength={12} maxLength={72} required disabled={disabled} /><small>El paciente deberá cambiarla al ingresar. No podrás consultar su contraseña definitiva.</small></div>;
}
