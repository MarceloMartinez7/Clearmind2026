
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
} from "react-router-dom";

import { AuthProvider } from "./contexts/AuthContext.jsx";
import { useAuth } from "./contexts/useAuth";
import ProtectedRoute from "./routes/ProtectedRoute";

import LandingPage from "./features/auth/pages/LandingPage";
import LoginPage from "./features/auth/pages/LoginPage";
import ChangePasswordPage from "./features/auth/pages/ChangePasswordPage";
import RecoverPasswordPage from "./features/auth/pages/RecoverPasswordPage";
import AdultHomePage from "./features/clearmind/pages/AdultHomePage";
import KidsHomePage from "./features/clearmind-kids/pages/KidsHomePage";
import PsychologistDashboard from "./features/psychologist/pages/PsychologistDashboard";
import AdminDashboard from './features/admin/pages/AdminDashboard';
import NotFoundPage from "./components/common/NotFoundPage";
import InstallPrompt from "./components/common/InstallPrompt";
import UpdatePrompt from './pwa/UpdatePrompt';

import { getRoleRoute } from "./utils/roleRedirect";

function HomeRedirect() {
  const { user, role, profile, loading, profileError } = useAuth();

  if (loading) {
    return (
      <main className="container py-5 text-center">
        Verificando sesión...
      </main>
    );
  }

  if (!user) {
    return <LandingPage />;
  }

  if (profileError || !role) {
    return (
      <main className="container py-5">
        <h1 className="h4">No se pudo verificar el acceso</h1>
        <p>
          {profileError ||
            "Tu cuenta no tiene un rol válido. Contacta a la psicóloga."}
        </p>
      </main>
    );
  }

  return <Navigate to={getRoleRoute(role, profile?.password_change_required)} replace />;
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<HomeRedirect />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/activar-cuenta" element={<Navigate to="/cambiar-contrasena" replace />} />
      <Route path="/cambiar-contrasena" element={<ChangePasswordPage />} />
      <Route path="/recuperar-acceso" element={<RecoverPasswordPage />} />
      <Route path="/demo/psicologa" element={<PsychologistDashboard demo />} />
      <Route path="/demo/admin" element={<AdminDashboard demo />} />
      <Route path="/demo/adultos" element={<AdultHomePage demo />} />
      <Route path="/demo/kids" element={<KidsHomePage demo />} />

      <Route
        element={<ProtectedRoute allowedRoles={["patient"]} />}
      >
        <Route
          path="/clearmind"
          element={<AdultHomePage />}
        />
      </Route>

      <Route
        element={
          <ProtectedRoute allowedRoles={["child_patient"]} />
        }
      >
        <Route
          path="/clearmind-kids"
          element={<KidsHomePage />}
        />
      </Route>

      <Route
        element={
          <ProtectedRoute allowedRoles={["psychologist"]} />
        }
      >
        <Route
          path="/psicologa"
          element={<PsychologistDashboard />}
        />
      </Route>

      <Route element={<ProtectedRoute allowedRoles={['admin']} />}><Route path="/admin" element={<AdminDashboard />} /></Route>
      <Route
        path="*"
        element={<NotFoundPage />}
      />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
        <InstallPrompt />
        <UpdatePrompt />
      </AuthProvider>
    </BrowserRouter>
  );
}
