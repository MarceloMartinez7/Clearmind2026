import { Link } from 'react-router-dom';
import Brand from '../../../components/workspace/Brand';
export default function RecoverPasswordPage() {
  return <main className="activation-page"><section className="auth-card activation-card"><Brand /><h1>Recuperá tu acceso.</h1><p>Contactá a tu psicóloga para que establezca una nueva contraseña temporal desde su panel.</p><p className="notice">Te entregará los datos de acceso personalmente. Al ingresar, elegís una contraseña propia antes de acceder al diario terapéutico.</p><Link className="cm-button primary" to="/login">Volver al inicio de sesión</Link></section></main>;
}
