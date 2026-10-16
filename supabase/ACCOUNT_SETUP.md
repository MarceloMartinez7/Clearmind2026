# Cuentas con contraseña temporal

La psicóloga crea la cuenta del paciente desde **Agregar paciente**, escribe una contraseña temporal y se la entrega personalmente. El paciente inicia sesión con su correo y esa contraseña; antes de acceder al diario debe elegir una propia. **No se envían correos ni hace falta configurar SMTP o cambiar de plan.**

Desde **Cuentas de pacientes → Restablecer contraseña** puede establecer otra contraseña temporal para un paciente actualmente asignado. La contraseña definitiva nunca se muestra a la psicóloga. «Olvidé mi contraseña» indica al paciente que contacte a su psicóloga.

La demo permite probar altas de Adultos y Kids y restablecimientos con datos ficticios. No crea cuentas Auth ni conserva contraseñas en el navegador. Adultos y Kids tienen además **Cambiar contraseña** en su menú; permite cambiar la personal después del primer ingreso. El formulario confirma la nueva contraseña y permite mostrarla/ocultarla. La demo ofrece una simulación sin modificar cuentas.

## Instalación

En el proyecto conectado `Clearmind2026` (`rispvpeiqpozmraudouh`), la migración `202610140003_patient_invitations.sql` ya estaba instalada. La nueva `202610140004_manual_patient_accounts.sql` añade el flujo manual sin eliminar cuentas, historial ni asignaciones. El nombre histórico de la tabla `patient_invitations` se conserva para evitar una migración destructiva; ahora sirve de registro de altas, sin almacenar contraseñas.

Estado verificado: la migración 004 ya se aplicó y la función actualizada está desplegada. Se probó el flujo completo contra Auth y la función remotos con una psicóloga y un paciente ficticios: alta manual, primer ingreso, cambio obligatorio, restablecimiento, rechazo de la contraseña anterior y de reutilizar la temporal, y acceso restablecido. Ambas cuentas ficticias y sus filas de aprovisionamiento se eliminaron al terminar; no se crearon registros emocionales ni consentimientos. No repetir las migraciones en este proyecto.

Para otro proyecto con `clearmind_base.sql` ya instalado, aplicar en SQL Editor las migraciones 003 y 004, en ese orden, una sola vez. El módulo de agenda/notas 002 es independiente. No volver a ejecutar el esquema base en un proyecto existente.

Desplegar la función:

```powershell
npx supabase secrets set CLEARMIND_APP_URL=https://TU-DOMINIO --project-ref TU_PROJECT_REF
npx supabase functions deploy patient-accounts --project-ref TU_PROJECT_REF --use-api
```

La dirección actual de desarrollo es `http://127.0.0.1:5173`. Al publicar la aplicación, actualizar `CLEARMIND_APP_URL` al origen exacto público y `auth.site_url` de `supabase/config.toml`. La función acepta el origen configurado. El hosting debe devolver `index.html` para rutas como `/cambiar-contrasena` y `/recuperar-acceso`.

El cliente utiliza las variables públicas de `.env.example`. La clave administrativa se utiliza únicamente dentro de la Edge Function; nunca debe copiarse a una variable `VITE_`. La función conserva `verify_jwt = true` y verifica además la identidad y el rol en el servidor.

## Funcionamiento y permisos

- Las acciones de la función son `create`, `reset_password` y `status`. `create` admite `assigned_psychologist_id` opcional, validado en el servidor; si falta, asigna al actor autenticado. Ver [equipo y asignaciones](CARE_TEAM_SETUP.md). Las acciones antiguas de invitación/reenvío ya no se aceptan.
- Se utiliza Supabase Auth para establecer contraseñas. El acceso se habilita administrativamente sin enviar una confirmación de correo: el correo sirve de identificador de inicio de sesión y la profesional entrega las credenciales directamente. Esto no prueba que el paciente haya recibido o verificado un correo.
- Las contraseñas temporales y personales requieren un mínimo de 12 caracteres y un máximo de 72 bytes, compatible con el hash de Auth. El formulario exige confirmación y permite mostrar/ocultar la temporal.
- Las contraseñas en texto no se escriben en tablas de la aplicación, logs ni almacenamiento de la demo. Las solicitudes de establecimiento se envían a Auth; las respuestas nunca incluyen contraseñas.
- La tabla privada `private.patient_account_security` conserva temporalmente la referencia al hash anterior para comprobar que Auth realmente cambió la contraseña. Los usuarios autenticados no pueden leerla. Al finalizar el cambio, esa referencia se elimina.
- El primer ingreso se redirige a `/cambiar-contrasena`. Las políticas RLS también impiden leer/escribir el diario o aceptar consentimientos con una contraseña temporal, incluso mediante llamadas directas a la API. La cuenta solo se habilita cuando cambia el hash de Auth y no hay un restablecimiento en curso.
- La psicóloga solo puede restablecer el acceso de pacientes actualmente asignados. Los pacientes no pueden ejecutar las funciones administrativas ni quitarse el requisito de cambio sin cambiar su contraseña.
- Una reserva de cinco minutos evita operaciones concurrentes. Si una operación falla, se puede reintentar; los restablecimientos incompletos mantienen el acceso bloqueado hasta completarse. El alta no adopta ni modifica cuentas preexistentes ajenas al flujo.
- Las cuentas existentes conservan su estado. Cuando la psicóloga restablece su contraseña, se activa el requisito de cambio. Los pacientes reasignados aparecen en la lista de su psicóloga actual.
- Pausar el seguimiento conserva historial y asignación, bloquea nuevos registros/modificaciones y se puede revertir desde la ficha del paciente.

## Kids y consentimientos

Para Kids o cualquier menor de 18 años se exige nombre, correo y vínculo del representante. Su correo debe ser distinto al identificador de acceso del paciente. El contacto se registra como pendiente; no se crea una verificación legal ni un consentimiento a partir del alta.

La verificación del representante, su acceso independiente, la vinculación en `legal_representatives` y la aceptación de documentos/versiones aprobados siguen requiriendo el proceso administrativo existente. La interfaz completa para ese proceso sigue pendiente. También los adultos necesitan su consentimiento de tratamiento de datos antes de guardar registros. Crear o cambiar una contraseña no acepta documentos.

## Pruebas

```powershell
npm run lint
npm run build
node --test scripts/accounts-handler.test.mjs
node scripts/record-model.test.mjs

npm install --prefix tmp/account-check --no-audit --no-fund @electric-sql/pglite
node scripts/accounts-database.test.mjs

# Con Vite activo y Playwright disponible:
node scripts/accounts-browser.mjs
node scripts/smoke.mjs
node scripts/service-contract.mjs
```

`CLEARMIND_PLAYWRIGHT_PATH` permite usar una instalación externa de Playwright (ruta a su `package.json`); `CLEARMIND_PGLITE_PATH` hace lo mismo con PGlite. Las pruebas de función y navegador simulan Supabase, y las de RLS usan PostgreSQL embebido con Auth de prueba. Verifican permisos, contraseñas fuera del almacenamiento de la demo, alta, restablecimiento, primer ingreso, cambio obligatorio y reintentos. No crean cuentas reales durante la ejecución.
