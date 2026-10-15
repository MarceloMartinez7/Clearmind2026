
import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "../contexts/useAuth.js";
import { getRoleRoute } from "../utils/roleRedirect";

export default function ProtectedRoute({ allowedRoles }) {
  const {
    user,
    role,
    loading,
    profileError,
    profile,
  } = useAuth();

  if (loading) {
    return (
      <main className="container py-5 text-center">
        Verificando sesión...
      </main>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (profileError || !role) {
    return (
      <main className="container py-5">
        <h1 className="h4">No se pudo verificar el acceso</h1>
        <p>{profileError || "El perfil no tiene un rol válido."}</p>
      </main>
    );
  }

  if (!allowedRoles.includes(role)) {
    return <Navigate to={getRoleRoute(role)} replace />;
  }

  if (profile?.password_change_required) return <Navigate to="/cambiar-contrasena" replace />;
  return <Outlet />;
}
