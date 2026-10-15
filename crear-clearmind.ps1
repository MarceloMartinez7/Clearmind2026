$ErrorActionPreference = "Stop"

Write-Host "`n=== Configurador de ClearMind ===" -ForegroundColor Cyan

# Ejecutar este script desde la carpeta raíz de clearmind,
# donde se encuentra package.json.
if (-not (Test-Path ".\package.json")) {
    throw "No encuentro package.json. Abre la terminal en la carpeta raíz de clearmind y ejecuta este script desde allí."
}

$package = Get-Content ".\package.json" -Raw | ConvertFrom-Json
if (-not $package.dependencies.react) {
    throw "La carpeta actual no parece ser un proyecto React."
}

# Instalar dependencias necesarias sin borrar el proyecto existente.
Write-Host "`nInstalando dependencias..." -ForegroundColor Cyan
npm install
if ($LASTEXITCODE -ne 0) { throw "Falló npm install." }

npm install @supabase/supabase-js react-router-dom react-bootstrap bootstrap lucide-react
if ($LASTEXITCODE -ne 0) { throw "Falló la instalación de dependencias." }

npm install -D vite-plugin-pwa
if ($LASTEXITCODE -ne 0) { throw "Falló la instalación de vite-plugin-pwa." }

$folders = @(
    "src/app", "src/assets",
    "src/components/common", "src/components/layout",
    "src/components/forms", "src/components/feedback",
    "src/contexts", "src/hooks", "src/routes",
    "src/constants", "src/utils", "src/styles",
    "src/services/supabase",
    "src/features/auth/pages", "src/features/auth/components", "src/features/auth/services",
    "src/features/clearmind/pages", "src/features/clearmind/components", "src/features/clearmind/hooks", "src/features/clearmind/services",
    "src/features/clearmind-kids/pages", "src/features/clearmind-kids/components", "src/features/clearmind-kids/hooks", "src/features/clearmind-kids/services",
    "src/features/emotional-records/pages", "src/features/emotional-records/components", "src/features/emotional-records/services",
    "src/features/psychologist/pages", "src/features/psychologist/components", "src/features/psychologist/services",
    "src/features/admin/pages", "src/features/admin/components", "src/features/admin/services",
    "src/features/profile/pages", "src/features/profile/components",
    "public/icons"
)
foreach ($folder in $folders) {
    New-Item -ItemType Directory -Path $folder -Force | Out-Null
}

function Write-ProjectFile {
    param([string]$Path, [string]$Content)
    $parent = Split-Path $Path -Parent
    if ($parent -and -not (Test-Path $parent)) {
        New-Item -ItemType Directory -Path $parent -Force | Out-Null
    }
    Set-Content -Path $Path -Value $Content -Encoding utf8
}

Write-ProjectFile "src/main.jsx" @'
import React from "react";
import ReactDOM from "react-dom/client";
import "bootstrap/dist/css/bootstrap.min.css";
import "./styles/global.css";
import App from "./App.jsx";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
'@

Write-ProjectFile "src/App.jsx" @'
import { BrowserRouter, Routes, Route } from "react-router-dom";
import LandingPage from "./features/auth/pages/LandingPage.jsx";
import LoginPage from "./features/auth/pages/LoginPage.jsx";
import AdultHomePage from "./features/clearmind/pages/AdultHomePage.jsx";
import KidsHomePage from "./features/clearmind-kids/pages/KidsHomePage.jsx";
import PsychologistDashboard from "./features/psychologist/pages/PsychologistDashboard.jsx";
import AdminDashboard from "./features/admin/pages/AdminDashboard.jsx";
import NotFoundPage from "./components/common/NotFoundPage.jsx";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/clearmind" element={<AdultHomePage />} />
        <Route path="/clearmind-kids" element={<KidsHomePage />} />
        <Route path="/psicologa" element={<PsychologistDashboard />} />
        <Route path="/admin" element={<AdminDashboard />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  );
}
'@

Write-ProjectFile "src/services/supabase/client.js" @'
import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase = url && key ? createClient(url, key) : null;
'@

if (-not (Test-Path ".env")) {
    Write-ProjectFile ".env" @'
VITE_SUPABASE_URL=https://TU-PROYECTO.supabase.co
VITE_SUPABASE_ANON_KEY=TU_CLAVE_PUBLICA
'@
}
Write-ProjectFile ".env.example" @'
VITE_SUPABASE_URL=https://TU-PROYECTO.supabase.co
VITE_SUPABASE_ANON_KEY=TU_CLAVE_PUBLICA
'@

Write-ProjectFile "src/features/auth/pages/LandingPage.jsx" @'
import { Link } from "react-router-dom";
import { Heart, ShieldCheck, Sparkles } from "lucide-react";

export default function LandingPage() {
  return (
    <main className="container landing-page py-5">
      <header className="text-center mb-5">
        <div className="brand-icon mx-auto mb-3"><Heart size={32} /></div>
        <h1 className="display-5 fw-bold">ClearMind</h1>
        <p className="lead text-secondary">Un espacio para reconocer y comprender tus emociones.</p>
      </header>
      <div className="row justify-content-center g-4">
        <div className="col-md-5">
          <section className="service-card adult-card h-100">
            <Sparkles size={30} />
            <h2 className="h4 mt-3">ClearMind</h2>
            <p>Registra tus emociones y observa tu evolución personal.</p>
            <Link className="btn btn-primary w-100" to="/login">Acceso de adultos</Link>
          </section>
        </div>
        <div className="col-md-5">
          <section className="service-card kids-card h-100">
            <Heart size={30} />
            <h2 className="h4 mt-3">ClearMind Kids</h2>
            <p>Un espacio visual y amigable para expresar tus emociones.</p>
            <Link className="btn btn-kids w-100" to="/login">Acceso infantil</Link>
          </section>
        </div>
      </div>
      <footer className="text-center mt-5 text-secondary small">
        <ShieldCheck size={16} className="me-1" /> Acceso privado para usuarios autorizados.
      </footer>
    </main>
  );
}
'@

Write-ProjectFile "src/features/auth/pages/LoginPage.jsx" @'
import { Link } from "react-router-dom";
import { ShieldCheck } from "lucide-react";

export default function LoginPage() {
  return (
    <main className="container py-5">
      <section className="auth-card mx-auto">
        <ShieldCheck size={30} />
        <h1 className="h3 mt-3">Iniciar sesión</h1>
        <p className="text-secondary">Aquí se implementará el acceso con Supabase Auth.</p>
        <div className="alert alert-info">Pantalla inicial. La autenticación todavía no está conectada.</div>
        <Link to="/" className="btn btn-outline-secondary">Volver al inicio</Link>
      </section>
    </main>
  );
}
'@

Write-ProjectFile "src/features/clearmind/pages/AdultHomePage.jsx" @'
import { Link } from "react-router-dom";
import { History, Heart } from "lucide-react";

export default function AdultHomePage() {
  return (
    <main className="container py-5">
      <span className="section-label">CLEARMIND</span>
      <h1 className="mt-3">Tu espacio emocional</h1>
      <p className="text-secondary">Un momento para reconocer cómo te sientes.</p>
      <div className="row g-3 mt-3">
        <div className="col-md-6"><section className="service-card h-100">
          <Heart size={28} /><h2 className="h5 mt-3">Registro emocional</h2>
          <p>Describe tus emociones y reflexiona sobre tu día.</p>
          <button className="btn btn-primary" disabled>Próximamente</button>
        </section></div>
        <div className="col-md-6"><section className="service-card h-100">
          <History size={28} /><h2 className="h5 mt-3">Mi historial</h2>
          <p>Consulta tus registros anteriores.</p>
          <button className="btn btn-outline-primary" disabled>Próximamente</button>
        </section></div>
      </div>
      <Link to="/" className="btn btn-link mt-3">Volver al inicio</Link>
    </main>
  );
}
'@

Write-ProjectFile "src/features/clearmind-kids/pages/KidsHomePage.jsx" @'
import { useState } from "react";
import { Link } from "react-router-dom";
import { Heart, Sun } from "lucide-react";

const emotions = [
  { label: "Feliz", emoji: "😊" },
  { label: "Triste", emoji: "😢" },
  { label: "Enojado", emoji: "😠" },
  { label: "Con miedo", emoji: "😟" },
  { label: "Tranquilo", emoji: "😌" },
  { label: "Sorprendido", emoji: "😮" }
];

export default function KidsHomePage() {
  const [selected, setSelected] = useState("");
  return (
    <main className="container kids-shell py-5">
      <header className="text-center mb-4">
        <Sun size={42} />
        <h1 className="mt-3">¡Hola! ¿Cómo te sientes?</h1>
        <p>Elegí la emoción que se parece a cómo te sentís hoy.</p>
      </header>
      <div className="row g-3 justify-content-center">
        {emotions.map((emotion) => (
          <div className="col-6 col-md-4" key={emotion.label}>
            <button type="button" aria-pressed={selected === emotion.label}
              className={`emotion-button w-100 ${selected === emotion.label ? "selected" : ""}`}
              onClick={() => setSelected(emotion.label)}>
              <span className="emotion-emoji">{emotion.emoji}</span>
              <span>{emotion.label}</span>
            </button>
          </div>
        ))}
      </div>
      {selected && <div className="alert alert-light text-center mt-4">
        Elegiste: <strong>{selected}</strong>. Esta selección todavía no se guarda.
      </div>}
      <p className="text-center mt-4"><Heart size={17} /> Todas tus emociones merecen ser escuchadas.</p>
      <div className="text-center"><Link to="/" className="btn btn-outline-secondary">Volver al inicio</Link></div>
    </main>
  );
}
'@

Write-ProjectFile "src/features/psychologist/pages/PsychologistDashboard.jsx" @'
import { Users, ClipboardList } from "lucide-react";

export default function PsychologistDashboard() {
  return (
    <main className="container py-5">
      <span className="section-label">PANEL PROFESIONAL</span>
      <h1 className="mt-3">Panel de psicología</h1>
      <p className="text-secondary">Seguimiento de pacientes asignados y sus registros autorizados.</p>
      <div className="row g-3 mt-3">
        <div className="col-md-6"><section className="service-card">
          <Users size={28} /><h2 className="h5 mt-3">Pacientes asignados</h2>
          <p>Listado pendiente de conectar con Supabase.</p>
        </section></div>
        <div className="col-md-6"><section className="service-card">
          <ClipboardList size={28} /><h2 className="h5 mt-3">Registros emocionales</h2>
          <p>Seguimiento pendiente de implementar.</p>
        </section></div>
      </div>
    </main>
  );
}
'@

Write-ProjectFile "src/features/admin/pages/AdminDashboard.jsx" @'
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
'@

Write-ProjectFile "src/components/common/NotFoundPage.jsx" @'
import { Link } from "react-router-dom";

export default function NotFoundPage() {
  return (
    <main className="container py-5 text-center">
      <h1>404</h1><p>Esta página no existe.</p>
      <Link to="/" className="btn btn-primary">Volver al inicio</Link>
    </main>
  );
}
'@

Write-ProjectFile "src/styles/global.css" @'
:root {
  font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  color: #1f2937;
  background: #f8fafc;
  font-synthesis: none;
  text-rendering: optimizeLegibility;
}
body { margin: 0; min-width: 320px; min-height: 100vh; background: #f8fafc; }
.landing-page { max-width: 1000px; }
.brand-icon { display: grid; place-items: center; width: 64px; height: 64px; border-radius: 20px; color: #1f2d5a; background: #e5edff; }
.service-card, .auth-card { padding: 1.5rem; border: 1px solid #e2e8f0; border-radius: 20px; background: white; box-shadow: 0 8px 24px rgb(15 23 42 / 5%); }
.auth-card { max-width: 480px; }
.adult-card { color: #1f2d5a; background: #f0f4ff; }
.kids-card { color: #9d174d; background: #fff1f7; }
.btn-kids { color: white; background: #be397b; border-color: #be397b; }
.btn-kids:hover { color: white; background: #9d2864; }
.section-label { color: #64748b; font-size: .75rem; font-weight: 800; letter-spacing: .14em; }
.kids-shell { max-width: 850px; color: #713f70; background: #fff8fc; border-radius: 24px; }
.emotion-button { display: flex; min-height: 130px; flex-direction: column; align-items: center; justify-content: center; gap: .5rem; border: 2px solid #f3d8e8; border-radius: 20px; background: white; color: #713f70; font-size: 1.05rem; font-weight: 700; transition: background .2s, border-color .2s, transform .2s; }
.emotion-button:hover, .emotion-button:focus-visible { border-color: #be397b; background: #fff0f7; }
.emotion-button.selected { border-color: #9d2864; background: #fce7f3; transform: translateY(-2px); }
.emotion-emoji { font-size: 2.5rem; }
@media (max-width: 576px) {
  .service-card, .auth-card { padding: 1.25rem; }
  .kids-shell { padding-inline: 1rem; }
  .emotion-button { min-height: 110px; }
}
'@

Write-ProjectFile "src/features/README.md" @'
# Módulos ClearMind

- auth: acceso y sesión.
- clearmind: interfaz de adultos.
- clearmind-kids: interfaz infantil.
- emotional-records: registro e historial emocional.
- psychologist: seguimiento de pacientes asignados.
- admin: administración.
- profile: datos personales.

La autenticación, autorización y privacidad deben implementarse en el backend
y con políticas RLS de Supabase antes de usar la aplicación con pacientes.
'@

# Configurar PWA manteniendo el resto de vite.config.js sencillo.
Write-ProjectFile "vite.config.js" @'
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: {
        name: "ClearMind",
        short_name: "ClearMind",
        description: "Registro emocional diario",
        theme_color: "#1f2d5a",
        background_color: "#f8fafc",
        display: "standalone",
        start_url: "/"
      }
    })
  ]
});
'@

Write-ProjectFile "index.html" @'
<!doctype html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#1f2d5a" />
    <meta name="description" content="ClearMind: registro emocional diario." />
    <title>ClearMind | Bienestar emocional</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>
'@

# Actualizar scripts sin eliminar otras dependencias del package.json.
$pkg = Get-Content "package.json" -Raw | ConvertFrom-Json
if (-not $pkg.scripts) { $pkg | Add-Member -NotePropertyName scripts -NotePropertyValue ([pscustomobject]@{}) }
$pkg.scripts | Add-Member -Force -NotePropertyName lint -NotePropertyValue "eslint ."
$pkg.scripts | Add-Member -Force -NotePropertyName build -NotePropertyValue "vite build"
$pkg | ConvertTo-Json -Depth 20 | Set-Content "package.json" -Encoding utf8

Write-Host "`nEstructura y archivos creados." -ForegroundColor Green
Write-Host "Validando ESLint..." -ForegroundColor Cyan
npm run lint
if ($LASTEXITCODE -ne 0) { throw "ESLint encontró errores; revisa la salida anterior." }

Write-Host "`nProbando compilación..." -ForegroundColor Cyan
npm run build
if ($LASTEXITCODE -ne 0) { throw "La compilación falló; revisa la salida anterior." }

Write-Host "`nListo. Ejecuta: npm run dev" -ForegroundColor Green
Write-Host "Rutas: /, /login, /clearmind, /clearmind-kids, /psicologa, /admin"
Write-Host "Aviso: son vistas iniciales; autenticación y permisos reales aún no están implementados."
