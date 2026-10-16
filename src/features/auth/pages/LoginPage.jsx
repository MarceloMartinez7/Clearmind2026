
import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Eye, EyeOff, Heart } from "lucide-react";

import {
  signIn,
  getProfile,
  signOut,
} from "../services/auth.service";

import { useAuth } from "../../../contexts/useAuth";
import { getRoleRoute } from "../../../utils/roleRedirect";
import useConnection from '../../../offline/useConnection';

const VALID_ROLES = [
  "patient",
  "child_patient",
  "psychologist",
];

export default function LoginPage() {
  const navigate = useNavigate();
  const online = useConnection();
  const { user, role, profile, loading, profileError } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  if (loading) {
    return (
      <main className="container py-5 text-center">
        Verificando sesión...
      </main>
    );
  }

  if (user && role) {
    return <Navigate to={getRoleRoute(role, profile?.password_change_required)} replace />;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setErrorMessage("");
    setSubmitting(true);

    let authenticated = false;

    try {
      const data = await signIn(email.trim(), password);
      authenticated = true;

      const profile = await getProfile(data.user.id);

      if (!VALID_ROLES.includes(profile.role)) {
        throw new Error(
          "Tu cuenta no tiene un rol válido. Contacta a la psicóloga."
        );
      }

      navigate(getRoleRoute(profile.role, profile.password_change_required), { replace: true });
    } catch (error) {
      console.error("Error al iniciar sesión:", error);

      if (authenticated) {
        try {
          await signOut();
        } catch (signOutError) {
          console.error(
            "No se pudo cerrar la sesión tras el error:",
            signOutError
          );
        }
      }

      setErrorMessage(
        error.message === "Invalid login credentials"
          ? "Correo o contraseña incorrectos."
          : error.message ||
              "No se pudo iniciar sesión. Intenta nuevamente."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="container py-5">
      <section className="auth-card mx-auto">
        <div className="brand-icon mb-3">
          <Heart size={28} />
        </div>

        <h1 className="h3">Bienvenido a ClearMind</h1>

        <p className="text-secondary">
          Iniciá sesión para acceder a tu espacio personal.
        </p>

        {profileError && (
          <div className="alert alert-warning" role="alert">
            {profileError}
          </div>
        )}

        {errorMessage && (
          <div className="alert alert-danger" role="alert">
            {errorMessage}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {!online && <p className="notice">Para iniciar sesión necesitás internet. Si ya preparaste tu espacio en este dispositivo, mantené tu sesión abierta para usarlo sin conexión.</p>}
          <div className="mb-3">
            <label htmlFor="email" className="form-label">
              Correo electrónico
            </label>

            <input
              id="email"
              type="email"
              className="form-control"
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              disabled={submitting}
            />
          </div>

          <div className="mb-4">
            <label htmlFor="password" className="form-label">
              Contraseña
            </label>

            <div className="input-group">
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                className="form-control"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
                disabled={submitting}
              />

              <button
                type="button"
                className="btn btn-outline-secondary"
                aria-label={
                  showPassword
                    ? "Ocultar contraseña"
                    : "Mostrar contraseña"
                }
                onClick={() =>
                  setShowPassword((value) => !value)
                }
                disabled={submitting}
              >
                {showPassword ? (
                  <EyeOff size={18} />
                ) : (
                  <Eye size={18} />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            className="btn btn-primary w-100"
            disabled={submitting || !online}
          >
            {submitting
              ? "Iniciando sesión..."
              : "Iniciar sesión"}
          </button>
        </form>

        <div className="text-center mt-4">
          <Link to="/recuperar-acceso">Olvidé mi contraseña</Link>
        </div>
        <div className="text-center mt-3">
          <Link to="/">Volver al inicio</Link>
        </div>
      </section>
    </main>
  );
}
