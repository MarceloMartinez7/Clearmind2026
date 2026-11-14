# ClearMind

Aplicación React + Vite para el registro emocional diario, con interfaces para adultos, Kids y psicóloga. Mantiene los logotipos y las paletas de marca entregados, y sirve Unbounded desde archivos locales.

## Informe de desarrollo y entrega

El [informe acumulativo](docs/INFORME_DESARROLLO.md) reúne alcance, arquitectura, datos, seguridad, pruebas, hitos y pendientes de aceptación. Se actualiza al cerrar cada etapa y sirve de base para el documento final. La [copia Word](docs/Informe_de_desarrollo_ClearMind.docx) se genera desde esa fuente con `scripts/generate-development-report.py`, usando Python con `python-docx`; antes de entregar una exportación se revisa su paginación.

## Desarrollo

```sh
npm install
npm run dev
npm run build
npm run lint
```

Demos sin cuenta: `/demo/adultos`, `/demo/kids`, `/demo/psicologa`, `/demo/admin`.
Espacios reales protegidos: `/clearmind`, `/clearmind-kids`, `/psicologa`, `/admin`.

## Uno o varios psicólogos

En **Agregar paciente** se elige el psicólogo responsable; se selecciona a quien inició sesión por defecto. En la ficha del paciente se puede cambiar la asignación con confirmación, conservando su historial. Cada profesional consulta únicamente a sus pacientes actuales. Se mantiene un responsable activo por paciente.

El panel **`/admin`** gestiona equipo y asignaciones, incluidos pacientes sin responsable, sin habilitar acceso a diarios o registros clínicos. Las cuentas profesionales/administrativas se aprovisionan desde Supabase por la persona autorizada. La demo profesional permite alternar entre dos psicólogas y abrir la administración ficticia.

El módulo utiliza `supabase/migrations/202610160001_care_team.sql` y la función `patient-accounts` actualizada. Consultar [instalación, incorporación de profesionales y permisos](supabase/CARE_TEAM_SETUP.md).

## Diario terapéutico

Adultos y Kids tienen **Mi diario terapéutico** en el menú y **Escribir en mi diario terapéutico** en el inicio. Cada entrada admite un título opcional (150 caracteres) y un texto libre (hasta 10 000), sin completar el registro emocional guiado. El historial conserva fechas y saltos de línea. El paciente ve antes de escribir que su psicóloga asignada puede leer las entradas guardadas y que el espacio no se revisa en tiempo real.

La psicóloga accede desde **Diarios terapéuticos**, con búsqueda por nombre y filtros Adultos/Kids, y desde la ficha individual. Las notas profesionales siguen siendo independientes del diario compartido. El registro guiado permanece en **Mis registros emocionales**.

Se guarda en `public.patient_diary_entries`, creada por `supabase/migrations/202610150001_patient_diaries.sql` después de 003 y 004. Esta migración ya se aplicó al proyecto conectado `Clearmind2026` el 15 de octubre de 2026; no volver a ejecutarla allí. Para otro proyecto, aplicarla una sola vez después del módulo de cuentas. No modifica el esquema base entregado por el usuario. Si falta la tabla, se informa en el diario y el registro guiado sigue funcionando.

RLS permite leer al paciente y a su psicóloga actualmente asignada. Solo el paciente puede crear entradas, con consentimiento activo, seguimiento activo y cambio de contraseña temporal completo. La API no permite editar/eliminar entradas ni insertar IDs o fechas de auditoría personalizados. `written_at` conserva el momento de escritura del dispositivo; `client_entry_id` evita duplicados al sincronizar. La auditoría guarda identificadores, sin copiar el texto. Las copias reales sin conexión se guardan en IndexedDB, separadas por cuenta; en demo se conserva la clave ficticia existente v2. Un fallo del almacenamiento conserva el texto en el formulario.

El menú de adultos y Kids también ofrece **Cambiar contraseña**. El primer ingreso sigue exigiendo reemplazar la temporal en `/cambiar-contrasena`; los cambios posteriores usan el mismo formulario, con confirmación y mostrar/ocultar. La demo simula el cambio sin guardar contraseñas ni tocar cuentas reales.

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

Después de completar y guardar el registro aparece **Un mensaje para vos**, con el emoji y una frase de apoyo relacionada con cada emoción elegida. Las 12 opciones, incluida «Otra emoción», tienen textos para adultos y Kids; si se seleccionan dos emociones, se muestran ambas. Las frases están incluidas en la app y funcionan sin conexión. En ese caso se aclara que el registro está guardado en el dispositivo y pendiente de enviar. Cancelar o fallar al guardar conserva el flujo del formulario sin mostrar el mensaje de éxito.

### Guardar y continuar después

El registro guiado conserva un borrador local por paciente al cambiar campos o avanzar/retroceder. Se recuperan el paso, la fecha y hora, las emociones, intensidad y todos los textos, incluso incompletos. **Guardar y continuar después** confirma el guardado del borrador y cierra el formulario; cerrar con la X, Escape o el fondo también lo conserva antes de salir. En el espacio aparece **Continuar mi registro**. **Descartar borrador** requiere confirmación. Guardar el registro completo elimina su borrador y muestra las frases de apoyo habituales.

El borrador real se guarda en IndexedDB, separado por cuenta y disponible sin conexión; persiste al cerrar sesión y se recupera al volver a la misma cuenta. No se envía a la psicóloga ni se sincroniza entre dispositivos. Si falla el almacenamiento, se informa y se conserva el formulario abierto. Hay una copia por cuenta en este navegador; editar desde varias pestañas puede sobrescribir cambios. Borrar los datos del sitio elimina también los borradores. La demo usa claves locales distintas para adulto y Kids.

### Calendario emocional mensual

Adultos y Kids tienen **Mi calendario emocional** en el menú y un acceso desde la gráfica semanal. Se puede cambiar de mes, volver a **Hoy** y seleccionar cualquier fecha para consultar todos sus registros completos. Los días muestran hasta dos emojis distintos y un contador de emociones adicionales; al abrirlos se ven todos los registros. Incluye días sin registros, cantidad de registros y distinción de hoy y fecha seleccionada. Agrupa por la fecha local de `recorded_at`, no por la fecha de envío. Sin conexión muestra los datos descargados y los registros locales pendientes; los borradores no aparecen en el calendario.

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

La app consulta el último evento de consentimiento con el mismo orden del script (`created_at DESC, id DESC`). Si falta o está revocado, informa del paso pendiente y bloquea guardar. Sin conexión usa el último estado descargado; Supabase vuelve a comprobarlo al enviar. También traduce un rechazo RLS a un mensaje comprensible. Los borradores del registro guiado, las entradas guardadas y los datos descargados tienen almacenamiento local para uso offline; cada uno conserva su estado propio.

Según las políticas entregadas, el paciente y su psicóloga actualmente asignada pueden leer los registros. El módulo de cuentas exige además que el paciente haya cambiado su contraseña temporal antes de leer o guardar su diario. No existe una columna `shared` ni privacidad seleccionable por registro; la interfaz refleja esa regla. Los representantes no obtienen acceso al contenido de los registros por la mera vinculación.

La pantalla completa de gestión de consentimientos y representantes, con documentos y versiones aprobados, es una etapa posterior; actualmente se apoya en el proceso administrativo existente del esquema.

## Módulos adicionales

### Cuentas de pacientes

La psicóloga crea cuentas con una contraseña temporal desde su panel y puede restablecerla para pacientes asignados. El primer ingreso exige cambiarla en `/cambiar-contrasena`, también protegido por RLS. La recuperación se solicita a la psicóloga desde `/recuperar-acceso`. El flujo funciona sin correos y sin SMTP; la demo nunca guarda contraseñas.

Para habilitarlo en otro Supabase, aplicar las migraciones 003 y 004, desplegar `supabase/functions/patient-accounts` y configurar la dirección de la app según [ACCOUNT_SETUP.md](supabase/ACCOUNT_SETUP.md). Las altas no aceptan consentimientos; los datos del representante quedan pendientes de verificación. El archivo base del usuario se conserva sin cambios.

### Agenda y notas

La agenda también permite conectar **Google Calendar → ClearMind** desde **Mi agenda**: elegir calendario, consultar eventos y vincular cada cita con un paciente asignado. Google sigue siendo el lugar para crear, reprogramar y cancelar estos eventos. La conexión, migraciones, actualización automática y pruebas se explican en [GOOGLE_CALENDAR_SETUP.md](supabase/GOOGLE_CALENDAR_SETUP.md). Los eventos de Google funcionan aunque no esté instalado el módulo opcional de citas internas. La demo simula la conexión sin contactar Google.

El script del usuario no incluye agenda ni notas profesionales. La migración opcional `supabase/migrations/202610140002_professional_tools.sql` añade solo `appointments` y `clinical_notes` sobre las tablas existentes, reutilizando `private.is_assigned_therapist`. No cambia perfiles, consentimientos ni políticas del diario.

Si esas tablas no existen, el registro principal, el historial y el listado de pacientes siguen funcionando. La app informa que agenda y notas necesitan el módulo adicional. En demo ambos módulos están disponibles con datos ficticios. No se envían correos ni notificaciones ni se crean enlaces de videollamada.

## Instalación como app (PWA)

La app ofrece «Instalar ClearMind» cuando Chrome/Edge emiten `beforeinstallprompt`. El aviso aparece tras seis segundos, permite posponerlo durante siete días y se oculta al instalar o al abrir en modo independiente. En iPhone/iPad ofrece instrucciones para Safari: Compartir → Agregar a pantalla de inicio → Agregar. No solicita permisos de notificaciones.

El manifiesto incluye íconos PNG de 192 y 512 px, uno adaptable (`maskable`) y un ícono para Apple, derivados del símbolo de la marca. Se pueden regenerar en Windows con `./scripts/generate-pwa-icons.ps1`.

Para comprobar instalación real, usar HTTPS en el despliegue, o `localhost`/`127.0.0.1` con una compilación de producción (`npm run build` y `npm run preview`). El service worker se genera en producción; Vite en modo desarrollo no ofrece la misma prueba. El navegador decide cuándo habilita la instalación. Después del primer inicio y carga con internet, se pueden consultar los datos descargados y guardar entradas sin conexión. La app sincroniza pendientes al recuperar conexión con la misma cuenta; si está cerrada, al volver a abrirla. Ver [persistencia, instalación y límites](supabase/OFFLINE_SETUP.md).

```sh
node scripts/pwa-browser.mjs
node scripts/offline-browser.mjs
```

La prueba de PWA usa la compilación servida en `http://127.0.0.1:4173` por defecto y la misma configuración de Playwright/Edge descrita abajo. Valida manifiesto, dimensiones de íconos, service worker activo y criterios de instalación de Chromium; simula las respuestas del diálogo para probar aceptación, rechazo, errores, posposición, móvil e instrucciones de iOS sin instalar en el equipo. Las instrucciones de iOS requieren además una comprobación manual en Safari de un dispositivo Apple.

## Pruebas

```sh
node scripts/record-model.test.mjs
node scripts/record-draft-model.test.mjs
node scripts/emotion-calendar-model.test.mjs
node scripts/record-draft-calendar-browser.mjs
node scripts/record-draft-storage-browser.mjs
node scripts/smoke.mjs
node scripts/service-contract.mjs
node scripts/diary-browser.mjs
node scripts/accounts-browser.mjs
node scripts/accounts-database.test.mjs
node scripts/care-team-browser.mjs
```

Las pruebas de navegador y de contrato necesitan servidor Vite activo, Playwright y Microsoft Edge. Si Playwright está en un runtime externo, establecer `CLEARMIND_PLAYWRIGHT_PATH` al `package.json` de ese paquete. `CLEARMIND_URL` permite cambiar la URL de prueba; por defecto `http://127.0.0.1:5173`.

- Modelo: nombres exactos de columnas, límites 0/10, una o dos emociones sin duplicados, fechas y longitudes.
- Navegador: formulario adulto y Kids, todos los campos, persistencia de demo, historial, segunda emoción, panel profesional, agenda/notas de demo, móvil y errores de ejecución.
- Contrato de servicio: respuestas Supabase simuladas, consultas a las tablas del script, payload exacto, consentimiento aceptado/revocado, rechazo RLS y ausencia de tablas opcionales. No hace cambios en un proyecto real ni verifica políticas de un servidor real.
- Borradores/calendario: restauración completa, datos incompletos, fallos de almacenamiento, descarte, separación adulto/Kids, fechas locales y móvil. La prueba de almacenamiento usa IndexedDB real con identidades ficticias y valida aislamiento al cerrar/cambiar sesión. Necesita Vite en desarrollo para importar el módulo local. La prueba offline de producción también comprueba borradores y calendario con registros pendientes.

Las pruebas de diario cubren escritura de adultos/Kids, historial propio, saltos de línea, acceso de la psicóloga por listado/ficha, filtros, texto conservado tras fallo, consentimiento revocado, pausa y móvil. El contrato comprueba payload, rechazo RLS y tabla ausente. Las pruebas de PostgreSQL comprueban aislamiento, cambio de contraseña, permisos de columnas y auditoría. La suite de base de datos requiere PGlite en `tmp/account-check` (ver `supabase/ACCOUNT_SETUP.md`).

El historial de demo usa `clearmind:demo:v2` en localStorage; conserva sin modificar la antigua clave v1. Los borradores de demo usan `clearmind:record-draft:demo:demo-paula` y `clearmind:record-draft:demo:demo-mateo`. Para reiniciar el historial, borrar solo la clave v2; los borradores se descartan desde la interfaz o eliminando sus claves. No introducir información personal real. Capturas temporales en `tmp/brand/`.
