# ClearMind

Aplicación React + Vite para el registro emocional diario, con interfaces para adultos, Kids y psicóloga. Mantiene los logotipos y las paletas de marca entregados, y sirve Unbounded desde archivos locales.

## Desarrollo

```sh
npm install
npm run dev
npm run build
npm run lint
```

Demos sin cuenta: `/demo/adultos`, `/demo/kids`, `/demo/psicologa`.
Espacios reales protegidos: `/clearmind`, `/clearmind-kids`, `/psicologa`.

## El registro principal

El formulario guarda exactamente estos datos en `public.emotional_records`:

| Pregunta | Columna |
| --- | --- |
| Fecha y hora del momento | `recorded_at` |
| Situación / contexto, incluyendo lugar y compañía | `context` |
| Una o dos emociones | `emotions` (arreglo de textos en español) |
| Intensidad de 0 a 10 | `intensity` |
| Pensamiento asociado | `associated_thought` |
| Reacción / conducta | `behavior` |
| Alternativa / estrategia de afrontamiento | `coping_strategy` |
| Resultado / cómo me siento ahora | `current_feeling` |

Se añade `patient_id` desde la sesión; los identificadores y timestamps de auditoría se generan en la base. La fecha del momento se convierte desde la hora local a ISO con zona horaria. Se distingue de `created_at`, que representa cuándo se guardó.

Tres pasos: situación y emociones; pensamiento y conducta; estrategia y resultado. Se conserva lo escrito al avanzar y retroceder. Los cinco campos narrativos son obligatorios en la interfaz, con máximo de 10 000 caracteres cada uno. Kids utiliza las mismas columnas y validaciones con preguntas más sencillas.

El historial y la ficha de la psicóloga muestran todos los campos mediante «Ver registro completo». Los filtros consideran ambas emociones. La gráfica calcula intensidad promedio de 0 a 10, utilizando `recorded_at`, y distingue días sin registros de registros con intensidad cero.

## Esquema vigente: el script entregado por el usuario

`supabase/schema/clearmind_base.sql` es una copia sin cambios del script entregado en «Nuevo Documento de texto.txt».

- Perfiles: `profiles.full_name`, `profiles.role`.
- Ficha del paciente: `patients.user_id`, fecha de nacimiento, línea de servicio y estado.
- Asignación: `therapist_patients`, con `status = 'active'`.
- Registros: `emotional_records`.
- Consentimientos: `consent_events`.

La propuesta anterior se conserva en `supabase/archive/` y no debe aplicarse a este esquema. El módulo de cuentas utiliza las migraciones `202610140003_patient_invitations.sql` y `202610140004_manual_patient_accounts.sql`; el esquema base se conserva sin cambios.

### Qué sigue para probar con cuentas reales

1. Si el esquema del usuario ya está instalado en Supabase, NO volver a ejecutar el script base. Si el proyecto es nuevo y está vacío, usar ese script base después de revisarlo.
2. Configurar `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` en `.env`, siguiendo `.env.example`, y reiniciar Vite. Usar la clave pública; nunca colocar `service_role` en React. El entorno local ya tiene configurada la conexión con el proyecto Supabase.
3. Instalar y configurar el [módulo de cuentas con contraseña temporal](supabase/ACCOUNT_SETUP.md). La psicóloga puede crear pacientes desde «Agregar paciente»; la función administrativa crea cuenta, ficha, rol y asignación. Las cuentas profesionales iniciales siguen requiriendo aprovisionamiento por un administrador de confianza. Para pruebas manuales también se pueden crear las cuentas ficticias desde Supabase Auth.
4. Completar el proceso de consentimiento correspondiente y registrar sus eventos con el actor correcto. El script exige un evento vigente `accepted` de tipo `emotional_data_processing` para INSERT/UPDATE. Para menores, el propio script reserva la aceptación de tratamiento de datos al representante verificado. La app no inventa aceptaciones ni verifica representantes.
5. Entrar como paciente, guardar un registro completo y comprobar que lo ve la psicóloga asignada. Repetir con otro paciente y una psicóloga no asignada para comprobar el aislamiento real de RLS.

La app consulta el último evento de consentimiento con el mismo orden del script (`created_at DESC, id DESC`). Si falta o está revocado, informa del paso pendiente y bloquea guardar. También traduce un rechazo RLS al guardar a un mensaje comprensible. No guarda borradores ni contenido real del diario en localStorage.

Según las políticas entregadas, el paciente y su psicóloga actualmente asignada pueden leer los registros. El módulo de cuentas exige además que el paciente haya cambiado su contraseña temporal antes de leer o guardar su diario. No existe una columna `shared` ni privacidad seleccionable por registro; la interfaz refleja esa regla. Los representantes no obtienen acceso al contenido de los registros por la mera vinculación.

La pantalla completa de gestión de consentimientos y representantes, con documentos y versiones aprobados, es una etapa posterior; actualmente se apoya en el proceso administrativo existente del esquema.

## Módulos adicionales

### Cuentas de pacientes

La psicóloga crea cuentas con una contraseña temporal desde su panel y puede restablecerla para pacientes asignados. El primer ingreso exige cambiarla en `/cambiar-contrasena`, también protegido por RLS. La recuperación se solicita a la psicóloga desde `/recuperar-acceso`. El flujo funciona sin correos y sin SMTP; la demo nunca guarda contraseñas.

Para habilitarlo en otro Supabase, aplicar las migraciones 003 y 004, desplegar `supabase/functions/patient-accounts` y configurar la dirección de la app según [ACCOUNT_SETUP.md](supabase/ACCOUNT_SETUP.md). Las altas no aceptan consentimientos; los datos del representante quedan pendientes de verificación. El archivo base del usuario se conserva sin cambios.

### Agenda y notas

El script del usuario no incluye agenda ni notas profesionales. La migración opcional `supabase/migrations/202610140002_professional_tools.sql` añade solo `appointments` y `clinical_notes` sobre las tablas existentes, reutilizando `private.is_assigned_therapist`. No cambia perfiles, consentimientos ni políticas del diario.

Si esas tablas no existen, el registro principal, el historial y el listado de pacientes siguen funcionando. La app informa que agenda y notas necesitan el módulo adicional. En demo ambos módulos están disponibles con datos ficticios. No se envían correos ni notificaciones ni se crean enlaces de videollamada.

## Instalación como app (PWA)

La app ofrece «Instalar ClearMind» cuando Chrome/Edge emiten `beforeinstallprompt`. El aviso aparece tras seis segundos, permite posponerlo durante siete días y se oculta al instalar o al abrir en modo independiente. En iPhone/iPad ofrece instrucciones para Safari: Compartir → Agregar a pantalla de inicio → Agregar. No solicita permisos de notificaciones.

El manifiesto incluye íconos PNG de 192 y 512 px, uno adaptable (`maskable`) y un ícono para Apple, derivados del símbolo de la marca. Se pueden regenerar en Windows con `./scripts/generate-pwa-icons.ps1`.

Para comprobar instalación real, usar HTTPS en el despliegue, o `localhost`/`127.0.0.1` con una compilación de producción (`npm run build` y `npm run preview`). El service worker se genera en producción; Vite en modo desarrollo no ofrece la misma prueba. El navegador decide cuándo habilita la instalación. La PWA permite abrir el espacio como app; consultar o guardar registros reales sigue requiriendo conexión.

```sh
node scripts/pwa-browser.mjs
```

La prueba de PWA usa la compilación servida en `http://127.0.0.1:4173` por defecto y la misma configuración de Playwright/Edge descrita abajo. Valida manifiesto, dimensiones de íconos, service worker activo y criterios de instalación de Chromium; simula las respuestas del diálogo para probar aceptación, rechazo, errores, posposición, móvil e instrucciones de iOS sin instalar en el equipo. Las instrucciones de iOS requieren además una comprobación manual en Safari de un dispositivo Apple.

## Pruebas

```sh
node scripts/record-model.test.mjs
node scripts/smoke.mjs
node scripts/service-contract.mjs
```

Los dos últimos necesitan servidor Vite activo, Playwright y Microsoft Edge. Si Playwright está en un runtime externo, establecer `CLEARMIND_PLAYWRIGHT_PATH` al `package.json` de ese paquete. `CLEARMIND_URL` permite cambiar la URL de prueba; por defecto `http://127.0.0.1:5173`.

- Modelo: nombres exactos de columnas, límites 0/10, una o dos emociones sin duplicados, fechas y longitudes.
- Navegador: formulario adulto y Kids, todos los campos, persistencia de demo, historial, segunda emoción, panel profesional, agenda/notas de demo, móvil y errores de ejecución.
- Contrato de servicio: respuestas Supabase simuladas, consultas a las tablas del script, payload exacto, consentimiento aceptado/revocado, rechazo RLS y ausencia de tablas opcionales. No hace cambios en un proyecto real ni verifica políticas de un servidor real.

La demo usa exclusivamente `clearmind:demo:v2` en localStorage; conserva sin modificar la antigua clave v1. Para reiniciar la demo, borrar solo la clave v2. No introducir información personal real. Capturas temporales en `tmp/brand/`.
