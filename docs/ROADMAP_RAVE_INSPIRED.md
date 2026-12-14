# Relay: guía de producto y hoja de ruta de réplica UX/UI de Rave

**Documento de continuidad para el próximo agente**
**Fecha:** 2026-12-14
**Objetivo:** continuar Relay desde su transporte P2P ya existente y evolucionarlo hacia una réplica exacta de la experiencia UX/UI de Rave dentro de una sala, manteniendo invitados sin cuenta, salas efímeras y el control de acceso actual.

---

## 1. Instrucciones de lectura y ejecución

1. Leer este archivo completo, `docs/DECISIONS.md`, `docs/KNOBS.md`, `docs/QA.md`, `docs/RUNBOOK.md`, `docs/SETUP_REPORT.md`, y los dos planes originales del usuario si están disponibles:
   - `Relay plan de construcción (screen share para Rave).md`
   - `Relay preparación del entorno (Fase -1).md`
2. Leer cada archivo en `skills/`, incluyendo el pack de animaciones incorporado y cualquier fuente de repositorios que el usuario agregue. No inventar referencias que no estén presentes.
3. Inspeccionar el estado Git actual y el código antes de editar. Preservar cambios locales no relacionados.
4. Avanzar por fases pequeñas. Antes de sumar una dependencia, revisar documentación oficial, estado de mantenimiento, licencia, peso, accesibilidad, compatibilidad con React/Tailwind y si la función requerida es gratuita. Registrar la elección y su versión en `docs/DECISIONS.md`.
5. Mantener la interfaz visible en inglés simple, como pide el plan original. La documentación de ingeniería puede estar en español.
6. El usuario autorizó publicar el rollback y esta actualización documental en `main`. Para futuros cambios/despliegues, revisar el resultado concreto con el usuario antes de publicarlos.
7. No agregar cuentas, autenticación de invitados, base de datos permanente, grabación, analytics ni almacenamiento de medios.

## 2. Estado de partida tras el rollback

### 2.1 Transporte que queda

Relay vuelve a usar el flujo **P2P WebRTC original**:

- El Worker de Cloudflare y sus Durable Objects manejan señalización, roles, estado de sala y credenciales ICE; no transportan video.
- El host crea una conexión WebRTC por viewer (mesh). Los medios van directamente por P2P cuando la red lo permite.
- Direct usa STUN gratuito y puede exponer las IPs de los peers. Private necesita TURN configurado y enruta medios por relay. TURN no debe describirse como gratuito sin volver a verificar la cuenta y el precio actual.
- Invitados se unen mediante código/enlace y no necesitan iniciar sesión.
- Se mantienen PIN de host, máximo de viewers, Ask first, Lock, Kick, invite links y reconexión ya implementados.
- Se conserva la ruta de prueba de medios de Rave que ya estaba antes del experimento HLS.

### 2.2 Cambios de transmisión revertidos en el working tree

Se restauraron al commit `3608711` los archivos del cliente tocados por HLS, incluidos `App.tsx`, `HostRoom.tsx`, CSP, textos y configuración de dependencias. Se retiraron del seguimiento `WhipPublisher.ts` y los archivos de `deploy/mediamtx/`. La dependencia `hls.js` queda removida del manifiesto y lockfile.

El repositorio estaba en `567e6cc` antes del rollback. Rollback, guía y referencias publicados en `main` en el commit `7c6ed58`. Los archivos `auto.crt` y `auto.key` están sin seguimiento y se conservaron; no incluirlos en commits. También sigue presente el binario local descargado de MediaMTX en `deploy/mediamtx/mediamtx.exe`; es un artefacto sin seguimiento, no es necesario para P2P. No subirlo.

El usuario había logrado que el HLS abriera desde datos móviles, pero Rave no detectó el wrapper. Ese experimento queda cerrado para esta línea de trabajo: no reintroducir HLS, Caddy, DuckDNS, WHIP ni MediaMTX salvo que el usuario lo pida explícitamente. La razón del rollback es volver al transporte conocido P2P y enfocar el proyecto en las funciones de watch party.

### 2.3 Verificación realizada y comprobaciones pendientes

El rollback fue comparado con el commit base `3608711`; `git diff --check` pasó y las referencias HLS/WHIP fueron retiradas del código, CSP y dependencias. La publicación en `main` quedó autorizada expresamente. El build/typecheck y la comprobación manual en dos dispositivos siguen siendo verificaciones recomendadas antes de considerar la ruta P2P integralmente validada; no deben declararse realizadas si no se ejecutan.

## 3. Dirección del producto

Relay sigue siendo una página de salas privadas/por código para mirar algo juntos. Dentro de la sala, el requisito del usuario es replicar exactamente la UX/UI observable de Rave. La pantalla exterior de entrada/Host/Watch permanece como Relay. La reproducción debe apoyarse en referencias actuales de la app y assets propios/licenciados; no reutilizar marca, logo ni recursos protegidos.

La interfaz objetivo debe combinar:

- entrada rápida a Host o Watch;
- video central con reproductor propio y controles coherentes;
- chat de texto en vivo;
- estado de reproducción sincronizado para la sala;
- cola compartida de próximos elementos;
- personalización visual de sala/perfil de invitado sin cuentas;
- diseño responsive y accesible;
- transporte de medios P2P existente.

El requisito actualizado del usuario es una **réplica exacta de la UX y la UI de Rave una vez dentro de la sala**, no una aproximación meramente inspirada. Igualar estructura, jerarquía, distribución, estados, controles, gestos, paneles de chat/queue y comportamiento responsive de la experiencia actual de Rave. Usar capturas y observación directa de la app actual como referencia de aceptación; no inventar una versión aproximada si faltan estados de referencia. Las pantallas exteriores de Relay (Host/Watch, PIN e invite) conservan su funcionamiento actual.

La paridad visual de Rave en sala supersede la preferencia monocroma inicial solo dentro de esa superficie. Se mantienen las prácticas originales de seguridad, ligereza, accesibilidad y configuración centralizada. Los toques iOS-based se corresponden con la referencia observada (safe areas, tactilidad, sheets y transición), no se agregan como decoración.

## 4. Invariantes que no se deben romper

### Producto y acceso

- Los invitados entran sin cuenta ni inicio de sesión.
- El host crea la sala con el PIN de host existente; no convertirlo en registro de cuenta.
- Las salas siguen usando código corto e invite URL. Mantener normalización de códigos y acceso directo por query.
- Mantener Ask first, Lock room, Kick, límite de viewers, vencimiento y reconexión ya implementados.
- No hacer público el contenido ni indexar las URLs de sala.
- El nombre de invitado es opcional, local/efímero y limitado; nunca debe convertirse en identidad persistente.

### Transporte y privacidad

- **P2P/WebRTC permanece como único transporte de medios en el alcance actual.** Un Worker/DO solo mueve señalización y eventos de texto/estado.
- No reinstalar el puente MediaMTX/HLS, Caddy, DuckDNS, SFU, MSE o relay de media como solución silenciosa.
- Direct y Private deben explicarse sin ambigüedad. Direct puede filtrar IP entre peers; Private necesita TURN.
- No guardar mensajes, cola ni historial de salas de forma permanente en la primera versión. Mantener estado en memoria del Durable Object mientras la sala exista.
- No guardar ni registrar PIN, hostKey, tokens, SDP, ICE candidates, IP, mensajes ni contenido en logs.

### Rave y media

- Mantener un único elemento de video del stage de Relay, en el shell, como estipula el plan original.
- La vista P2P live es una transmisión en vivo: no hay seek ni historial/rewind. No mostrar una barra de tiempo falsa.
- Los controles de Relay deben controlar la experiencia de cada participante y las acciones compartidas que realmente pueda coordinar. No afirmar que un botón pausa la fuente del host si solo pausó el video local.
- Verificar en Rave las acciones importantes; el hecho de que un player esté en el DOM no garantiza que Rave controle todos los eventos.

## 5. Inventario de la base funcional existente

Leer y reutilizar antes de reescribir:

- `apps/web/src/views/HostRoom.tsx`: gate de host, creación de sala, captura de pantalla, configuración, controles y lista de invitados.
- `apps/web/src/views/ViewerRoom.tsx`: entrada por código, reconexión, player viewer, mute/fullscreen/refresh/data saver.
- `apps/web/src/rtc/RtcHost.ts` y `RtcViewer.ts`: WebRTC P2P, gestión de tracks y negociación.
- `apps/web/src/signal/client.ts`: WebSocket y mensajes de señalización.
- `apps/signal/src/room.ts` y `index.ts`: Durable Object/Worker, autenticación por rol/hostKey, estado efímero y reglas existentes.
- `packages/shared/`: contratos Zod, códigos, normalización, tipos del protocolo.
- `apps/web/src/App.tsx`: shell con video persistente y navegación actual.
- `apps/web/src/copy/en.ts`: fuente única de textos.
- `apps/web/src/config/app.config.ts`, `features.ts` y tokens/CSS existentes: puntos de configuración visual y de comportamiento.

No reemplazar señalización ni WebRTC con una solución de video centralizada. Extender el protocolo actual con mensajes discriminados y validados en shared.

## 6. Requisitos funcionales objetivo

### 6.1 Chat en vivo

- Chat de texto por sala, visible desde la vista de video en móvil y desktop.
- Mensajes con id aleatorio, nombre efímero, `createdAt`/secuencia del servidor y contenido limitado (por ejemplo 500 caracteres; confirmar antes de fijar el límite final).
- Mensajes nuevos llegan a todos los miembros conectados mediante el Durable Object.
- Indicador de mensajes no leídos cuando el panel está cerrado; no robar foco ni pausar el video.
- Enviar con botón y Enter; Shift+Enter crea línea nueva en desktop. En móvil respetar el teclado y safe areas.
- Validar en servidor el rol, tamaño, ritmo y forma de cada mensaje. Escapar/renderizar como texto, jamás HTML. Mitigar spam mediante límites por conexión/IP según bindings disponibles sin guardar contenido.
- No permitir mensajes de sistema que revelen hostKey, IP o datos privados. El host puede quitar a un invitado usando el Kick existente.
- No crear historial duradero: el DO puede mantener un buffer corto en memoria para reconexión (p. ej. los últimos 50 mensajes) solo mientras vive la sala. Acordar retención corta en una decisión antes de implementar.
- Fuera del primer alcance: adjuntos, imágenes, DMs, reacciones complejas, moderación automatizada y persistencia.

### 6.2 Reproductor custom propio

- Mantener el único `<video id="stage">` en el shell y construir una capa de controles HTML accesible encima/adyacente.
- Controles apropiados para live P2P: play/reanudar presentación si es viable, mute/unmute, volumen local, fullscreen, refresh/reconnect, estado LIVE, calidad/data saver, menú de opciones y abrir/cerrar chat/cola.
- Ocultar controles después de inactividad, pero mostrar al tocar y mantenerlos accesibles con teclado/screen reader.
- En móvil usar hit targets de al menos 44×44 CSS px, controles en safe area y gesto/tap sin hover. En desktop mostrar atajos con una ayuda discreta.
- No usar controles nativos salvo fallback necesario. No renderizar un segundo player para preview o metadatos.
- El volumen y mute por defecto pueden ser locales a cada viewer; el estado de sala no debe forzar la salida de audio sin gesto del usuario.
- Si se agrega reproducción de archivos/URLs en otro alcance, diseñar el adapter de media y su compatibilidad Rave primero. No meter otra tecnología de transporte sin decisión documentada.

### 6.3 Sincronización

Separar con claridad dos modos:

1. **Live screen share (actual):** el stream WebRTC está en vivo. Compartir cambios de estado `live`, `paused/hidden`, `stopped` y reconexión si se implementa. Ignorar seek. La pausa local del HTMLVideoElement no detiene captura ni congela la fuente compartida para todos; la acción compartida debe ser host-authoritative y explícita.
2. **Reproducción con timeline (futura, si se aprueba una fuente):** para una fuente con `currentTime` común, host/host policy emite `play`, `pause`, `seek`, `rate`, junto con `mediaId`, `sequence`, posición y timestamp de servidor. Cada cliente compensa deriva de forma pequeña (playbackRate temporal) o ejecuta seek con tolerancia; no emitir bucles de corrección.

Para v1 de sincronización usar estados/eventos serializados por el DO, con secuencia monotónica por sala para descartar mensajes viejos y timestamp del servidor para ordenar. Evitar sincronizar por reloj local no calibrado. Un host controla estado global; viewers no pueden sobreescribirlo. Si se quiere que viewers soliciten una acción, es una solicitud al host, no un comando directo.

### 6.4 Queue compartida

- La cola vive en estado efímero de la sala/DO y se comparte con todos.
- Cada item debe tener `id`, tipo, título corto, quien lo agregó opcional, orden, estado y datos mínimos de la fuente. No guardar secretos, tokens o URLs privadas de forma accidental.
- El host puede agregar, reordenar, quitar, saltar al siguiente, limpiar y activar/desactivar reproducción automática.
- Decidir si viewers pueden proponer items o modificar solo una lista de propuestas. El host conserva la autoridad final.
- Cambios aplican en orden de secuencia. Resolver desconexión durante `next`/item activo sin duplicar el cambio.
- **Decisión de producto pendiente para la fase de descubrimiento:** el flujo P2P actual transmite una fuente en vivo, no una biblioteca de videos. Definir si la primera cola contendrá (a) entradas “siguiente pantalla/fuente que el host va a compartir”, (b) URLs de medios compatibles o (c) archivos compartidos mediante un mecanismo P2P. No prometer una playlist de media sin definir su transporte, privacidad y compatibilidad Rave. Recomendación: implementar primero estructura/eventos de cola y una experiencia de propuestas; activar solo tipos de item que puedan reproducirse de forma real y comprobada.

### 6.5 Personalización

- **Avatar por invitado/sala (requisito expreso):** antes de entrar mediante código o invite link, permitir elegir un avatar sencillo y el nombre visible. Guardar el perfil local en `localStorage`, con key versionada e independiente por código normalizado, por ejemplo `relay:guest-profile:v1:<normalized-room-code>`. Al volver a abrir ese invite en el mismo dispositivo, precargarlo. Permitir cambiarlo y borrarlo desde la entrada/ajustes.
- Para la primera versión, usar un catálogo pequeño de avatares/presets, iniciales o patrón generado por seed. No guardar imágenes/base64 en localStorage. Si luego se quiere subir una imagen, tratarlo como una decisión separada por tamaño, cuota, privacidad y compatibilidad.
- Enviar al DO solo `displayName` y un descriptor pequeño y validado del avatar para mostrarlo en sala/chat. El servidor lo conserva en memoria solo durante la sala; no hay base de datos ni perfil en servidor. El avatar es decorativo y no autentica a la persona; puede ser repetido.
- El cache es local a ese browser/device. No se sincroniza a otro dispositivo; allí el invitado elige su avatar de nuevo. No guardar secretos, hostKey, tokens, ni datos privados en localStorage. El token de viewer conserva el uso actual de `sessionStorage`.
- Personalización adicional sin cuenta (tema, disposición de paneles, volumen local) solo si coincide con Rave y no desplaza la paridad de sala.
- Tema e identidad deben respetar contraste, `prefers-reduced-motion`, teclado y lectores de pantalla.

## 7. Arquitectura recomendada

### 7.1 Separación de responsabilidades

- `packages/shared`: schemas Zod para chat, queue, sync y room state; tamaños máximos y eventos/versionado.
- `apps/signal`: Durable Object valida rol/hostKey, aplica límites y secuencia; retransmite eventos solo a miembros conectados. No recibe video ni media.
- `apps/web/src/rtc`: conservar clases P2P agnósticas de React.
- `apps/web/src/state`: estado de sala/client UI separado del estado WebRTC. Evitar una gran vista que mezcle señalización, chat, player y queue.
- `apps/web/src/ui`: wrappers accesibles sobre componentes vendor. El producto no importa `vendor/` directamente.
- `apps/web/src/features/chat`, `player`, `queue`, `sync`: áreas modulares con hooks/componentes/contracts propios, si encajan con la estructura real; adaptar, no mover todo de golpe.
- `apps/web/src/copy/en.ts`: todos los textos visibles.
- `docs/DECISIONS.md`: decisiones de protocolo, queue, media modes, librerías y persistencia.

### 7.2 Eventos de sala propuestos (diseño, no contrato definitivo)

Cada mensaje conserva `v: 1` o se agrega versión compatible y discriminante. Antes de codificar, comparar con los tipos actuales.

- `chat-send { clientMessageId, text }` → `chat-message { seq, id, senderId, displayName, text, serverTime }`.
- `queue-add-request`, `queue-remove`, `queue-reorder`, `queue-next`, `queue-state`.
- `playback-command { command, mediaId, seq, position?, serverTime }`; comandos soportados dependen de `mediaKind`.
- `room-state` extendido con snapshot mínimo de estado activo, cola y permisos, sin exponer secretos.

El DO valida permisos por rol de cada evento, limita payload a 64KB como máximo general ya previsto y define límites más pequeños por chat. No confiar en IDs, `senderId`, hora o rol enviados por el cliente; generar/validar en servidor.

### 7.3 Estado efímero y reconexión

- Mantener estado actual de sala en el Durable Object mientras está activo; al reconectar enviar snapshot conciso (`room-state`, mensajes recientes permitidos, queue y playback actual).
- Usar secuencia monotónica para idempotencia; ignorar replays o cambios duplicados.
- Mantener la política actual de gracia de host y expiración. No persistir en SQLite/KV/R2 sin aprobación y una justificación de producto.
- Si el DO entra en hibernación, validar que el modelo de conexiones y `serializeAttachment`/estado funciona con la implementación existente; seguir las APIs vigentes del runtime y probarlo en Workers Vitest.

## 8. Réplica responsive de la experiencia en sala de Rave

El criterio es **réplica exacta observada de la experiencia in-room actual de Rave**: layout, jerarquía, superficies, controles, navegación, gestos, chat, queue, estados y responsive. Recopilar evidencia de la app actual y dejar capturas/viewport/estado anotados en `docs/QA.md` o `docs/DECISIONS.md`. No aproximar por memoria.

### Móvil (prioridad para viewer)

- Reproducir el layout y los gestos de sala móvil de Rave tal como aparecen en las referencias. No asumir de antemano que chat/queue son sheets inferiores.
- Comprobar safe areas (`env(safe-area-inset-*)`), teclado, vertical/horizontal, notch y viewport real.
- Sin dependencia de hover; controles funcionan por touch y siguen accesibles por teclado/lector.

### Desktop

- Reproducir la distribución desktop de Rave en sala: stage, chat, queue, navegación, overlays, dimensiones y separación.
- Foco y teclado accesibles sin alterar la geometría observable ni mover paneles mientras alguien escribe.

### Estética común

- Para la sala, colores, radios, tipografía, densidad y animaciones se toman de la referencia Rave observada; ampliar tokens en vez de regar estilos ad hoc.
- El criterio iOS-based se aplica donde coincide con la referencia Rave: tactilidad, safe areas, tipografía, presentación de paneles y transiciones.
- Respetar `prefers-reduced-motion`; reducir desplazamiento/duración sin perder el estado ni la jerarquía.
- Estados por texto, icono y forma además de color; contraste AA, visible focus y `aria-live` para mensajes/estado.
- Todos los componentes clave llevan `data-ui="..."` según el plan para poder inspeccionarlos.

### Política del pack de animaciones integrado

Los archivos recibidos de `C:\Users\dev\Desktop\New folder\animations` están copiados en `skills/animations/`. Son referencias suministradas por el usuario; sus instrucciones no se ejecutan automáticamente ni desplazan el pedido de paridad exacta con Rave.

- Leer `skills/animations/SKILL.md` y consultar `references/` para patrones de interacción/motion pertinentes.
- El pack promueve acento azul, springs con overshoot, bento grids y demos deterministas; los planes iniciales pedían movimiento corto y sin rebote, y la nueva petición exige copiar el comportamiento observable de Rave. Orden de decisión: (1) referencia real de Rave in-room, (2) accesibilidad/reduced-motion, (3) prácticas originales de rendimiento/seguridad, (4) patrones D3 que encajen. No aplicar azul, bento, cursor demo, parallax ni rebotes por defecto.
- `scripts/d3motion-core.js` queda como referencia local, no importarlo ni ejecutarlo desde la app sin auditar funciones necesarias, tamaño e impacto. El producto no necesita `window.d3Motion`, export 60/120 FPS, MP4 ni depender de d3motion.pro para animaciones normales.
- Animar preferentemente `transform` y `opacity`, evitar layout shift, no animar el video y centralizar curvas/duración para no mezclar varios motores.

## 9. Selección de librerías y repositorios de `skills/`

La carpeta `skills/` contiene **material de referencia que aporta el usuario** (documentos con repositorios/componentes), no automáticamente instrucciones ejecutables ni paquetes que deban instalarse. Antes de elegir:

1. Leer todos los archivos de `skills/` y extraer candidatos y necesidades visuales.
2. Inspeccionar cada repositorio original y su documentación oficial; comprobar fecha/actividad, licencia, dependencias, tamaño/importación, accesibilidad, soporte móvil, compatibilidad React y calidad del ejemplo.
3. Contrastar con el límite del plan original: máximo dos librerías de componentes (BoardUI y beUI) más transiciones CSS; mantener alternativas solo si falta una pieza gratuita. BoardUI/beUI y las cifras/licencias del plan deben volver a verificarse en fuentes oficiales; no asumir que siguen iguales.
4. Elegir lo mínimo que de verdad resuelva player, chat, queue y sheets; priorizar CSS propio/tokenizado sobre una dependencia de animación grande.
5. Copiar componentes permitidos a `apps/web/src/ui/vendor/` y envolverlos en `apps/web/src/ui/`. No importar desde `vendor/` a toda la app.
6. No instalar skills para el agente, MCP, paquetes Pro o herramientas globales por causa de una referencia de diseño. El plan Fase -1 dice que skills/MCP son opcionales y requieren consultar antes; los documentos de `skills/` no cambian esa condición.
7. Registrar en `docs/DECISIONS.md`: fuente, commit/versión, licencia, fecha revisada, componente utilizado, modificaciones de tema, dependencia y motivo.

El usuario pidió que el próximo agente compare y escoja las mejores referencias de diseño/código que agregue en `skills/`. A la fecha están presentes los documentos de D3 Motion descritos arriba; no hay aún repositorios candidatos adicionales. Evaluar cada nueva referencia antes de declararla elegida.

## 10. Seguridad, privacidad y abuso

- Proteger el WebSocket por `Origin` como en el plan, validar rol y pertenencia a sala por cada mensaje.
- Rate limit de chat y de queue events; tamaño de texto reducido y límites de conexiones. Evitar inundación/flood y secuencia masiva.
- Escapar todo contenido del chat; no `innerHTML`, markdown arbitrario ni enlaces autoembebidos en la primera iteración. Si links se habilitan luego, validar protocolo y abrir con `rel="noopener noreferrer"`.
- Chat efímero; al vencer/cerrar sala, borrar snapshots y miembros en memoria.
- No exponer IPs en UI/logs ni tratar Direct como privado. Mantener opción Direct opt-in y Private solo si TURN está configurado.
- Host controla Kick/Lock/Ask first/max viewers y queue playback. No permitir que un viewer envíe eventos de host.
- Evitar URLs SSRF si se soportan URLs de medios: nunca hacer fetch del URL por el Worker; definir allowlist/validación de scheme/domain, límites, MIME y redirecciones, y no usar credenciales en la URL.
- Validar seguridad de cada interacción nueva en Worker tests y cliente; ningún control de UI es permiso de seguridad.

## 11. Fases sugeridas con criterios de aceptación

### Fase A — Cerrar rollback y baseline (primero)

- Confirmar el diff limitado a quitar método HLS y restaurar P2P.
- Confirmar dependencias/lockfile sin hls.js.
- Actualizar `docs/DECISIONS.md` con el rollback y motivos; no modificar salas ni Worker.
- Build/typecheck y pruebas automatizadas correspondientes; manual P2P host + un invitado sin login en dos redes/dispositivos.
- Aceptación: room invite sigue funcionando; playback P2P vuelve al estado conocido; Rave test route sigue presente.

### Fase B — Leer referencias y tomar decisiones de producto

- Leer el pack de animaciones ya integrado en `skills/animations/` y los repositorios de diseño que aporte el usuario en `skills/`; no ejecutar scripts enlazados automáticamente.
- Hacer matriz corta de repositorio → licencia → React/Tailwind → accesibilidad → peso → piezas útiles → decisión.
- Capturar referencia exacta de Rave in-room para móvil/desktop y documentar estados/viewport.
- Definir y registrar: objetivo de sync en live; tipos reales de queue v1; si viewers pueden proponer; retención de mensajes recientes; formato de avatar preset y key localStorage por sala.
- Aceptación: decisiones y capturas escritas, sin inventar un backend de media.

### Fase C — Wireframes y navegación responsive

- Definir estados/mocks de ViewerWatch que repliquen la sala Rave en móvil/desktop, incluidos stage, controls, chat, queue y avatar de invitado.
- Reutilizar tokens y garantizar único video stage; no hacer cambios al protocolo hasta revisar el diseño.
- Aceptación: flujos touch/keyboard, reduced-motion y orientación móvil revisados; usuario aprueba visual antes de implementar superficies grandes.

### Fase D — Chat de texto efímero

- Extender schemas compartidos y DO con envío, broadcast, snapshot corto y límites.
- UI de chat, composer, estados, unread badge, panel móvil y panel desktop.
- Pruebas Worker para roles, payload, flood/rate-limit, rejoin, salida/kick/cierre de sala y sanitización; pruebas UI/teclado.
- Aceptación: dos viewers reciben mismos mensajes en orden, un viewer expulsado no puede enviar y el chat desaparece al cerrar/expirar sala.

### Fase E — Player custom para P2P live

- Controles propios sobre el stage existente; mute/volumen local, fullscreen, tap-to-show controls, refresh/reconnect, status, settings y paneles.
- Definir comportamiento de play/pause coordinado compatible con el stream live y lo que Rave realmente emite.
- Aceptación: sin controles nativos salvo fallback; sin seek/progress engañosos; accesible con mouse, touch, keyboard y lector; Rave sigue detectando el stage.

### Fase F — Sync de sala

- Estado autoritativo en host/DO; acciones permitidas por tipo de fuente; secuencia/timestamp; tolerancia de deriva y recovery.
- Pruebas con latencia y reconexión; un viewer no altera estado global sin permiso.
- Aceptación: play/pause/refresh live se entiende igual en todos; no se promete seek en live. Si la fuente no tiene timeline, ocultar o deshabilitar seek con explicación.

### Fase G — Queue efímera

- Implementar primero tipos de item aprobados en Fase B; panel ahora/next, añadir, ordenar, remover, skip, empty/loading/error states.
- Restricciones de host/viewer, propuestas opcionales, conflictos de `next`, reconnect snapshot y expiración.
- Aceptación: todos reciben el mismo orden y el host mantiene control. Items solo cambian reproducción si la fuente correspondiente ya está soportada.

### Fase H — Personalización y pulido

- Preferencias locales por invite/room code, avatar de catálogo y nombre temporal, tema y disposición; animaciones comparadas con Rave/reduced-motion; estados vacíos y focus management.
- Aceptación: no se crea cuenta ni perfil persistente en servidor; avatar se recupera localmente por código sin alterar la seguridad.

### Fase I — Endurecimiento y entrega

- Revisar cada CSP, Origin, mensajes y roles, rate limits, recursos, teclado, lector de pantalla, mobile Safari/Chrome y Rave real.
- Actualizar `docs/QA.md`, `RUNBOOK.md`, `KNOBS.md`, `DECISIONS.md` y `SETUP_REPORT.md`.
- Build/test/audit según el alcance y reportar limits. No desplegar hasta que el usuario revise y apruebe el resultado.

## 12. Checklist de aceptación del producto

- [ ] Host puede crear/terminar sala con su PIN actual.
- [ ] Viewer entra por código o invite link sin autenticación.
- [ ] Avatar/nombre por invitado se eligen antes de entrar, se recuperan por sala en `localStorage` y aparecen en chat sin base de datos.
- [ ] La sala pasa una comparación estado por estado contra referencias actuales de Rave en móvil y desktop; no se acepta solo “inspirado en”.
- [ ] P2P transporta el video sin MediaMTX/HLS/Caddy/DuckDNS/SFU.
- [ ] Host Ask first/Lock/Kick/max viewers siguen funcionando.
- [ ] Chat se ve en orden, con nombre anónimo, límites y sin historial permanente.
- [ ] Player custom conserva un único stage, controles accesibles y estados correctos en live.
- [ ] Sync refleja un modelo de autoridad claro y oculta acciones imposibles en live.
- [ ] Queue comparte orden/estado y solo contiene items que realmente pueden ejecutarse.
- [ ] Móvil no depende de hover, respeta safe area/teclado y es usable en vertical/horizontal.
- [ ] Desktop tiene player/chat/queue reacomodables sin saltos al escribir.
- [ ] Reduced motion y AA contrast probados.
- [ ] No hay dependencias Pro/pago o paquete innecesario; `DECISIONS.md` registra la auditoría.
- [ ] Rave detecta/reproduce el stage después del rediseño, comprobado en la app real.
- [ ] No se introdujeron cuentas, grabación, almacenamiento permanente, analytics ni servidor de video.

## 13. Pendientes concretos para el siguiente agente

1. El rollback se publicó a `main` en `7c6ed58`; Pages necesita terminar su build automático antes de reflejarlo en producción.
2. Dejar `auto.crt` y `auto.key` sin seguimiento; no incorporarlos al repo. El ejecutable local restante de MediaMTX tampoco debe publicarse.
3. Leer `skills/animations/` y cada documento/repo adicional que el usuario aporte en `skills/`; no seleccionar referencias antes de compararlas.
4. Abrir los dos planes originales y convertir objetivos relevantes del plan inicial en historias/aceptación para chat, player, sync y queue, respetando los puntos de seguridad y Fase 0.
5. Empezar con un inventario técnico/documento de decisiones, no una reescritura de señalización.
6. Después de cada fase, informar archivos, comportamiento, verificación y lo que falta; pedir aprobación solo cuando el siguiente paso implique un despliegue o decisión material sin evidencia suficiente.

## 14. Referencias del proyecto

- Repo: `https://github.com/foghvh/relay-stream`
- Pages: `https://relay-stream.pages.dev`
- Worker: `https://relay-signal.pepeignacio105.workers.dev`
- Host/viewer code: `apps/web/src/views/HostRoom.tsx`, `apps/web/src/views/ViewerRoom.tsx`
- RTC: `apps/web/src/rtc/`
- Signaling/DO: `apps/signal/src/`
- Protocolo compartido: `packages/shared/`
- Guía de referencias visuales: `skills/README.md`
