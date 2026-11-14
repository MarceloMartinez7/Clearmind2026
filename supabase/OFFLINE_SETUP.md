# Persistencia y sincronización sin conexión

El primer inicio de sesión y la primera carga del espacio requieren internet. En producción, el service worker guarda la app, fuentes e imágenes; IndexedDB guarda el perfil validado, la última consulta de datos y una cola de envíos separada por usuario. Después de esa primera carga se puede reabrir el espacio sin conexión, incluso si el token de acceso necesita renovarse. Esto permite acceder a la copia local; las operaciones remotas siguen requiriendo una sesión válida y las políticas de Supabase.

## Qué funciona

- Adultos y Kids: consultar el historial descargado, guardar páginas del diario terapéutico y registros emocionales.
- Adultos y Kids: conservar y retomar el borrador del registro guiado, y consultar el calendario mensual con registros descargados y pendientes.
- Psicóloga: consultar la última información descargada de sus pacientes, guardar notas profesionales y programar sesiones si esos módulos están instalados.
- Cada guardado se confirma primero en una transacción de IndexedDB. Si falla el almacenamiento, no se limpia el formulario ni se anuncia que se guardó.
- La interfaz distingue «guardado aquí · pendiente de enviar» de un envío confirmado. La psicóloga ve las entradas del paciente después de su sincronización.
- Se intenta enviar al recuperar conexión, al abrir o retomar la app, cada 30 segundos mientras está visible, y al pulsar «Reintentar envíos». Con la app cerrada no se ejecutan envíos: se retoman al abrirla con la misma cuenta.
- Cada envío mantiene un UUID `client_entry_id`. Una restricción única por autor impide duplicados. Si se pierde la respuesta de una inserción, se consulta la misma clave y se compara el contenido antes de confirmar el envío.
- Las páginas del diario conservan `written_at`, el momento de escritura en el dispositivo; `created_at` sigue siendo la fecha del servidor. Los registros emocionales conservan su fecha original `recorded_at`.
- Las confirmaciones locales se conservan hasta que una consulta del servidor incluya la fila: una respuesta antigua no hace desaparecer un envío confirmado.

## Permisos y cuentas

Los datos y pendientes se separan por identificador de usuario. La cola solo se procesa con la sesión de su autor. Al cerrar sesión se borra el perfil y el historial descargado de esa cuenta; los pendientes se conservan, sin mostrarse a otra cuenta, para enviarlos cuando el mismo usuario vuelva a iniciar sesión. Cerrar sesión sin conexión también cierra el acceso local.

El borrador del registro se conserva en el almacén local `state`, clave `record-draft:<usuario>`, incluso al cerrar sesión. Su lectura, escritura y eliminación comprueban la cuenta activa dentro de la misma transacción IndexedDB. No entra en la cola de envíos y la psicóloga no recibe su contenido hasta guardar el registro completo. No requiere migraciones ni cambios del servidor. En demo se usa localStorage con una clave distinta por paciente ficticio.

Las políticas existentes se aplican de nuevo al enviar: consentimiento, seguimiento, cambio de contraseña y asignación. Una denegación no se trata como un fallo de conexión. Los rechazos de envíos previamente guardados quedan visibles para revisión y reintento. Si una sesión agendada ya pasó al recuperar la conexión, el servidor puede rechazarla; se conserva el pendiente y se informa del motivo.

El primer inicio de sesión, cambiar/restablecer contraseñas, crear cuentas y pausar/reactivar el seguimiento requieren internet. Esta entrega no añade documentos, aceptaciones ni cambios al proceso de consentimientos, pendiente de los documentos de la psicóloga.

## Base de datos

Aplicar `202610150002_offline_sync.sql` después de las migraciones de cuentas y diario terapéutico. Si se utilizan agenda/notas, instalar `202610140002_professional_tools.sql` antes de la migración offline. No volver a ejecutar el esquema base.

La migración offline ya se aplicó al proyecto conectado `Clearmind2026` el 15 de octubre de 2026. Añade las claves de sincronización y la fecha de escritura sin cambiar las políticas existentes. Se verificaron las restricciones únicas y RLS en PostgreSQL local y en una transacción remota con datos ficticios; todas las filas de esa prueba remota se revirtieron.

## Pruebas y límites prácticos

```powershell
npm run build
npm run preview
# En otra terminal, con Playwright/Edge disponibles:
node scripts/offline-browser.mjs
node scripts/pwa-browser.mjs
node scripts/accounts-database.test.mjs
```

La prueba offline usa `http://127.0.0.1:4173` por defecto y la compilación de producción. Simula la API: no escribe datos de pacientes en Supabase. Comprueba recargas sin internet, token caducado, escritura de adultos/Kids, lectura y escritura profesional, reconexión, respuesta perdida, rechazo/reintento y aislamiento entre cuentas. Las demás pruebas de navegador siguen usando el servidor de desarrollo en 5173. Ambas admiten `CLEARMIND_URL` y `CLEARMIND_PLAYWRIGHT_PATH`.

El navegador debe permitir IndexedDB y conservar los datos del sitio. Se solicita almacenamiento persistente como mejor esfuerzo; puede denegarse. Borrar los datos del navegador, usar una sesión privada que se cierre o perder el dispositivo puede eliminar pendientes aún no enviados. Las copias locales no se anuncian como cifradas; usar un dispositivo personal con bloqueo de pantalla. No se guardan respuestas de Supabase en el caché HTTP del service worker ni se copian tokens a la cola.

Las actualizaciones de la PWA se ofrecen mediante un aviso y se aplican al pulsar «Actualizar app», para evitar recargas automáticas mientras se escribe. El registro guiado guarda automáticamente el borrador al editar y ofrece «Guardar y continuar después» para confirmar que se guardó antes de cerrar. Si el almacenamiento falla, mantiene el formulario abierto e informa del problema. Esta recuperación no se aplica todavía a otros formularios, como una entrada del diario libre sin guardar.

Los borradores se retoman en el mismo navegador y dispositivo; no se sincronizan entre equipos y una edición simultánea desde varias pestañas puede sobrescribir la copia de la misma cuenta. Borrar datos del sitio o perder el dispositivo puede eliminarlos. Descartar pide confirmación; guardar el registro completo elimina el borrador. Si falla esa limpieza después de un guardado exitoso, se avisa sin convertir el registro completo en un fallo ni pedir que se envíe otra vez.

Referencias técnicas: [sesiones de Supabase](https://supabase.com/docs/guides/auth/sessions), [almacenamiento y persistencia en el navegador](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria), [actualizaciones de Vite PWA](https://vite-pwa-org.netlify.app/guide/auto-update).
