# Google Calendar → ClearMind

La psicóloga sigue creando, moviendo y cancelando citas en Google. En **Mi agenda** conecta su cuenta, elige un calendario y vincula manualmente sus eventos con pacientes asignados. Los eventos sin vincular solo aparecen en su espacio profesional. Los bloqueos de día completo se muestran por sus fechas de calendario y no se vinculan a pacientes.

## Estado del proyecto conectado

El 16 de octubre de 2026 se aplicaron al proyecto `Clearmind2026` (`rispvpeiqpozmraudouh`) las migraciones `20261016231214_google_calendar_readonly.sql` y `20261016231424_google_calendar_patient_projection.sql`. Los nombres locales coinciden con las versiones registradas en Supabase. Se desplegó la función `google-calendar` y se configuraron las credenciales del cliente web del proyecto de Google `summer-flux-511822-r1`, leídas localmente del JSON descargado. No volver a ejecutar esas migraciones en este proyecto.

La configuración actual usa **http://127.0.0.1:5173**. Se verificó Calendar API habilitada en Google Cloud, se guardó la URL de retorno local, se cambió el nombre de consentimiento a ClearMind y se declararon los dos permisos de lectura. El usuario autorizó agregar su cuenta de Google como usuaria de prueba y completó OAuth desde una sesión profesional de ClearMind. El servidor confirmó un calendario seleccionado, actualizaciones sin errores y eventos importados. No se vinculó automáticamente ningún evento con pacientes.

También se aplicó `20261017000342_google_calendar_sync_guards.sql` (versión UTC registrada por Supabase; 16 de octubre en Nicaragua) y se desplegó la versión 2 de la función. Añade controles para respuestas atrasadas y desconexiones simultáneas y prioriza los intentos de actualización para evitar que cuentas con errores bloqueen al resto del equipo.

## Configurar Google Cloud

1. En el proyecto de Google, habilitar **Google Calendar API**.
2. En **Google Auth Platform → Clients**, abrir el cliente OAuth de tipo **Web application** correspondiente al JSON.
3. Añadir en **Authorized redirect URIs**, exactamente:

   ```text
   http://127.0.0.1:5173/google-calendar-callback.html
   ```

   La integración usa el flujo OAuth del servidor; no requiere JavaScript origins ni acceso a Google desde React. No reemplazar otras URL de retorno que pueda utilizar ese cliente.
4. Configurar Branding/Audience/Data Access. Los permisos solicitados son `calendar.calendarlist.readonly` y `calendar.events.readonly`. En modo Testing, añadir la cuenta de la psicóloga como usuaria de prueba. Google puede caducar los permisos de prueba a los siete días; para funcionamiento permanente, revisar el paso a Production y los requisitos de verificación de los permisos elegidos.
5. Abrir ClearMind en **http://127.0.0.1:5173**, iniciar sesión como psicóloga e ir a **Mi agenda → Conectar Google Calendar**. Autorizar los dos permisos de lectura, elegir calendario y pulsar **Usar calendario**.
6. Vincular cada consulta con su paciente y modalidad. Comprobar desde una cuenta de paciente que aparece su próxima cita y no el título privado de Google.

Documentación: [OAuth web](https://developers.google.com/identity/protocols/oauth2/web-server), [permisos de Calendar](https://developers.google.com/workspace/calendar/api/auth), [consulta de eventos](https://developers.google.com/workspace/calendar/api/v3/reference/events/list).

## Publicar o cambiar de dirección

Publicar la app con HTTPS, incluidos `google-calendar-callback.html` y `google-calendar-callback.js` de `public/`. Añadir `https://DOMINIO/google-calendar-callback.html` en el mismo cliente de Google y actualizar `GOOGLE_CALENDAR_APP_URL` en los secretos de Supabase. La política CORS admite únicamente el origen configurado; `localhost` y `127.0.0.1` son orígenes distintos.

El script configura los secretos sin imprimir sus valores ni guardar el JSON en el repositorio:

```powershell
./scripts/configure-google-calendar.ps1 -CredentialsPath 'C:/ruta/credenciales.json' -AppUrl 'https://DOMINIO'
```

Requiere Supabase CLI autenticada. Conserva la clave de cifrado existente. Los secretos son `GOOGLE_CALENDAR_CLIENT_ID`, `GOOGLE_CALENDAR_CLIENT_SECRET`, `GOOGLE_CALENDAR_ENCRYPTION_KEY` (32 bytes aleatorios en Base64) y `GOOGLE_CALENDAR_APP_URL`. Nunca añadirlos como variables `VITE_*`. Rotar la clave de cifrado exige desconectar y volver a autorizar las cuentas existentes.

## Instalar en otro Supabase

Aplicar las tres migraciones `google_calendar_*` en orden después del esquema base y del módulo de cuentas 003/004; no necesitan `appointments` ni `clinical_notes`. Habilitan `pg_cron` y `pg_net`. Desplegar `supabase/functions/google-calendar` con sus tres archivos y `verify_jwt=false`: el handler valida cada JWT con `auth.getUser`, comprueba el rol en base de datos y autentica por separado al programador mediante un token privado aleatorio. Desactivar la validación del gateway no permite peticiones anónimas.

La primera solicitud de conexión configura el endpoint del programador desde `SUPABASE_URL`. El trabajo `clearmind-google-calendar` corre cada cinco minutos aun con la app cerrada. Atiende hasta diez profesionales por ejecución, priorizando los que llevan más tiempo sin un intento de actualización; los fallos también avanzan ese turno y las reservas activas se excluyen. Ampliar este diseño antes de escalar a un equipo grande. Los permisos revocados detienen los intentos de esa cuenta y muestran **Volver a conectar Google**.

## Datos y actualizaciones

- Se consulta una ventana móvil de 30 días pasados y 180 futuros, expandiendo recurrencias y recorriendo todas las páginas. Cada ocurrencia conserva su identificador de Google.
- La actualización se confirma en una transacción solo tras completar todas las páginas. Un fallo no reemplaza la agenda con resultados parciales. Los eventos ausentes quedan cancelados en ClearMind, incluyendo cancelaciones y cambios fuera de la ventana. Una reprogramación conserva el vínculo con el paciente.
- Una selección nueva de calendario o una desconexión elimina los eventos importados y sus vínculos de ClearMind. Google no se modifica. La reconexión también exige volver a elegir calendario y vincular pacientes. La desconexión local no revoca el permiso OAuth de Google: el usuario puede retirarlo desde las conexiones de su Cuenta de Google. Así no se revocan inadvertidamente permisos de otros clientes del mismo proyecto ni una autorización simultánea recién emitida.
- Las credenciales y estados OAuth se guardan en `private`, sin permisos para `anon` ni `authenticated`. El refresh token y el verificador PKCE están cifrados con AES-GCM; el estado es aleatorio, se guarda como hash, vence a los diez minutos y se consume una sola vez.
- Los eventos importados guardan únicamente identificador, título truncado y fechas. No se importan descripciones, ubicaciones, asistentes, enlaces de videollamada, diagnósticos ni diarios. No se envían invitaciones o notificaciones desde ClearMind.
- RLS permite consultar eventos solo a su psicóloga propietaria. El paciente usa una proyección con identificadores internos, fecha, duración y modalidad; no obtiene títulos ni identificadores de Google. La proyección verifica la asignación vigente y el cambio de contraseña temporal. Un traslado de paciente no mueve citas entre calendarios.
- La sincronización usa una reserva temporal y una revisión de conexión/calendario: las respuestas antiguas no pueden repoblar un calendario desconectado o sustituido.
- Los datos consultados tienen la misma caché por cuenta que el resto de ClearMind. Sin internet se muestra la última copia; conectar, vincular o actualizar requiere internet. Las cancelaciones y desconexiones se reflejan en otros dispositivos al recuperar conexión y actualizar sus datos; una copia ya descargada puede seguir visible sin conexión.
- Ante acceso revocado, se ocultan las citas importadas hasta reconectar. Ante fallo temporal se conserva la última agenda y se muestra el error y la fecha de actualización.

## Comprobaciones

```powershell
node --test scripts/google-calendar.test.mjs
node scripts/google-calendar-database.test.mjs
node scripts/google-calendar-workspace.test.mjs
npm run lint
npm run build
```

La prueba de PostgreSQL usa PGlite desde `tmp/account-check`, igual que las pruebas de cuentas existentes; puede indicarse otra instalación con `CLEARMIND_PGLITE_PATH`. Comprueba permisos reales de roles, proyección del paciente, estados OAuth, asignaciones, cancelaciones, reprogramación y respuestas obsoletas. No contacta Google.

La prueba de workspace usa Playwright/Edge con `CLEARMIND_PLAYWRIGHT_PATH`, como las pruebas de navegador del README, y un backend completamente simulado. Ejecuta el flujo real `demo:false` de carga, combinación y caché: conserva los eventos de Google del propietario sin paciente o de día completo, y sigue excluyendo contenido clínico trasladado, eventos ajenos y operaciones locales que intenten fingir un origen Google. El filtro de la copia sin conexión ya no oculta eventos importados legítimos por carecer de paciente asignado.

La comprobación opcional de despliegue crea y elimina una cuenta profesional ficticia marcada, nunca importa ni modifica eventos de Google:

```powershell
$env:CLEARMIND_LIVE_PROJECT_REF='rispvpeiqpozmraudouh'
node scripts/google-calendar-live-check.mjs
```

La demo ofrece el flujo completo desde `/demo/psicologa` con datos ficticios por profesional, sin usar credenciales o calendarios reales.

## Verificar el programador

Consultar en Supabase Cron el trabajo `clearmind-google-calendar` y sus ejecuciones, y comprobar que `last_synced_at` avanza con la app cerrada después de autorizar una cuenta. La respuesta del worker devuelve solo un contador. No registrar códigos OAuth, tokens, títulos o contenidos clínicos en logs.

El 16 de octubre de 2026 se probó el mismo `private.google_calendar_tick()` que ejecuta Cron: `pg_net` recibió HTTP 200, el worker procesó una cuenta y `last_synced_at` avanzó sin errores. También se confirmó el trabajo activo cada cinco minutos y sus ejecuciones exitosas. No se modificaron eventos en Google.

## Encontrar un evento futuro

Mi agenda muestra una fecha a la vez. Usar **Ir a fecha** para saltar al día del evento, o las flechas para avanzar/retroceder. **Hoy** vuelve a la fecha actual. Un evento de Google marcado **Todo el día** aparece en esa fecha como evento de día completo; para vincularlo a un paciente, asignarle primero hora de inicio y fin en Google y esperar la actualización o pulsar **Actualizar ahora**.

## Validación realizada

Las 13 pruebas de handler y la suite de PostgreSQL pasaron, incluidas respuestas obsoletas, desconexión simultánea y rotación de un equipo de once cuentas con errores. La comprobación con la función desplegada confirmó configuración, sesión, denegación del RPC privado, proyección y autorización PKCE, y eliminó la cuenta ficticia. Se revisó el asesor de seguridad después de las tres migraciones: no agregó avisos para este módulo; permanecen los avisos anteriores de cuentas/auditoría. Se confirmó una conexión OAuth real, selección de calendario, importación y actualización por el worker sin errores. El evento de prueba del 21 de octubre se encontró importado como evento de día completo.

Posteriormente, a pedido del usuario, se creó en Google **Prueba de ClearMind — 21 de octubre**, para el 21/10/2026 de 10:00 a 10:50 en Managua, sin invitados ni recordatorios. Se movió al calendario principal que el usuario había seleccionado en ClearMind. Se confirmó su importación y su visualización en la agenda profesional real después de corregir el filtro de combinación de caché; no se vinculó con ningún paciente. La prueba de workspace pasó para este caso y el acceso sin conexión.
