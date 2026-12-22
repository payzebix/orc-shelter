# Orc Shelter — Retro 8-bit (diseño + economía + auditoría)

Estilo elegido por el usuario 2026-12-20: nº 3 Retro 8-bit del PDF de 10 estilos.
Skills aplicadas: pixel-art-sprites (paleta limitada de 16 colores, siluetas legibles,
bordes duros sin anti-aliasing, animación de pocos frames), onchain_dapp_delivery
(constantes en una sola fuente de verdad, tablas probadas hasta el máximo, fases
validadas, verificación visual en retrato móvil).

## Diseño
- Corte lateral del refugio: salas en cuadrícula excavadas en roca negra, píxel grueso,
  paleta NES de 16 colores (constants.json), sprites 16x16 escalados con image-rendering
  pixelated, sin suavizado.
- Orcos: sprites por oficio con color propio; stats FUE/AGI/INT/CAR/SUE (1-10), nivel
  1-50, salud y felicidad. El stat de la sala multiplica producción (0.5 + 0.05*stat).
- Salas (13): cocina, destilería, generador, granja de hongos, forja, taller,
  dormitorio, entrenamiento, biblioteca, enfermería, radio, almacén, mina. Nivel 1-5.
- Ítems: equipo por stat, pociones, cajas de recursos, caja sorpresa; rareza por marco.
- Incidentes: incendio, arañas de cueva, invasión; los orcos de la sala defienden.
- Objetivos/misiones con recompensa de oro; ganancias offline máximo 3h al 50%; tras más de 3h sin abrir, todos los orcos se van a dormir (sin asignar) y no se produce nada hasta reasignarlos.

## Economía (constants.json = única fuente de verdad)
- Recursos: comida, agua, energía, oro, minerales. Consumo 0.30 comida y agua por
  orco/min; energía 0.35 por nivel de sala/min solo si la sala tiene al menos un
  orco asignado: una sala vacía consume 0 (`empty_room_energy_use: 0`). El cupo
  del dormitorio y el almacenamiento del almacén son estructurales y se
  mantienen aunque estén vacíos.
- Producción base/min por trabajador (stat 5): cocina/destilería 1.3, granja 0.9,
  generador 1.0, forja 0.9 oro, taller 0.7 oro, mina 1.0 minerales (FUE, coste
  base 250, energía 2; almacenamiento de minerales 200, +50 por nivel de almacén). Con un
  minero FUE 5: 0.75 minerales/min ≈ 1.1 oro/min al vender, mejor que la forja
  pero exige pasar por el mercado. Mejora de sala: producción x1.4/nivel,
  coste x1.9/nivel. Construir: coste crece x1.12 por sala ya construida.
- Tienda: cajas de recurso 45, poción 60, equipo +2 stat 150, caja sorpresa 300.
- Mercado: venta de excedentes comida/agua 0.6, energía 0.5, minerales 1.5 por
  unidad, fluctuación ±35% por hora; sin arbitraje contra la tienda (venta máx
  0.81 < compra 0.90; la tienda no vende minerales).
- Demoler una sala (tocarla → DEMOLER, con confirmación) devuelve el 75% de lo
  invertido en ella (construcción + mejoras, `demolish_refund: 0.75`); sus orcos
  quedan sin asignar y la celda vuelve a roca excavable. Sin salas protegidas:
  si es la única fuente de un recurso se avisa en la confirmación, pero se permite.
  Como el reembolso es <100%, construir-demoler nunca genera oro.

## Auditoría (audit.py, ejecutada 2026-12-20)
- Inicio (6 orcos): comida +0.15/min, agua +0.15/min, energía +0.45/min. Justo pero
  positivo; la granja (112 oro) es la primera compra natural.
- Medio (20 orcos, cocina nv3): excedente +8%. Final (40 orcos, 2 cocinas nv5):
  excedente +112% que se vende en el mercado (sumidero de fin de partida).
- Ritmo: granja 112 + dormitorio 142 con 600 de oro inicial; forja 300 tras vender
  excedentes. Ingreso de oro nv1 2.4/min (equipo en ~62 min), nv3 8/min.
- Tablas completas sin huecos: 14 salas x 5 niveles (13 hasta v0.156; Fundición desde v0.157); XP de orco hasta nivel 50.
- Corregido tras la primera auditoría: producción inicial era ~12x el consumo y el
  mercado permitía arbitraje (venta 1.62 > compra 1.20). Ambos cerrados.

## Cocina-agua, forja-minerales, misiones y enemigos (2026-12-20)
- Cocina nv3+ consume agua: 0,5 agua/min por trabajador en nv3, 1,0 en nv4, 1,5 en nv5. Sin agua almacenada produce a la mitad; el consumo se refleja en la tasa neta de agua del HUD y se indica «COCINA SIN AGUA» en HUD, celda y panel.
- Forja: requiere una mina construida para producir oro y consume minerales por trabajador según su nivel (nv1 0,4/min; nv2 0,6; nv3 0,8; nv4 1,0; nv5 1,2; total = por trabajador x orcos asignados), además de energía. Sin mina o sin minerales no produce ni consume minerales; se indica «REQUIERE MINA» / «SIN MINERALES». Demoler la única mina con forja avisa.
- Sala sin orcos: consume 0 y se renderiza con las luces apagadas (velo frío, sin halo ni antorchas); el almacén, estructural, se mantiene encendido.
- Misiones en tres pestañas: diarias (4, renuevan 00:00 UTC, 50-100 oro), semanales (3, lunes 00:00 UTC, 300-500 oro) y únicas (objetivos de progreso). Selección determinista por periodo; progreso = contador menos base guardada al empezar el periodo; se renuevan solas al entrar tras el cambio UTC.
- Enemigos: incendio, arañas, rata de cueva, goblin saqueador, murciélago gigante y troll, con sprite pixel propio, vida/ataque/recompensa escalando con salas, población y nivel máximo (ver `enemies` en constants.json), barra de vida con cifras y sonido de ataque único por tipo. Los orcos golpean cada ~0,9 s según el equipo (hacha=tajo, amuleto=rayo mágico, botas=patada, collar=grito de guerra, sin equipo=puñetazos) con número de daño flotante por golpe. La música cambia a un tema de invasión a 138 BPM en Re menor durante el ataque y vuelve a la tranquila al terminar.
- Anuncios inferiores (eventos y toast) desaparecen solos a los 5 s con fundido. HUD: solo botón de ajustes; pausa y silencio dentro de Configuración.

## Entrenamiento/estudio por nivel de sala (2026-12-20)
- Cada orco asignado a Entrenamiento o Biblioteca acumula tiempo; cada hora
  completada hace una tirada según el nivel de la sala y paga oro por la
  mejora (por orco y hora: nv1 10, nv2 20, nv3 35, nv4 55, nv5 80).
  Sin oro suficiente no hay mejora esa hora y se avisa en registro y panel.
- Entrenamiento (FUE/AGI/EFI): nv1 +1 FUE seguro; nv2 80% +1-2 FUE, 20% +1 AGI;
  nv3 75% +1-3 FUE, 25% +1 AGI; nv4 60% +1-3 FUE, 30% +1-2 AGI, 10% +1 EFI;
  nv5 50% +1-3 FUE, 25% +1-3 AGI, 25% +1-2 EFI.
- Biblioteca, mismo sistema con INT/CAR/SUE: nv1 +1 INT; nv2 80% +1-2 INT,
  20% +1 CAR; nv3 75% +1-3 INT, 25% +1 CAR; nv4 60% +1-3 INT, 30% +1-2 CAR,
  10% +1 SUE; nv5 50% +1-3 INT, 25% +1-3 CAR, 25% +1-2 SUE.
- EFICIENCIA (EFI) es un stat nuevo del orco (empieza en 0): +2% de producción
  por punto cuando trabaja en cualquier sala. Se muestra en la ficha del orco
  y en los candidatos de la radio.
- Tope de 20 por stat: si la tirada cae en un stat al tope no se cobra y se
  avisa; si la cantidad excede el tope se gana solo hasta 20.
- El progreso de la hora (barra + cuenta atrás) se ve en el panel de la sala y
  en la ficha del orco, y la sesión pagada corre en tiempo real también offline (1 h). Al mejorar: flotante
  +N STAT sobre el orco, sonido y línea en el registro. Tabla en `training`
  de constants.json.

## Forja por nivel, entrenamiento bloqueado, rejilla 7x3 y llegada del enemigo (2026-12-20)
- Forja: minerales/trabajador/min según nivel (0,4/0,6/0,8/1,0/1,2); total = por trabajador x orcos.
- Entrenamiento/biblioteca: al mandar un orco se cobra el oro de una vez (según nivel de sala) y queda bloqueado 1 hora en la sala (sin reasignar, sacar ni demoler la sala). Al acabar, tirada y libre; otra hora exige mandarlo y pagar de nuevo. Sin oro no se puede mandar. Stat al tope: se devuelve lo pagado. La sesión corre en tiempo real también offline.
- Rejilla 7x3 = 21 celdas (antes 8x3): salas más grandes. Migración de partidas de 24: las salas de la columna eliminada (7, 15, 23) se reubican en celdas libres o se reembolsa el 100% de lo invertido.
- Excavar sala: orden cocina, destilería, dormitorio, generador, taller, radio, granja, mina, gym, forja, biblioteca, enfermería, almacén.
- Producción: sin tablero fijo por sala; flotante cada 5 s con lo generado en esos 5 s.
- Enemigos: entran caminando y bajan/suben por las escaleras hasta la sala atacada; el combate empieza al llegar. Golpean a un defensor cada ~1,2 s (rotando) con daño flotante sobre el orco y barra de vida con cifras de cada defensor.
- Avatar superior izquierdo: perfil del jugador con nombre de usuario editable guardado, nivel del refugio, población, salas, reclutados, enemigos derrotados, tiempo jugado y más datos.

## Orden, anuncios, destierro, profundidad y offline 3h (2026-12-20)
- Excavar sala en el orden fijado arriba; pico de minería reconocible (cabeza curva con dos puntas + mango diagonal) en roca y celdas adyacentes.
- Botones inferiores optimizados (flexibles, táctiles, etiqueta legible); sin botón ENTRENA (se entra tocando el Gym) y ANUNCIOS al final: cada actualización se describe con fecha y hora de lanzamiento (Caracas), también las de hoy; cada actualización futura añade su entrada.
- Aviso GIRA TU TELEFONO corto: título + una línea.
- Desterrar orcos desde su ficha con confirmación: se va para siempre, libera cupo, su equipo vuelve al inventario; no se puede si está bloqueado entrenando ni si es el último orco.
- Profundidad en salas: capas fondo/suelo en perspectiva/primer plano (estalactitas, cadena, borde frontal), orcos a distinta profundidad y escala por puesto, mirando a izquierda o derecha según puesto, caminando entre dos puntos de la sala e interactuando con los muebles; animación y ritmo propios por acción/sala.
- Offline máximo 3h al 50%: si se vuelve tras más de 3h, la producción se corta a las 3h y todos los orcos quedan dormidos/sin asignar, sin producir nada hasta mandarlos a trabajar de nuevo (aviso al volver).

## Balance y salas con vida (2026-12-20)
- Almacén: +50 de almacenamiento por nivel (antes +200).
- Radio: lista de espera máxima de 5 candidatos; con 5 esperando no genera más hasta aceptar/rechazar/expirar alguno, y lo indica en el panel.
- Producción de todas las salas productoras -20% (`production_mult` 0.8) y precios que paga el jugador +30% (`price_mult` 1.3: construir, mejorar, tienda, entrenamiento/biblioteca; venta en mercado sin cambio). Para que el inicio siga viable, los orcos iniciales de cocina/destilería tienen AGI 9/7 e INT 9/7: neto inicial comida/agua +0,07/min y energía +0,54/min (verificado por prueba del motor).
- Nivel de refugio (curva nueva 2026-12-20, «se sube de nivel muy rápido»): puntos de progreso (sala 2, nivel de sala 1, recluta 2, enemigo derrotado 1, objetivo reclamado 3; inicio 12) con requisito creciente por nivel: llegar al nivel L cuesta 14 + 2·(L−2) puntos sobre el anterior (acumulado: L2=26, L5=80, L10=210, L15=390, L20=620, L25=900; antes 10 planos por nivel: L5=52, L10=102, L25=252). Simulación de juego activo (incidente/5 min, sala/25 min, mejora/20 min, recluta/30 min, objetivo/35 min): L5 ≈2,3 h (antes 1,4), L10 ≈6,4 h (antes 3,0), L15 ≈14,6 h (antes 4,6), L20 ≈28,5 h, L25 ≈51,8 h. El nivel nunca baja (`levelFloor` conserva el nivel ganado con la curva vieja; solo el siguiente nivel pide los puntos nuevos).
- Excavar requiere nivel de usuario creciente cada 3 salas (ajustado con la curva nueva para no bloquear: antes subía en cada sala y la 21ª pedía nivel 16): hasta 6 salas nivel 1, 7ª–9ª nivel 2, 10ª–12ª nivel 3, 13ª–15ª nivel 4, 16ª–18ª nivel 5, 19ª–21ª nivel 6. La lista de excavar muestra el requisito y bloquea si no se cumple; el coste en oro sigue siendo la puerta principal.
- Enemigos: +15% de vida y +20% de daño en todos (ver `enemies` en constants.json).
- Salas con vida según nivel (100/160/240/340/460). Cada golpe de un enemigo a una sala SIN orcos defensores dentro baja la vida de la sala (x4 el daño a un orco, barra de vida visible durante el ataque y daño flotante). A 0 la sala queda ARRUINADA: no produce ni funciona (sin cupo, almacenamiento ni consumo), se ve destruida con escombros y reconstruirla cuesta oro según su nivel (50/100/175/275/400) desde su panel, conservando tipo y nivel. Una sala dañada sin arruinar se puede reparar a vida completa por un coste proporcional. Con orcos defendiendo dentro, el enemigo golpea a los orcos, no a la sala.
- Defensa: un orco solo empieza a pegarle al enemigo (y a recibir golpes) cuando ha entrado físicamente a la sala atacada, según el tiempo que tarda caminando hasta ella; nunca desde fuera ni por el camino. Mientras llega, el enemigo golpea la sala.

## Login obligatorio Privy + referidos (2026-12-20)
- Al abrir el juego: pantalla de inicio de sesión/registro con Privy (solo correo, código de 6 dígitos, UI propia headless) ANTES de jugar; sin sesión no se juega. La partida local existente se vincula a la cuenta al entrar (no se pierde). Botón CERRAR SESIÓN en Configuración/perfil. Si Privy no carga: mensaje con detalle real + REINTENTAR.
- Referidos reales con backend compartido: función serverless `/api/referrals` en el despliegue de Vercel (`api/referrals.js`, sin dependencias) + store privado de Vercel Blob `ghorzun-referrals` (un JSON: cuentas, códigos, cajas, saldos, reclamos; escritura con concurrencia optimista ETag). Identidad = token de acceso de Privy verificado en servidor contra su JWKS público (sin App Secret). Supabase se descartó: crear tablas/RPC exige DDL que solo el usuario puede ejecutar en su dashboard; Blob se aprovisionó por API y quedó conectado al proyecto (BLOB_READ_WRITE_TOKEN).
- Código único de 6 caracteres alfanuméricos (sin 0/O/1/I) + link `https://orc-shelter.vercel.app/?ref=CODIGO` con copiar, en panel INVITAR (botón inferior y perfil).
- Quien entra con un código: caja aleatoria de 100 a 2.500 de oro (crypto, apertura mostrada) + 1 ítem raro (equipo de tienda: hacha de hierro, amuleto de chamán, botas rápidas, collar de jefe). Una vez por cuenta, sin auto-referido, código inmutable.
- Quien refiere gana el 5% del oro GENERADO por sus referidos (producción forja/taller incl. offline, ventas de mercado, recompensas de objetivos/misiones, botín; no reembolsos, caja sorpresa, bienvenida ni reclamos). Contador `goldGeneratedTotal` en la partida; el cliente reporta cada minuto y el servidor acredita el incremento con tope por tiempo (3.000 + 3.000/hora) y base inicial sin acreditar el pasado. Saldo reclamable con botón RECLAMAR ORO DE REFERIDOS, reclamo idempotente con id único. Panel con nombre/correo, fecha de registro y oro generado/ganado por referido. Textos EN/ES; /docs con sección de referidos y backend.

## Pantalla completa, barra ocultable, oro en rojo, anuncios que caducan, XP y entrenamiento por nivel (2026-12-21)
- Tablero 7×3 (3×7 en vertical) ocupa TODO el ancho y alto disponibles en cualquier pantalla, sin márgenes muertos ni encogerse (antes el ancho se limitaba por el aspecto 4:3 de celda). Etiquetas de sala escalan con el ancho real de la celda (container queries), nunca cortadas a mitad de palabra. Banda de incendio/invasión y aviso de asignación superpuestos sobre el tablero: no desplazan ni comprimen la cuadrícula.
- Botón ojo en la barra superior: oculta toda la información y deja solo oro y vida (salud %); el tablero gana ese alto; preferencia guardada en ajustes.
- Oro en rojo si la generación neta es casi nada (<0,25/min desde la corrección de auditoría 2026-12-21; antes <1/min y estaba rojo casi toda la partida temprana), en verde con 0,25/min o más; tasa del oro siempre visible (barra completa y modo oculto).
- ANUNCIOS: insignia con la cantidad sin leer (abrir el panel marca leídos); cada anuncio dura 24 horas desde su fecha/hora (v0.102; antes 3 días) y desaparece solo.
- XP de orco solo trabajando: 5 XP/min en sala de trabajo con energía; sin sala, en sala sin energía o en dormitorio, 0 XP.
- Entrenamiento con puerta de nivel: cada +1 de habilidad exige nivel del orco > valor actual (requerido = habilidad + 1); la habilidad nunca supera el nivel del orco entrenando; orco nivel 1 no entrena. Sin habilidad entrenable no se manda ni se cobra; tirada bloqueada devuelve el oro y avisa el nivel requerido. UI muestra «requiere nivel X» y bloquea el envío.
- Entrenamiento al azar reajustado (2026-12-21): cada sesión da exactamente +1 en una habilidad al azar. Entrenamiento por nivel de sala: nv1 FUE 100%; nv2 80/20 FUE/AGI; nv3 70/20/10 FUE/AGI/EFI; nv4 60/25/15; nv5 50/30/20. Biblioteca espejo INT/CAR/SUE. Solo entran en la tirada las elegibles por la puerta de nivel, renormalizadas; sin elegibles no se envía ni se cobra.
- Salas con profundidad (2026-12-21): plano lejano en sombra por sala
  (arco excavado con luz lejana + siluetas propias), plano de trabajo
  con segunda pasada de detalles específicos (cuchillos/sartenes/vapor,
  burbujas y tubo de líquido, medidor con aguja y bobinas, surcos/
  espantapájaros/riego, fuelle/lingotes, lámpara de banco, lámpara
  colgante/baúl, saco de boxeo/marcas de tiza, velas/pergaminos,
  cortina/biombo/lámpara de cruz, ondas/cables, etiquetas/gancho,
  faroles extra), primer plano estático recortado en esquinas con filo
  de luz y prop de primer plano por sala delante de los pies de los
  orcos (barril/sacos/cristales/libros/pesas/tubería), y fuente de luz
  propia cálida/fría por sala (ROOM_LIGHT). Caché de escena room7.

## Corrección de auditoría: altos y medios (2026-12-21)
- **Partida por cuenta Privy**: libro `{v:2, saves:{userId: partida}}`; la partida anterior sin dueño (`__legacy__`) se vincula a la primera cuenta que entra (la del jugador) sin perder nada; otra cuenta carga/crea la suya y no puede cobrar la caja de bienvenida sobre partida ajena. En el Space, las acciones del servidor verifican el JWT de Privy contra su JWKS y solo devuelven/aceptan la partida de esa cuenta (legacy solo para el dueño del Space); en la web el libro vive en localStorage. Caja de bienvenida solo para cuentas recién creadas con código fijado al registrarse (gracia 1 h; cuenta vieja = `ref_existing_account`), impuesto en `api/referrals.js` también contra la función SQL antigua (re-pegar `supabase-referrals.sql` es opcional). Saldos e idempotencia de referidos intactos.
- **Referidos sin email**: identidad solo del JWT verificado (sub); el email no se acepta del body, no se guarda ni se devuelve; el panel muestra nombre de usuario o identificador enmascarado (`orco·xxxxxx`). Backend: Supabase (tablas + RPC atómica, RLS sin políticas) con Blob privado de respaldo e importación única.
- **Offline por tramos limitado por insumos**: forja para sin minerales, cocina a la mitad sin agua, energía apaga salas; XP trabajando al 50% dentro del tope 3 h; hambre/sed/salud/felicidad como en línea; resumen con notas de parada. Antes: 0,02 minerales → +100,44 oro en 3 h; ahora +0,02.
- **Tónico de XP retirado** (rompía «XP solo trabajando»); inventario convertido a 180 oro/unidad.
- **Entrenamiento justo**: coste según valor de la habilidad (base 8+6h+0,55h², media ponderada renormalizada entre elegibles) y nivel de sala que abarata (×1→×0,64) y acorta (60/50/42/35/30 min). Tabla h→h+1: h1 15/13/12/11/9, h10 123/112/101/90/79, h19 321/292/263/234/205 (nv1..nv5). Se mantiene +1 exacto, probabilidades 100/80-20/70-20-10/60-25-15/50-30-20 renormalizadas y puerta de nivel. Tabla en /docs.
- **Balance temprano**: producción ×0,8→×0,9, taller base 0,7→0,85, misiones diarias ×0,6 y semanales ×0,7. Inicio neto comida/agua +0,07→+0,31/min; taller 2 orcos INT3 0,73→0,99 oro/min; misiones EV 469→299 oro/día.
- **Sumideros tardíos + excedente**: Decoración de la cueva 800×1,45 máx8, Almacén reforzado 1200×1,7 máx5, Sala de trofeos 1500×1,8 máx5, Corazón de la montaña 4000×2,2 máx3 (+10% producción todas las salas). Excedente sobre almacén convertido en oro al 25% del precio base de mercado, con aviso (máx. 1/10 min).
- **Caja sorpresa justa**: 390 de oro, EV ~166→~381 (30% equipo +3, 25% 300–600 oro, 20% equipo +2, 15% 3 pociones mayores, 10% recursos grandes); tabla visible en tienda y /docs.
- **Radio lenta**: umbral 240→900; CAR5 ~20 min/candidato (5 en ~100 min), CAR9 ~15,8 min.
- **Enemigos de verdad**: ataque base +50%, escala 1+0,10·salas+0,06·orcos+0,05·nivelMax, ataque ×(1,2+0,45·escala), botín ×(0,85+0,3·escala); con defensores 8–16 s e hiere; sin defensores daño a sala ×0,8 con tope 40% de su vida por incidente (un incidente ignorado daña y roba, no arruina) + aviso.
- **Nivel de jugador nunca baja**: máximo persistido (`levelFloor`); demoler no lo baja.
- **Fondos de sala nítidos**: escena completa en contain anclada abajo con suavizado desactivado sobre telón cover oscurecido/difuminado (antes cover con suavizado alto: recortaba 25–39% de laterales en escritorio y se veía borroso). Probado con capturas ampliadas en celda de teléfono y escritorio.
- constants.json regenerado desde el motor (33 ítems, Supabase+Blob, todo lo anterior); i18n EN/ES completo de ítems y mensajes nuevos; ANUNCIOS 2026-12-21 09:05; /docs EN/ES actualizado.

## Misiones escaladas + versión (2026-12-21, v0.101)
- **Versión del juego**: base 0.100; esta ronda 0.101. REGLA: cada actualización normal +0,001, cada actualización grande +0,01 (`client/src/game/version.ts`, `GAME_VERSION`). Visible al final de Configuración. Banner emergente «¡Actualización disponible!» si la versión desplegada (`/version.json`, generado por build-web.ts, servido sin caché por deploy-vercel.py) es mayor que la embebida: comprobación al abrir, cada 5 min y al volver a primer plano; ACTUALIZAR guarda la partida y recarga; X cierra por la sesión. Sin falsos positivos si coinciden.
- **Misiones**: 5 diarias (00:00 UTC) y 7 semanales (lunes 00:00 UTC) con cuenta atrás visible, progreso exacto y reclamo con confirmación; únicas sin cambios. Dificultad por fortaleza S = 1 + 0,35·(nivel−1) + 0,12·máx(0,orcos−6) + 0,25·máx(0,salas−4), fijada al empezar el periodo (metas/recompensas guardadas por entrada). Producción meta ∝ S^1,42; acciones crecen suave con S; recompensa ∝ S^0,55 (semanal ×2,9).
- **16 tipos** (producir comida/agua/energía/minerales/oro, ganar oro, vender, enemigos, élites NV2, jefes NV3, entrenar/estudiar, reclutar, construir, mejorar, equipar, curar): sin repetir tipo en el mismo set y solo tipos completables (sala, cupo, roca, nivel de excavación, p élite/jefe). Contadores nuevos `goldEarned` (sin recompensas de misiones), `trained`, `healed`, `elitesWon`, `bossesWon`.
- **Simulación** (producción normal, set en paralelo, horas equivalentes con offline): nivel 1 (S=1) diario 0,56 h, semanal 2,84 h, ~279 oro/día esperado; nivel 10 (S=8,31) 2,90 h / 14,52 h, ~1.015/día; nivel 26 (S=20,10) 2,99 h / 14,79 h, ~1.650/día. Tabla completa por tipo en /docs EN/ES y constants.json (generados desde `missionSimulation()`).
- **Migración**: misiones en curso conservan meta/recompensa/progreso/reclamado heredados; el set se completa a 5/7 con baseline del momento (sin retroactividad ni duplicados).

## Enfermería, tribu y orcos con vida propia (2026-12-21, v0.102)
- **Encabezados por actividad**: enfermería CURÁNDOSE (pacientes) + MÉDICOS (personal), entrenamiento ENTRENANDO, biblioteca ESTUDIANDO, dormitorio DESCANSANDO; el resto TRABAJANDO. Cada paciente/médico herido: barra de vida, %, vida/máxima, tasa real y ETA al 70% y al 100% (`healEtaSec`); en pausa (sin energía/ataque) lo dice. Igual en la ficha.
- **Anuncios cortos 24 h**: TTL 3 días → 24 horas, máximo 3-4 líneas; los 16 anuncios visibles se acortaron. Anuncio v0.102 mostrado al usuario antes de publicar y publicado exacto (2026-12-21 10:49, sin la palabra «Caracas»).
- **Banner de actualización**: diagnóstico — nació en la propia 0.101 (el cliente anterior no podía anunciarla; al recargar ya coincidía). Ahora también sobre login/carga, reintentos 2/8/30 s al abrir, cada 5 min, visibilitychange, focus, pageshow (bfcache) y online, sin caché, cierre por sesión. Un cliente 0.101 verá el aviso al desplegarse 0.102.
- **Entrenar da poco XP**: 0,5 XP/min entrenando/estudiando (sesión 15-30 XP) frente a 5 XP/min trabajando; offline a mitad. Antes la sesión daba 150-300 XP.
- **Demoler radio**: si era la única radio construida, los candidatos en espera se marchan y la señal vuelve a 0 (confirmación avisa, registro lo cuenta); si queda otra radio aunque arruinada, se quedan.
- **La tribu**: orden por nivel de orco descendente (desempate XP, % vida, nombre), barra/% de vida y equipo equipado (icono+nombre o «Sin equipo») en cada fila.
- **Velocidad por orco**: relativa a habilidad 5 fresco y sano (x1,00) = habilidad/0,75 × Eficiencia × factor vida (0,55+0,45·fracción) × factor cansancio (1−0,35·cansancio/100). Multiplica producción, radio y curación de médicos. Barra de progreso del ciclo a los pies + x velocidad/ciclo/% en sala y ficha con desglose. Ciclos base 45-120 s según sala.
- **Cansancio y breaks**: +0,22/min trabajando (+0,35 entrenando, +0,15 estudiando); recupera dormitorio −2,0, break −2,5, sin sala −0,6, paciente −1,0. Break automático al umbral 80-94 (−15 si infeliz): no produce ni gana XP, +felicidad, 8-25 min. Tocarlo en el tablero lo manda a trabajar: −8 felicidad y 30 min sin otro break. Bajo ataque se interrumpe sin penalización. Break manual desde la ficha.
- **Charlas**: cada 20-45 s, sala con 2+ presentes (break cuenta; dormitorio/ataque no): burbujas cortas EN/ES (16 frases), +3 felicidad a cada uno y +5 objetivo 10 min.
- **Precios revisados con simulación**: sin arbitraje (comprar 1,18/1,30/3,12 por unidad vs venta máx. 0,81/0,675/2,025). Cofre de guerra 590→700 (contenido ~740), Provisiones 200→225 (~241), Antena imán 260→350, Festín 220 fijo → 100+5/orco, Guantes 260→170, Escudo 260→220, Tambor 240→190, Colmillo 195→160; Caja sorpresa 390 con EV ~377 tras rebajas. Tabla antes/después en /docs y constants.json.
- Migración: `fatigue/onBreak/breakUntil/breakCooldownUntil/workProgress/lastChatAt/chatFx/nextChatAt` con valores seguros en partidas anteriores; offline coherente (sin charlas; >3 h durmiendo cansancio 0).


## Sin Privy: wallet de extensión + contrato (v0.146, 2026-12-21)
- Fuera el login por correo con wallet embebida y su límite de usuarios (orden del usuario): identidad = dirección de la wallet de extensión del navegador (EIP-1193 + descubrimiento EIP-6963, sin WalletConnect ni servidor de terceros para conectar/firmar). Conectar es obligatorio para jugar; sesión por mensaje firmado (personal_sign, 7 días, restaurada solo si la cuenta sigue autorizada); selector si hay varias wallets, dirección abreviada, copiar, desconectar, cambio de cuenta/red detectado, Base Sepolia 84532 con cambio/alta de red; en móvil sin extensión, aviso de abrir en el navegador de la app de wallet.
- Migración única desde la cuenta anterior reclamada en el mismo navegador: partida adoptada por la wallet, saldo/compras de oro y registro de referidos renombrados a la dirección (Blob y Supabase), sin perder progreso. Confirmación por backend (oro y referidos) antes de borrar el reclamo.
- Contrato `contracts/src/GhorzunGoldShop.sol` (Solidity 0.8.24, Foundry, 12/12 pruebas): paquetes 20/110/240 a 0,005 ETH/oro, 1 paquete/día y tope 240/día por wallet en cadena, reparto 95% tesorería / 5% referidor en ETH, evento GoldPurchased. Compilado y probado, NO desplegado: dirección configurable en gold-config.ts y api/gold.js; hasta desplegarlo (confirmación expresa del dueño) la compra es transferencia directa verificable con los mismos límites en servidor.
- Sin bundle de SDK de terceros: build-web.ts ya no genera privy-sdk-*.js y deploy-vercel.py ya no lo sube. /docs EN/ES reescrito (wallet, contrato, límites, cómo comprar).

## Fundición + compra de oro sin límite diario (v0.157/v0.158, 2026-12-21)
- **Fundición** (Gold Smeltery, actualización grande v0.157): sala tardía que genera oro, última en el orden de excavación (14 salas), solo una construida a la vez. Comprarla exige jugador nivel 15+; construirla cuesta hierro (fórmula genérica) + 30 de oro y cada subida hierro + oro (520+10 / 988+15 / 1877+25 / 3567+40; 120 de oro invertidos a nv5). Trabajar en ella exige orco nivel 6+ y mínimo 8 en 3 habilidades (cualesquiera 3 de las 6, base sin equipo); el panel dice qué le falta a cada orco y los no cualificados no se asignan (ensureState desasigna anomalías).
- Rentabilidad base lenta a propósito: 1 orco cualificado (INT 8, EFI 0) 24 h en nv1 produce 3 oro/día (tope diario nv1), así recuperar los 30 de oro de la compra tarda 10 días; topes diarios 3/4,5/6,5/9/12 por nivel, subir sala/orco acelera (nv5 con INT 12/EFI 5: 12/día, compra recuperada en 2,5 días). Consume 150 de hierro + 75 minerales por oro; sin insumos, sin orcos cualificados presentes o bajo ataque no produce ni consume; offline 50%/3 h respetando insumos y tope (reinicio 00:00 UTC, generado hoy/tope visible en el panel). Demoler devuelve 75% de hierro y oro. Simulación completa en /docs EN/ES y constants.json (`fundicion_0_157`), desde `fundicionSimulation()`.
- **Compra de oro sin límite diario** (v0.158, orden del usuario «quita la limitación diaria de compra de oro por ahora»): ni 1 paquete/día ni tope 240/día en tienda, servidor ni textos; la Fundición conserva su tope diario de producción. El contrato V1 desplegado (0x515F37Ba5e65E43b61201998B7EBbc279d0f0A06, v0.147) aplica esos límites en cadena y no se pueden apagar, así que ya no se usa para comprar. `GhorzunGoldShopV2` sin límites diarios (20/110/240 a 0,005 ETH/oro, reparto 95/5, referidor único, pausa/dueño/tesorería) creado, compilado y probado (Foundry 10/10, suite 22/22), dirección configurable (`contractAddressV2` vacía), SIN desplegar ni firmar. Hasta desplegar V2 la compra vuelve a transferencia directa verificable a tesorería sin límite diario (servidor: recibo/remitente/destino/monto exacto, idempotente por hash, rechazo solo por pago >1 h).

## Barra superior, Fundición con agua y oro con descuento (v0.161, 2026-12-21)
- **Barra superior reoptimizada** (captura del usuario en horizontal: 64/64, «1 SIN SALA», corazón y 85% pisándose): causa, aviso y cantidad nowrap en chips flex de base 0 sin overflow. Ahora cada chip contiene su texto (overflow hidden + ellipsis de seguridad), anchos según contenido (orcos con aviso mucho más ancho que un recurso), avisos de recurso ocultos bajo 1100px (quedan en la sala y en el detalle al dejar presionado) y el de orcos sin sala siempre visible, tasa/min desde 1280px, denominador de capacidad desde 1440px, objetivo sin aplastar recursos; modo ocultar intacto.
- **Fundición con agua**: consume también 50 de agua por oro además de 150 de hierro y 75 minerales; sin agua no produce ni consume (bloqueo sin_agua en panel, sala y chip de oro); el panel muestra los tres insumos y qué falta; tick y offline respetan el agua; producción, tope diario y recuperación base ~10 días intactos.
- **Paquetes con descuento**: 20 oro = 0,1 ETH, 110 = 0,5 ETH (+10% extra; antes 0,55) y 240 = 1,0 ETH (+20% extra; antes 1,2); la tienda muestra el bonus. El V2 desplegado tiene los precios viejos grabados y ya no se usa para comprar (una compra V2 anterior sin verificar se acredita al precio viejo); hasta desplegar el V3, compra por transferencia directa verificable a la tesorería a los precios nuevos.
- **GhorzunGoldShopV3 configurable** (orden 17:04: precios ajustables y varios paquetes, sin crear contratos nuevos a cada momento): precios ajustables por paquete, paquetes añadibles/editables/desactivables (hasta 256), reparto de referidos ajustable (inicial 5%, máx. 50%) y tesorería ajustable, todo solo-owner con eventos; compilado y probado (Foundry 17/17, suite 39/39), SIN desplegar ni firmar. Cuando esté desplegado y configurado, la tienda lee paquetes y precios del contrato (`getPackages()`) y el servidor verifica paquetes `contract:<índice>` contra la cadena: cambiar un precio no exige actualizar el juego.

## v0.183 — Auditoría 2026-12-21: críticos y altos corregidos (grande, +0,01)

- **C1 Oro gratis cerrado**: la verificación enruta por tipo de paquete (v4:<i> solo
  buyPackage al V4 con evento PackagePurchased exacto); eth=0 se rechaza siempre.
  Regresión: transferencia de 0 ETH a tesorería declarando v4:2 acredita 0.
- **C2 syncBalance**: saldo inicial = 10 + compras verificadas (nunca saldo declarado);
  oro ganado con allowance acumulativo 3/h (banco 60, inicial 30, sin suelo por
  llamada); hierro 4000/h (banco 10000); rate-limit 30/min wallet y 90/min IP.
  Repetir llamadas no fabrica oro ni hierro (regresiones en api/gold.test.js).
- **C3 Fuente única sin doble gasto (modo prototipo hasta desplegar V5)**: saldo del
  juego = GGOLD en wallet + derecho sin mintear (migración/ganado/Fundición aceptada)
  − quema pendiente. Gastar netea contra el derecho sin mintear; con quema pendiente
  y GGOLD en wallet no se puede gastar más hasta quemar (gate). Mover GGOLD fuera
  recorta el saldo al sincronizar (balanceOf por RPC). Upkeep y robo queman.
- **C4/A1/A2 Contrato V5 creado, compilado y probado SIN desplegar** (contracts/src/
  GhorzunGoldV5.sol + GhorzunGoldEconomyV5.sol, 59 tests forge en verde): cap de
  supply 10M, minter con timelock 7 días, migración acotada al derecho registrado
  (10000/jugador, 1M total), venta/redención con ETH real (comisión 1%, tope
  240/día), quema sin doble reducción de la reserva de precio, ancla 500 ETH /
  100.000 oro, descuento de paquete grande restaurado (110 −909 bps, 240 −1667 bps;
  cotizaciones al ancla ≈0,10002 / 0,50055 / 1,00237 ETH), referido 5% desde
  tesorería (60/25/10/5), retirada de liquidez con timelock 7 días, máx. 10% del
  balance real y cobertura ≥50% tras retirar, config con timelock 2 días, pausa que
  deja vender/quemar/reclamar abiertos. Desplegar exige confirmación expresa.
- **A1 Panel**: la reserva V4 se renombra reserva de precio (índice virtual); el
  panel muestra ETH real del contrato, cobertura real y el reclamo del jugador.
- **A3 Bypass cerrado**: rutas V3/directa/V2 no acreditan pagos posteriores a
  2026-12-21T22:00:00Z; intent solo acepta paquetes v4.
- **A4/A6 Anti-alt**: referidos con allowance 4000/h sin suelo, tope global por
  referidor (10000 generado/día) y global de bienvenidas (50/día); Fundición
  validada en servidor (sala/nivel/orcos/tope por nivel); bienvenida y reclamos con
  entrega única en servidor (borrar ids locales no reaplica).
- **A5 Blob**: sin reescritura incondicional; blob_conflict tras reintentos.
- **C5 Nivel jugador**: incremento 12+(L−2); L15 = 271 puntos (antes 390), máximo
  finito sin incidentes 317, así el refugio completo alcanza la Fundición.
  Simulación: L15 ≈ 8,6 h activas (22 h sin incidentes). El nivel 26 no baja.
- **A7 Misiones**: a S≈20 enemigos 8/día, élite 5, jefe 1, entrenar 4, reclutar
  2/día y 6/semana; vendido capado por capacidad de almacén; producción S^1,28.
- **A8 Offline**: producción capada 3 h al 50%; al volver tras >3 h los orcos se
  reasignan solos a sus puestos anteriores.
- **A9 XP de orco**: 40·nivel^1,2; trabajando (300 XP/h) L6 ≈ 2,6 h, L20 ≈ 41,7 h,
  L50 ≈ 324 h (antes L50 ≈ 1.959 h). Habilidad 20 alcanzable.
- Pruebas: forge 59/59, api/gold.test.js y api/referrals.test.js con regresiones de
  cada exploit, tests/engine-0.183.test.ts con simulaciones. /docs EN/ES y
  constants.json (actualizacion_0_183) actualizados.

## v0.288 — Auditoría completa corregida (2026-12-22)

Economía cerrada, estados recuperables y saldo único: lease único
de crédito/débito concurrente, quema ligada a intención/categoría/
refId, oro inicial no convertible por comercio, caja/cofre con EV
justo, tesorería/patrulla/prisión/expediciones/armería/laboratorio
con límites y trabajadores, jefes de piso sin perder la sala
pagada, kills de clan no forjables, comercio con reconciliación de
estados, sueño que vuelve al puesto, madre no atrapada, estados
ocupados respetados, revocación única en el registro de oro,
guardado con expected-version, split-brain fail-closed, un solo
saldo del Banco, scroll sin re-renders, docs/constants coherentes
e i18n completo. Banco V2 corregido y probado sin desplegar.
Legacy V5/V6/V7 pausados (sellPaused en V6 y ambos V7); retiros
legacy con timelock de 7 días. Re-pegar supabase-referrals.sql.
