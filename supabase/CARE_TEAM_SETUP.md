# Equipo de psicología

ClearMind admite una o varias cuentas con rol `psychologist`. Cada profesional usa su propio correo y contraseña. Cada paciente conserva **un solo psicólogo responsable activo**, como establece el esquema original; no se habilita acceso clínico compartido a todo el equipo.

## Uso

- **Agregar paciente → Psicólogo responsable**: por defecto se selecciona a quien inició sesión. Con más profesionales registrados, se puede elegir otro al crear la cuenta. El paciente aparecerá directamente en la lista del responsable seleccionado.
- **Mis pacientes → ficha → Psicólogo responsable → Cambiar asignación**: el profesional actual puede transferir un paciente a otro integrante. La pantalla explica el efecto y exige confirmar.
- **`/admin`**: una cuenta con rol `admin` puede consultar el equipo, buscar pacientes, filtrar por profesional o por falta de asignación y asignar/reasignar. Solo recibe nombre, programa, estado y responsable; no obtiene acceso a diarios, registros ni notas clínicas.
- **`/demo/psicologa`**: el selector «Explorar equipo como» permite alternar entre dos profesionales ficticios y comprobar que cada uno tiene sus propios pacientes. El enlace de administración abre `/demo/admin`. Las asignaciones ficticias se conservan en la demo existente v2.

Una app con un solo profesional funciona igual: su cuenta queda seleccionada por defecto. No hace falta crear otra cuenta ni una cuenta administrativa para usar el consultorio o transferir pacientes propios.

## Instalar en otro proyecto

En el proyecto conectado `Clearmind2026` (`rispvpeiqpozmraudouh`), la migración `202610160001_care_team.sql` ya se aplicó y `patient-accounts` ya se desplegó el 16 de octubre de 2026. No repetir la migración allí. Se verificó contra Auth y la API desplegada el alta con otro responsable, la transferencia, el rechazo del profesional anterior, la reasignación administrativa y los permisos del directorio con cuentas ficticias, eliminadas al finalizar. No se crearon registros clínicos ni consentimientos de prueba en el servidor.

Después del esquema base y las migraciones de cuentas 003/004, ejecutar una sola vez `migrations/202610160001_care_team.sql` y desplegar la versión de `functions/patient-accounts`. No volver a ejecutar el esquema base ni modificar las asignaciones existentes. Agenda y diario siguen siendo módulos independientes.

```powershell
npx supabase functions deploy patient-accounts --project-ref TU_PROJECT_REF --use-api
```

La selección del profesional se envía separada de los datos personales. La función verifica la identidad real de quien solicita el alta; `begin_assigned_patient_account` comprueba tanto al actor como al profesional seleccionado. Las funciones de asignación reciben al actor desde `auth.uid()`, nunca desde el cliente.

## Incorporar profesionales y administración

Las cuentas profesionales se aprovisionan desde un entorno administrativo de confianza, como ya exigía el esquema original. En Supabase Auth crear una cuenta con correo exclusivo y contraseña personal entregada por un canal acordado. El trigger crea el perfil inicial; luego, en SQL Editor, habilitar el rol usando el UUID de **esa nueva cuenta**:

```sql
-- Sustituir UUID y nombre por los de la nueva cuenta profesional.
UPDATE public.profiles
SET role = 'psychologist', full_name = 'Nombre del profesional'
WHERE id = 'UUID-DE-LA-NUEVA-CUENTA'
  AND role = 'patient'
  AND NOT EXISTS (SELECT 1 FROM public.patients WHERE user_id = public.profiles.id);
```

Para una cuenta administrativa independiente, usar el mismo procedimiento con `role = 'admin'`. No convertir la cuenta de un paciente ni reutilizar el acceso de un profesional para varias personas. La app no admite alta pública de psicólogos ni cambios de rol desde el navegador. El nuevo profesional aparece automáticamente en los selectores al abrirlos.

## Reasignación y privacidad

El cambio cierra la relación anterior y activa la nueva en una transacción, conservando las filas y el historial. Si el paciente vuelve al profesional anterior, se reactiva su relación sin duplicarla. Un bloqueo sobre el paciente serializa los cambios; el responsable esperado evita sobrescribir una ficha desactualizada. Los pacientes cerrados y las altas/restablecimientos en curso no se transfieren. Se registra una auditoría con IDs del actor y de los responsables, sin contenido clínico.

El nuevo responsable puede leer los registros emocionales y diarios existentes. El anterior deja de poder consultarlos, restablecer contraseñas o cambiar el seguimiento. Las notas privadas mantienen su autor y no se entregan al nuevo profesional; las políticas existentes también ocultan esas notas al autor mientras ya no esté asignado. Las citas conservan su profesional original y siguen visibles para el paciente, pero no aparecen en la agenda del nuevo responsable: corresponde coordinar y agendar las sesiones siguientes.

La asignación necesita internet. Después de transferir desde este dispositivo se retiran las copias descargadas del espacio del profesional anterior. Tras una consulta al servidor, los envíos locales pendientes de pacientes ya transferidos no se muestran de nuevo ni recuperan permiso de envío: RLS los rechaza. Se conservan en la cola para revisión. Un dispositivo que permanece sin conexión puede conservar su última copia hasta reconectar o cerrar sesión; la app no puede revocar datos ya descargados en un dispositivo desconectado.

## Validación

```powershell
npm run lint
npm run build
node --test scripts/accounts-handler.test.mjs
node scripts/accounts-database.test.mjs
# Con Vite y Playwright, según README:
node scripts/care-team-browser.mjs
node scripts/accounts-browser.mjs
```

Las pruebas comprueban permisos del directorio, administración sin datos clínicos, alta con responsable seleccionado, transferencias y retornos, fichas desactualizadas, pacientes sin asignar/cerrados, bloqueo durante restablecimiento, aislamiento de diarios/registros, notas privadas, filtros y móvil. PGlite ejecuta las políticas PostgreSQL; los navegadores usan datos ficticios y respuestas simuladas.

`scripts/care-team-live-check.mjs` es una verificación remota opcional. Solo se ejecuta estableciendo explícitamente `CLEARMIND_LIVE_PROJECT_REF`; requiere una sesión administrativa de Supabase CLI. Crea tres cuentas de equipo y un paciente ficticios con marcador aleatorio, verifica el flujo y los elimina. Nunca imprime ni guarda claves o contraseñas. No modifica cuentas existentes.
