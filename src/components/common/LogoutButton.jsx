
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { LogOut } from "lucide-react";
import { useAuth } from "../../contexts/useAuth";

export default function LogoutButton() {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLogout() {
    setLoading(true);
    setError("");

    try {
      await signOut();
      navigate("/login", { replace: true });
    } catch {
      setError("No se pudo cerrar la sesión. Intenta nuevamente.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        className="btn btn-outline-secondary"
        onClick={handleLogout}
        disabled={loading}
      >
        <LogOut size={16} className="me-2" />
        {loading ? "Cerrando sesión..." : "Cerrar sesión"}
      </button>

      {error && <p className="text-danger mt-2">{error}</p>}
    </div>
  );
}
