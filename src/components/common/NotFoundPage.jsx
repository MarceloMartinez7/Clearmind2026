import { Link } from "react-router-dom";

export default function NotFoundPage() {
  return (
    <main className="container py-5 text-center">
      <h1>404</h1><p>Esta página no existe.</p>
      <Link to="/" className="btn btn-primary">Volver al inicio</Link>
    </main>
  );
}
