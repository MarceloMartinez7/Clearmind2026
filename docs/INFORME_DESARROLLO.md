# Informe de desarrollo y entrega de ClearMind

Versión 0.3 | Actualización 13 de noviembre de 2026 | Zona horaria America/Managua

## 1 Propósito y estado del proyecto

ClearMind reúne el registro emocional diario de pacientes adultos y del programa Kids con herramientas de seguimiento para profesionales de psicología. Este informe describe las funcionalidades desarrolladas, las decisiones técnicas, las verificaciones y el trabajo necesario para completar la entrega. Se actualizará al cerrar cada etapa del desarrollo y servirá de base para el documento final dirigido a la persona responsable del proyecto, el equipo profesional y quien mantenga la aplicación.

La aplicación cuenta con interfaces diferenciadas, cuentas de pacientes, diario terapéutico, administración de asignaciones, persistencia sin conexión e integración de lectura con Google Calendar. Hay verificaciones locales satisfactorias y comprobaciones remotas anteriores documentadas. La entrega de producción sigue pendiente de completar los criterios de aceptación, la configuración definitiva y los procesos de consentimiento y operación.

El corte inicial corresponde al código local del 17 de octubre de 2026. El 13 de noviembre se incorporaron mensajes de apoyo al completar el registro emocional, consolidados en el commit local 0b7af57. El corte vigente añade borradores recuperables y calendario emocional mensual sobre ese commit, con cambios locales todavía sin commit. Las verificaciones de octubre y del hito anterior se conservan como evidencia histórica y las nuevas se distinguen en la sección 8. La versión declarada en package.json es 0.0.0; la versión 0.3 identifica este informe, no una publicación del producto ni una aceptación de producción.

### Objetivos

- Facilitar el registro de situaciones, emociones, pensamientos, conductas y estrategias de afrontamiento.
- Ofrecer un diario de escritura libre separado del registro guiado.
- Permitir el seguimiento por el profesional actualmente asignado y la administración del equipo sin acceso administrativo general al contenido clínico.
- Mantener registros y consultas disponibles después de una primera carga con internet, con sincronización posterior.
- Consultar citas de Google Calendar y mostrar al paciente únicamente la información vinculada que le corresponde.

### Responsabilidades que deben quedar identificadas en la entrega

La persona titular del proyecto debe designar quién aprueba el alcance y los documentos de consentimiento, quién administra las cuentas profesionales y quién se encarga del dominio, las credenciales, los respaldos y el soporte. Los nombres, datos de contacto, destinatario formal y fecha de aceptación se incorporarán al cierre; todavía no se han establecido en este informe.

## 2 Alcance funcional y trazabilidad

La condición «implementado» indica que existe código y documentación. Las verificaciones se detallan en la sección 8; no equivale por sí sola a aprobación de uso en producción.

| ID | Módulo | Situación al corte |
| --- | --- | --- |
| F01 | Acceso y roles | Implementado con rutas protegidas y sesión de Supabase |
| F02 | Registro emocional de adultos y Kids | Implementado con formulario, borrador local recuperable, mensajes al guardar, calendario mensual, historial y gráfica |
| F03 | Diario terapéutico | Implementado con lectura propia y del profesional asignado |
| F04 | Cuentas y contraseñas | Implementado con alta manual, cambio obligatorio y restablecimiento |
| F05 | Equipo y asignaciones | Implementado con un responsable activo por paciente |
| F06 | Panel administrativo | Implementado para equipo y metadatos de asignación |
| F07 | Agenda interna y notas profesionales | Implementado como módulo opcional de base de datos |
| F08 | Google Calendar | Implementado y con conexión real documentada en desarrollo |
| F09 | Instalación y uso sin conexión | Implementado como PWA y almacenamiento por cuenta |
| F10 | Consentimientos y representantes | Controles de base existentes; interfaz completa pendiente |
| F11 | Demostraciones | Disponibles para adultos, Kids, profesional y administración |
| F12 | Despliegue definitivo y aceptación | Pendientes de cierre |

### Registro emocional

El formulario tiene tres pasos y conserva el contenido al avanzar y retroceder. Registra fecha y hora del momento, situación o contexto, una o dos emociones sin duplicados, intensidad de 0 a 10, pensamiento asociado, reacción o conducta, estrategia de afrontamiento y resultado o sentimiento actual. Los cinco campos narrativos son obligatorios y admiten hasta 10 000 caracteres cada uno. Kids utiliza el mismo modelo con preguntas adaptadas.

Desde el hito del 13 de noviembre, después de guardar aparece el diálogo «Un mensaje para vos», con el emoji, nombre y frase de apoyo de cada emoción seleccionada. El catálogo cubre las 12 emociones, incluida «Otra emoción», con una versión para adultos y otra para Kids. Si se eligen dos, se muestran las dos frases. El mensaje se basa en las emociones del registro guardado; no interpreta los textos libres ni presume cómo se siente actualmente el paciente. No aparece al cancelar, en pasos intermedios ni al fallar el guardado. Un registro persistido sin conexión también recibe el mensaje, acompañado de la aclaración de que se conserva en el dispositivo y falta enviarlo.

El historial y la ficha profesional permiten consultar el registro completo. Los filtros consideran ambas emociones. La gráfica usa la fecha original del momento y calcula la intensidad promedio; distingue un día sin registros de un registro con intensidad cero. La fecha original y la fecha de guardado en el servidor se conservan como conceptos separados.

El hito posterior del 13 de noviembre añade guardado automático local del borrador del registro guiado. Se recuperan el paso, fecha y hora, una o dos emociones, intensidad y todos los textos, incluso incompletos. «Guardar y continuar después» confirma su persistencia y cierra; X, Escape y fondo conservan el borrador antes de cerrar. «Continuar mi registro» lo recupera y «Descartar borrador» pide confirmación. El guardado completo lo elimina. Un error de almacenamiento conserva el formulario y sus textos; una eventual falla de limpieza del borrador después de completar el registro se informa sin convertir el registro ya guardado en un error de envío.

El menú de pacientes incorpora «Mi calendario emocional», con un acceso adicional desde la gráfica semanal. Permite recorrer meses, volver a hoy, seleccionar una fecha y consultar todos sus registros mediante las tarjetas existentes. Muestra dos emojis distintos por día y el número de emociones adicionales, con etiquetas accesibles que nombran todas; distingue días sin registros, fecha seleccionada y hoy. Usa el día local de recorded_at y no la fecha de sincronización. Incluye registros pendientes de envío y excluye borradores sin completar. Funciona para adultos y Kids con sus respectivas etiquetas.

### Diario terapéutico

Los pacientes pueden escribir sin completar el formulario guiado. Cada entrada admite un título opcional de hasta 150 caracteres y un cuerpo de hasta 10 000, conserva saltos de línea y se incorpora al historial. La interfaz informa que el profesional asignado puede leer lo guardado y que el espacio no se revisa en tiempo real. La API de la aplicación no permite editar ni eliminar entradas existentes.

El profesional consulta los diarios desde un listado con búsqueda y filtros Adultos y Kids, o desde la ficha individual. Las notas profesionales son independientes de este diario compartido.

### Cuentas de pacientes y seguimiento

El profesional crea la cuenta del paciente con correo y contraseña temporal y entrega el acceso por el canal acordado. El primer ingreso exige cambiar esa contraseña antes de habilitar el espacio del paciente; el requisito también se aplica en la base de datos. El paciente puede cambiar después su contraseña desde el menú. El restablecimiento se solicita al profesional asignado, sin depender de correos automáticos ni SMTP.

Las contraseñas requieren al menos 12 caracteres y un máximo de 72 bytes. No se guardan en texto en las tablas de aplicación ni en la demo. Pausar el seguimiento conserva el historial y bloquea nuevas escrituras; el profesional puede reactivarlo. Las operaciones de cuentas y los cambios de seguimiento requieren internet.

### Equipo y administración

Cada paciente tiene un responsable activo. El alta permite seleccionar profesional; la transferencia confirma el cambio, conserva el historial y actualiza los permisos. El profesional anterior pierde acceso remoto a los registros y al diario. Las notas privadas conservan su autor y no se entregan al nuevo responsable. Las citas internas conservan el profesional original; las próximas sesiones deben coordinarse tras el traslado.

El panel administrativo consulta equipo y datos necesarios para asignar, incluidos pacientes sin responsable. No habilita lectura de diarios, registros emocionales ni notas clínicas. Las cuentas profesionales y administrativas se aprovisionan desde un entorno administrativo de confianza; no hay alta pública de profesionales.

### Agenda y Google Calendar

La agenda y las notas internas requieren una migración opcional. Si esas tablas no están instaladas, los demás módulos siguen funcionando y la interfaz informa de su ausencia.

Google Calendar se integra en un solo sentido, de Google hacia ClearMind. El profesional autoriza la conexión, selecciona calendario y vincula manualmente citas con pacientes asignados. Los eventos se crean, reprograman y cancelan en Google. La integración puede funcionar sin las tablas de citas internas. El paciente recibe fecha, duración y modalidad de sus citas vinculadas, sin títulos privados ni identificadores de Google.

La sincronización consulta 30 días pasados y 180 futuros, procesa todas las páginas y las ocurrencias de eventos recurrentes. Solo confirma una actualización completa. Conserva los vínculos al reprogramar y refleja cancelaciones. Las respuestas atrasadas no pueden restaurar una conexión descartada. Los eventos de día completo aparecen en su fecha y necesitan horario en Google para poder vincularse a un paciente.

Un trabajo del servidor se programa cada cinco minutos, incluso con la app cerrada, y atiende hasta diez profesionales por ejecución. Este límite deberá revisarse si aumenta el equipo. La conexión, vinculación y actualización necesitan internet. Desconectar o cambiar calendario elimina las importaciones y sus vínculos locales, sin modificar eventos en Google.

## 3 Roles y acceso a la información

| Perfil | Acceso previsto | Restricción principal |
| --- | --- | --- |
| Paciente adulto | Sus registros, diario y citas disponibles | Consentimiento y cambio de temporal para las operaciones protegidas |
| Paciente Kids | Su espacio adaptado | El alta no verifica al representante ni acepta documentos |
| Profesional | Pacientes actualmente asignados, agenda y notas propias | Sin acceso general al contenido de otros profesionales |
| Administración | Equipo, estado y asignaciones | Sin acceso al contenido clínico desde su panel |
| Representante | Proceso administrativo del esquema | La vinculación por sí sola no concede lectura del diario |

Las demos usan información ficticia y la clave local clearmind:demo:v2. No deben contener datos personales reales. Las rutas reales son /clearmind, /clearmind-kids, /psicologa y /admin; las demostraciones están bajo /demo/adultos, /demo/kids, /demo/psicologa y /demo/admin.

## 4 Arquitectura y tecnologías

La interfaz es una aplicación React construida con Vite y navegación mediante React Router. Bootstrap, React Bootstrap y Lucide apoyan la presentación. Se conservan los logotipos entregados y las fuentes locales de la marca. Supabase proporciona autenticación, PostgreSQL, políticas de seguridad por fila y funciones de servidor.

El flujo principal es interfaz → sesión validada → servicio de datos → API de Supabase → políticas y restricciones de PostgreSQL. Las operaciones privilegiadas de cuentas y Calendar pasan por funciones de servidor. El funcionamiento sin conexión añade IndexedDB como copia local y cola de operaciones; al reconectar, el servidor vuelve a comprobar los permisos.

| Componente | Referencia del proyecto |
| --- | --- |
| Interfaz y rutas | src/App.jsx y src/features/ |
| Sesión y protección | src/contexts/ y src/routes/ |
| Modelo y servicios del espacio | src/features/workspace/ |
| Persistencia y sincronización | src/offline/ |
| PWA y configuración de construcción | src/pwa/ y vite.config.js |
| Funciones administrativas | supabase/functions/patient-accounts/ |
| Integración con Google | supabase/functions/google-calendar/ |
| Esquema y ampliaciones | supabase/schema/ y supabase/migrations/ |

package.json declara React 19, React Router 7, Vite 8 y supabase-js 2. Las versiones exactas de la instalación se fijan en package-lock.json; ese archivo debe acompañar la entrega. No se ha realizado en este corte una auditoría integral de dependencias.

## 5 Modelo de datos y evolución

El esquema base entregado por el usuario se conserva en supabase/schema/clearmind_base.sql. Incluye perfiles, pacientes, relaciones entre profesionales y pacientes, representantes, eventos de consentimiento, registros emocionales, solicitudes de titulares y auditoría. Las propuestas anteriores están en supabase/archive/ y no deben aplicarse al esquema vigente.

| Ampliación | Archivo de migración |
| --- | --- |
| Agenda y notas opcionales | 202610140002_professional_tools.sql |
| Infraestructura inicial de altas | 202610140003_patient_invitations.sql |
| Cuentas con contraseña temporal | 202610140004_manual_patient_accounts.sql |
| Diario terapéutico | 202610150001_patient_diaries.sql |
| Sincronización sin conexión | 202610150002_offline_sync.sql |
| Equipo y asignaciones | 202610160001_care_team.sql |
| Lectura de Google Calendar | 20261016231214_google_calendar_readonly.sql |
| Proyección de citas para pacientes | 20261016231424_google_calendar_patient_projection.sql |
| Controles de sincronización de Google | 20261017000342_google_calendar_sync_guards.sql |

Las guías del repositorio registran la aplicación de cuentas, diarios, sincronización, equipo y Calendar en el proyecto conectado Clearmind2026. No se repitieron ni se inspeccionaron remotamente esas instalaciones al elaborar este informe. El estado de instalación del módulo opcional de agenda y notas debe confirmarse antes de la entrega.

En un proyecto nuevo se revisa primero el esquema base y después las dependencias de cada migración según las guías. En el proyecto existente no se vuelve a ejecutar el esquema base ni una migración ya aplicada. Los prefijos de migración siguen el registro técnico; una versión del 17 de octubre UTC puede corresponder al 16 de octubre en Nicaragua.

## 6 Seguridad y tratamiento de datos

La autorización combina rutas por rol, validaciones de servidor y políticas RLS. El consentimiento vigente de tratamiento de datos, el seguimiento activo y el cambio de contraseña temporal condicionan las escrituras pertinentes. La aplicación no ofrece privacidad seleccionable por registro: el paciente y su profesional actualmente asignado pueden leer el contenido conforme a las políticas vigentes.

Para menores, el registro de un contacto de representante no acredita su identidad ni constituye aceptación legal. La verificación, la vinculación formal y los documentos con sus versiones deben completarse mediante el proceso correspondiente. La pantalla integral de gestión de estos pasos continúa pendiente.

Las claves administrativas se reservan al servidor. Google usa autorización OAuth con PKCE y estado de un solo uso; el token de renovación y el verificador se cifran en el esquema privado. La importación limita los campos a identificador, título truncado y fechas; no incorpora descripciones, asistentes, ubicaciones, enlaces de videollamada ni contenidos clínicos. La auditoría de diario y reasignación registra identificadores sin copiar el texto terapéutico.

Las copias de IndexedDB están separadas por cuenta y no se anuncian como cifradas. Un equipo desconectado puede conservar información ya descargada hasta reconectar o cerrar sesión. La entrega debe incluir pautas para dispositivos personales con bloqueo y un procedimiento aprobado de conservación, respaldo, recuperación y atención de solicitudes sobre datos. El informe no constituye una certificación de cumplimiento normativo ni una auditoría de seguridad independiente.

## 7 Instalación y funcionamiento sin conexión

La PWA incluye manifiesto, iconos, recursos locales y service worker de producción. Chrome y Edge pueden ofrecer instalación cuando el navegador lo habilita; en iOS se muestran instrucciones para añadir a la pantalla de inicio. Las actualizaciones se aplican mediante confirmación para evitar recargar automáticamente mientras se escribe.

El primer acceso y la primera descarga requieren internet. Después, el paciente puede consultar lo descargado y guardar registros y entradas. El profesional puede usar datos descargados y guardar notas o citas internas cuando el módulo está disponible. El guardado local se confirma antes de limpiar el formulario. La interfaz diferencia lo pendiente de enviar de lo confirmado por el servidor.

La cola usa identificadores únicos para evitar duplicados y procesa únicamente operaciones de la cuenta autora. Se reintenta al recuperar conexión, abrir o retomar la app, periódicamente mientras está visible y mediante la acción manual. Con la app cerrada, los envíos de esta cola esperan a que se vuelva a abrir; esto es independiente del trabajo de Calendar en el servidor.

Cerrar sesión borra el perfil y los datos descargados de esa cuenta, pero conserva sus pendientes aislados y el borrador del registro guiado para un futuro ingreso del mismo usuario. El borrador no se envía al servidor ni al profesional: se guarda en IndexedDB con comprobación transaccional de la cuenta activa, o en claves de demo separadas para adulto y Kids. No se sincroniza entre dispositivos; editar desde varias pestañas de la misma cuenta puede sobrescribirlo. Borrar datos del navegador o perder el dispositivo puede eliminar operaciones no enviadas y borradores. Las entradas del diario libre y otros formularios sin guardar siguen en memoria; esta recuperación se limita al registro guiado. Una denegación de permisos queda visible para revisión y no se trata como simple falta de conexión.

## 8 Pruebas y evidencia disponible

Las siguientes verificaciones se ejecutaron en el corte del 17 de octubre de 2026 y se conservan como evidencia histórica. No crearon cuentas remotas ni modificaron eventos de Google.

| Comprobación | Resultado del corte de octubre | Alcance |
| --- | --- | --- |
| npm run lint | Satisfactorio | Reglas estáticas de código |
| npm run build | Satisfactorio con aviso | Construcción y generación de PWA |
| record-model.test.mjs | Satisfactorio | Campos, fechas, límites y emociones |
| accounts-handler.test.mjs | 7 pruebas satisfactorias | Alta, roles, credenciales y restablecimiento simulados |
| google-calendar.test.mjs | 13 pruebas satisfactorias | OAuth, cifrado, paginación y fallos simulados |
| accounts-database.test.mjs | Satisfactorio | PostgreSQL embebido, RLS, cuentas, diario, cola y equipo |
| google-calendar-database.test.mjs | Satisfactorio | Aislamiento, proyección, reservas, cancelaciones y respuestas atrasadas |

La compilación avisó de un bloque JavaScript de aproximadamente 616 kB minificado, por encima del umbral de 500 kB. La construcción terminó correctamente. Conviene evaluar carga inicial en dispositivos y conexiones de destino y, si corresponde, dividir el código antes del cierre.

El repositorio también incluye pruebas de navegador para adultos y Kids, diario, cuentas, equipo, PWA, uso sin conexión y combinación de eventos de Calendar, además de contrato del servicio. Esas suites no se ejecutaron en el corte inicial de octubre. Requieren servidores, Playwright y Edge conforme a las guías; las repetidas en noviembre se enumeran a continuación.

Las guías registran comprobaciones remotas anteriores de alta y restablecimiento, transferencias, aislamiento y sincronización. Para Calendar registran autorización real, selección de calendario, importación, ejecución del programador y visualización de un evento de prueba después de corregir el filtro de caché. Estas evidencias históricas deben distinguirse de las pruebas locales de este corte. Los avisos previos del asesor de seguridad de cuentas y auditoría requieren inventario y evaluación de cierre.

Antes de entregar se debe guardar una evidencia final con fecha, versión o commit, entorno, resultado, incidencias y responsable de aceptación. Las capturas usarán datos ficticios y excluirán secretos e información clínica real.

### Validación local del 13 de noviembre de 2026: mensajes de apoyo (hito anterior)

La implementación se comprobó en Windows con Microsoft Edge sin interfaz, usando datos ficticios, Vite local en 127.0.0.1:5173 y la compilación de producción en 127.0.0.1:4173. Se instaló Playwright 1.56.1 únicamente en tmp/browser-check para ejecutar las pruebas, sin añadir una dependencia al producto. Los servicios de las pruebas de contrato y offline se simularon; estos resultados no acreditan el estado del servidor remoto.

| Comprobación ejecutada | Resultado | Alcance |
| --- | --- | --- |
| npm run lint | Satisfactorio | Reglas estáticas del código actualizado |
| npm run build | Satisfactorio con aviso de tamaño | Construcción de producción y generación de service worker; bloque principal de 620,27 kB minificado |
| node scripts/record-model.test.mjs | Satisfactorio | Contrato de campos, fechas, intensidad y una o dos emociones |
| node scripts/smoke.mjs | Satisfactorio | Frases y emojis de dos emociones para adultos/Kids, opción «Otra emoción», cancelación sin mensaje, fallo de almacenamiento con campos conservados y reintento sin duplicar; historial, vista profesional y móvil |
| node scripts/service-contract.mjs | Satisfactorio | Payload y consultas simulados, consentimiento aceptado/revocado, rechazo al guardar con formulario conservado y módulos opcionales ausentes |
| node scripts/offline-browser.mjs | Satisfactorio | Frase de calma para adulto/Kids con guardado pendiente, persistencia y recarga sin conexión, reconexión, deduplicación, rechazo/reintento y aislamiento de cuentas |
| Revisión visual adicional | Satisfactorio | Diálogo con dos emociones en escritorio adulto y Kids de 390 × 844; sin desbordamiento horizontal, botón de regreso visible y cierre con Escape |

La primera ejecución offline detectó que su simulación no contemplaba las lecturas de Calendar incorporadas anteriormente. Se completaron las respuestas ficticias de lectura y estado desconectado de Calendar, conservando los conteos originales; después pasó la suite completa. Las capturas locales de revisión están en tmp/brand/mensaje-adulto-desktop.png y tmp/brand/mensaje-kids-mobile.png, con identidades y contenido ficticios. La revisión visual usó un script temporal local, sin incorporarlo a las suites del repositorio.

No se ejecutaron nuevamente en este hito las suites de PostgreSQL, cuentas, diario, equipo, Calendar o instalación PWA independiente. No se desplegó esta funcionalidad ni se verificaron frases con cuentas reales o en producción. El catálogo es fijo, no utiliza IA ni servicios externos y no se guarda como nuevo dato del paciente. Quedan pendientes su aceptación de redacción y la comprobación en el entorno final dentro de P06. La copia Word corresponde a la versión anterior: este hito actualiza la fuente Markdown y no entrega una nueva exportación Word.

### Validación local del 13 de noviembre de 2026: borradores y calendario mensual

Se usaron Windows, Edge sin interfaz, Vite local en 127.0.0.1:5173 y compilación de producción en 127.0.0.1:4173. Playwright 1.56.1 sigue instalado únicamente en tmp/browser-check. Las identidades y el contenido de prueba son ficticios. La prueba offline utiliza sesiones y servicios simulados con IndexedDB real del navegador; no acredita cuentas reales ni el estado remoto de la base de datos.

| Comprobación ejecutada | Resultado | Alcance |
| --- | --- | --- |
| npm run lint | Satisfactorio | Código del hito integrado |
| npm run build | Satisfactorio con aviso de tamaño | Producción y service worker; bloque principal de 634,41 kB minificado |
| node scripts/record-model.test.mjs | Satisfactorio | Contrato de registros completos preservado |
| node scripts/record-draft-model.test.mjs | Satisfactorio | Datos incompletos, paso, fecha, intensidad cero, texto sin recortar, límites y formato versionado; rechazo de datos corruptos |
| node scripts/emotion-calendar-model.test.mjs | Satisfactorio | Lunes-domingo, bisiestos, cambios de año, fechas locales, horario de verano, varios registros y emociones en Managua y Nueva York |
| node scripts/record-draft-calendar-browser.mjs | Satisfactorio | Adultos/Kids, recuperación en pasos 2/3, guardado explícito y automático, recarga, campos completos, aislamiento demo, cuota de almacenamiento, descarte con confirmación, limpieza al finalizar, detalle del calendario y móvil |
| node scripts/record-draft-storage-browser.mjs | Satisfactorio | IndexedDB real: recarga, conservación al cerrar sesión, bloqueo de lectura/escritura/borrado de borrador ajeno, reingreso, fallo de cuota con valor anterior intacto y eliminación |
| node scripts/smoke.mjs | Satisfactorio | Registro adulto/Kids y frases, descarte sin éxito, reintento tras fallo, historial, vista profesional y móvil |
| node scripts/service-contract.mjs | Satisfactorio | Servicios y sesión simulados; rechazo al guardar conserva el formulario y contrato previo se mantiene |
| node scripts/offline-browser.mjs | Satisfactorio | Compilación de producción: borrador en paso 2 recuperado sin conexión, persistencia al cerrar sesión y aislamiento entre sesiones simuladas; calendario con registro pendiente; sincronización y conteos anteriores conservados |
| Revisión visual | Satisfactorio | Calendario adulto de escritorio y móvil, calendario Kids móvil y borrador Kids de 390 × 844; sin desbordamiento horizontal |

Las capturas ficticias están en tmp/brand/calendario-adulto.png, calendario-adulto-mobile.png, calendario-kids-mobile.png, borrador-adulto-restaurado.png y borrador-kids-mobile.png. Durante la revisión se corrigió la captura de una excepción síncrona de almacenamiento dentro del callback de IndexedDB para que se convierta en un error recuperable sin excepción global; la prueba de cuota confirmó que el valor anterior se conserva. Las operaciones de borrador se serializan para que guardar, descartar y completar no se adelanten a escrituras pendientes de esa instancia.

Límites y pendientes: una copia local por cuenta y navegador, sin sincronización entre dispositivos ni resolución de edición simultánea en distintas pestañas. Una pérdida del almacenamiento o un cierre antes de completar la persistencia puede perder cambios; la interfaz indica el estado de guardado y el botón explícito espera su confirmación. No se hicieron cambios de esquema ni despliegues. No se repitieron las suites independientes de PostgreSQL, cuentas, diario, equipo, Calendar o instalación PWA. La aceptación con usuarios y dispositivos de destino sigue pendiente en P06/P07, incluido el comportamiento de borradores y calendario. Por indicación del usuario, el módulo integral de consentimiento queda fuera de este hito; sus controles existentes no se modificaron. Se actualizan las fuentes Markdown sin regenerar ni entregar Word.

## 9 Historial de hitos y decisiones

| Fecha local | Hito | Evidencia |
| --- | --- | --- |
| 14 de octubre de 2026 | Base inicial y aviso de instalación | Commits 1438fc7 y d728447 |
| 15 de octubre de 2026 | Diario terapéutico y funcionamiento sin conexión | Commit 6f03a28 y guías del módulo |
| 16 de octubre de 2026 | Varios profesionales y asignación de pacientes | Commit efb4917 y guía de equipo |
| 16 de octubre de 2026 | Configuración y pruebas reales de Calendar | Guía de Calendar; cambios locales aún sin commit |
| 17 de octubre de 2026 | Inicio del informe acumulativo y verificación local | Este informe y comandos de la sección 8 |
| 13 de noviembre de 2026 | Frases relacionadas con el emoji después de guardar, para adultos y Kids | Commit local 0b7af57 y validación del hito en la sección 8 |
| 13 de noviembre de 2026 | Borrador recuperable y calendario emocional mensual para adultos y Kids | Cambios locales sobre 0b7af57; lint, build, modelos, navegador, IndexedDB, contrato, offline y revisión visual de la sección 8 |

Se mantuvo el esquema original como base para evitar reemplazar datos o políticas existentes. El registro guiado y el diario se separaron para permitir escritura libre sin perder la estructura de seguimiento. Se eligió un responsable activo por paciente, con acceso clínico limitado por asignación. Se adoptó el alta con contraseña temporal entregada por el profesional. Calendar funciona en modo de lectura y la vinculación de pacientes es manual. Los envíos sin conexión conservan la fecha de escritura y usan claves para evitar duplicados.

Para los mensajes de apoyo se eligió un catálogo local de 24 textos (12 emociones por dos programas), disponible sin conexión y sin modificar tablas, permisos ni el contenido guardado. El diálogo se abre únicamente desde la confirmación de guardado y usa las emociones devueltas por ese proceso. Se mantiene visible el estado de envío pendiente, y cerrar el mensaje no genera otro registro. El texto permanece hasta que el paciente decide cerrar el diálogo.

Para continuar después se eligió un borrador local por paciente, separado del registro completo y de la cola de sincronización. Se conserva al cerrar sesión para permitir retomarlo desde la misma cuenta. El calendario utiliza los registros ya cargados, sus fechas locales y las tarjetas de detalle existentes, complementando la gráfica semanal sin añadir consultas al servidor ni cambiar datos clínicos. Ambas funciones reutilizan el mismo flujo para adultos y Kids.

## 10 Pendientes y criterios de aceptación

| ID | Trabajo de cierre | Evidencia necesaria para aceptarlo |
| --- | --- | --- |
| P01 | Aprobar alcance, destinatarios y responsables | Lista de funcionalidades y responsables aceptada |
| P02 | Completar consentimientos y representantes | Documentos versionados y flujo de aceptación y revocación probado |
| P03 | Definir dominio y publicar con HTTPS | Acceso por rol y rutas directas operativos en el dominio |
| P04 | Ajustar Auth, orígenes y retornos de Google | Alta, cambio de contraseña y OAuth en la URL final |
| P05 | Confirmar instalación y permisos de módulos | Inventario de migraciones y funciones del entorno final |
| P06 | Ejecutar aceptación integral | Evidencia de adultos, Kids, profesional y administración |
| P07 | Verificar PWA y móviles | Instalación, actualización y pruebas offline; Safari en dispositivo Apple |
| P08 | Cerrar revisión de seguridad | Avisos inventariados y resueltos o aceptados con fundamento |
| P09 | Definir respaldos y operación | Procedimiento y prueba de recuperación, soporte y monitoreo |
| P10 | Medir rendimiento y capacidad | Carga inicial y frecuencia de actualización adecuadas al equipo |
| P11 | Consolidar versión de entrega | Commit o etiqueta, cambios incluidos y paquete reproducible |
| P12 | Completar manuales y aceptación formal | Guías, capturas ficticias, capacitación y acta aprobada |

La aceptación funcional debe comprobar un ciclo completo: alta, cambio de temporal, consentimiento válido, registro y diario del paciente, consulta por el profesional, denegación a una cuenta ajena, transferencia, escritura sin conexión y sincronización sin duplicados. Para los mensajes se revisarán las 12 emociones y su redacción en adultos/Kids, selección de dos emojis, ausencia de mensaje al fallar o descartar y aclaración de guardado pendiente. Para borradores se comprobarán recuperación parcial tras recargar/cerrar sesión, separación de cuentas, error de almacenamiento, descarte y limpieza al completar; para el calendario, fecha local, varios registros por día, cambio de mes/año, días vacíos y consulta móvil/sin conexión. Para Calendar se comprobarán autorización, cita vinculada, reprogramación, cancelación y vista limitada del paciente en el entorno definitivo.

No se consideran incluidos actualmente la revisión del diario en tiempo real, las notificaciones automáticas, las invitaciones de calendario, la creación de videollamadas ni la escritura de eventos de Google desde ClearMind. Cualquier ampliación se registrará como nuevo alcance.

## 11 Guía resumida para uso y operación

El paciente recibe sus credenciales, cambia la temporal, completa el proceso de consentimiento y entra a su espacio. Puede registrar una situación, revisar su historial, escribir en el diario y consultar sus citas disponibles. Antes de cerrar un dispositivo debe revisar el indicador de pendientes para saber qué se ha enviado.

El profesional entra con su cuenta personal, agrega pacientes con el responsable correcto, revisa fichas y diarios y utiliza la agenda. Puede pausar o reactivar el seguimiento y restablecer contraseñas de sus pacientes. Para Calendar conecta la cuenta, elige calendario, vincula citas con horario y comprueba la información que recibe el paciente.

Administración incorpora profesionales mediante el proceso de confianza y gestiona asignaciones desde su panel. La persona técnica instala dependencias con el archivo de bloqueo, configura únicamente las variables públicas previstas para el cliente, construye con npm run build y publica dist en un hosting compatible con rutas de aplicación. Los secretos y las funciones de servidor se configuran por separado. Los pasos exactos por módulo están en las guías del repositorio.

## 12 Documentación de entrega y mantenimiento del informe

El paquete final debe reunir código y versión identificable, este informe actualizado, manuales por rol con capturas, guía de despliegue y migraciones, resultados de pruebas, inventario de configuración sin valores secretos, procedimientos de respaldo y recuperación, pendientes aceptados y acta de entrega. La titularidad de servicios y accesos se documentará y se transferirá por un canal seguro, separado del informe.

La fuente editable del informe se conserva en docs/INFORME_DESARROLLO.md. La copia Word se genera mediante scripts/generate-development-report.py. Después de cada hito se actualizarán alcance, decisiones, pruebas, limitaciones, pendientes e historial. Solo se marcará como validado lo que tenga evidencia. La exportación final se realizará al cerrar el desarrollo y deberá corresponder a la misma versión del código aceptada.

### Fuentes del proyecto

- README.md y package.json para alcance, ejecución y tecnologías.
- src/App.jsx, src/features/, src/offline/ y vite.config.js para rutas e implementación.
- supabase/schema/clearmind_base.sql y supabase/migrations/ para estructura y evolución.
- supabase/ACCOUNT_SETUP.md para cuentas y cambio de contraseña.
- supabase/CARE_TEAM_SETUP.md para roles, traslados y privacidad.
- supabase/OFFLINE_SETUP.md para persistencia, sincronización y límites.
- supabase/GOOGLE_CALENDAR_SETUP.md para integración y validaciones históricas.
- scripts/ y el historial Git para pruebas e hitos.

### Control de revisiones

| Versión | Fecha local | Cambios |
| --- | --- | --- |
| 0.1 | 17 de octubre de 2026 | Primera consolidación funcional y técnica, pruebas locales y criterios de cierre |
| 0.2 | 13 de noviembre de 2026 | Mensajes de apoyo relacionados con las emociones para adultos/Kids, validación local, límites y pendientes de aceptación; fuente Markdown actualizada sin regenerar Word |
| 0.3 | 13 de noviembre de 2026 | Borradores recuperables por cuenta y calendario mensual; implementación y pruebas locales, revisión visual, límites de persistencia y alcance diferido de consentimiento; sin nueva copia Word |
