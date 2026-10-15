import { ShieldCheck, Users } from "lucide-react";

export default function AdminDashboard() {
  return (
    <main className="container py-5">
      <span className="section-label">ADMINISTRACIÓN</span>
      <h1 className="mt-3">Panel administrativo</h1>
      <p className="text-secondary">Administración de usuarios, roles y configuración.</p>
      <section className="service-card mt-4">
        <ShieldCheck size={28} /><h2 className="h5 mt-3">Control de acceso</h2>
        <p>La gestión de permisos debe conectarse con el backend.</p><Users size={20} />
      </section>
    </main>
  );
}
