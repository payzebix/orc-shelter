// Versión del juego (orden del usuario 2026-12-21).
//
// REGLA PARA FUTURAS ACTUALIZACIONES: cada actualización normal
// sube la versión +0,001 y cada actualización grande +0,01.
// Formato decimal con tres decimales (0.101, 0.102, …, 0.111…).
// Base definida al crear el sistema: la versión anterior a esta
// ronda era 0.100; la ronda de misiones 5/7 + banner fue normal:
// 0.101. Esta ronda (enfermería que cura con barra y tiempo,
// anuncios cortos de 24 h, entrenamiento con poco XP, demoler
// radio se lleva a los candidatos, tribu con vida y equipo,
// velocidad/cansancio/breaks/charlas y precios revisados)
// también es normal: 0.102.
// La ronda de dos monedas (hierro y oro, 2026-12-21: barras de
// vida hasta el 100%, diálogos coherentes con respuesta, economía
// completa rebalanceada) es GRANDE: +0,01 => 0.112.
// La ronda de compra de oro por USDC en testnet (2026-12-21:
// paquetes 20/110/240/650, pago con la wallet Privy en Base
// Sepolia, verificación en servidor idempotente por hash,
// historial, ajuste de precios de pociones/revivir/equipo)
// también es GRANDE: +0,01 => 0.122.
// La ronda de tienda de oro aparte en ETH Sepolia (2026-12-21:
// sin etiqueta «BAJO ATAQUE», copiar wallet en el perfil y
// candidato sin radio corregido) es normal: +0,001 => 0.123.
// La ronda de oro a 0,005 ETH con límite de 1 compra por
// paquete y día UTC (2026-12-21) y banda de ataque compacta
// semitransparente también es normal: +0,001 => 0.124.
// La ronda de correcciones de la auditoría v0.124 (2026-12-21:
// saldo de oro en servidor con libro mayor, tope total de 240
// de oro comprado/día y rechazo de pagos viejos, anti-alt en
// referidos, cajas con EV bajo el precio, upkeep nv5 a la
// mitad, botín temprano rebalanceado, constants/docs desde el
// motor, carga diferida y goblin NV2 máx. 3 de oro) es GRANDE:
// +0,01 => 0.134.
// La ronda de firma de compra de oro corregida (2026-12-21: el
// proveedor de Privy ahora se monta también para firmar cuando
// la wallet ya existe; error en lenguaje simple si la firma no
// está disponible) es normal: +0,001 => 0.135.
// La ronda de firma de Privy sin quedarse cargando (2026-12-21:
// las pantallas de firma del SDK van dentro del bundle propio
// r3 en vez de cargarse del CDN al firmar, showWalletUIs
// explícito y timeout visible de 60 s con reintento) también
// es normal: +0,001 => 0.136.
// La ronda de quitar Privy (2026-12-21: wallet de extensión
// del navegador sin WalletConnect ni servidor de terceros,
// identidad/partida/oro/referidos por dirección con migración
// probada y contrato GhorzunGoldShop creado y probado) es
// GRANDE: +0,01 => 0.146.
// La ronda de conectar el contrato ya desplegado en Base
// Sepolia (2026-12-21: buyGold(paquete, referidor) con la
// wallet de extensión y acreditación verificando el evento
// GoldPurchased, mismos límites) es normal: +0,001 => 0.147.
// La ronda de la Fundición (2026-12-21: sala tardía única que
// refina hierro + minerales en oro con tope diario, jugador
// nivel 15+, orcos nivel 6+ con 8 en 3 habilidades, cada subida
// cuesta hierro y oro, recuperación base ~10 días) es GRANDE:
// +0,01 => 0.157. Quitar la limitación diaria de compra de oro
// (contrato V2 sin límites creado y probado, sin desplegar;
// hasta desplegarlo, transferencia directa verificable) es
// normal: +0,001 => 0.158.
// La ronda de conectar GhorzunGoldShopV2 ya desplegado en Base
// Sepolia (2026-12-21, confirmación expresa «Sí, despliega el
// contrato V2»: buyGold sin límite diario y acreditación
// verificando el evento GoldPurchased del V2) es normal:
// +0,001 => 0.159.
// La ronda de Fundición más accesible (2026-12-21, orden del
// usuario: mínimo 3 habilidades con nivel 5 en vez de 8, se
// mantiene orco nivel 6+ y jugador nivel 15+; el panel de la
// Fundición lista los orcos que cumplen con nivel, habilidades
// y sala actual, con botón de reasignar aunque trabajen en otra
// sala) también es normal: +0,001 => 0.160.
// La ronda de barra superior reoptimizada + Fundición con
// agua + paquetes de oro con descuento (2026-12-21, orden del
// usuario con captura: la barra se solapaba en su teléfono en
// horizontal —64/64, «1 SIN SALA», corazón y 85% pisándose—;
// la Fundición consume también 50 de agua por oro además de
// hierro y minerales; 110 de oro baja de 0,55 a 0,5 ETH
// (+10% extra) y 240 de 1,2 a 1,0 ETH (+20% extra), con
// contrato GhorzunGoldShopV3 creado y probado sin desplegar y
// compra por transferencia directa verificable hasta entonces;
// el V3 es además CONFIGURABLE por el dueño sin redesplegar
// —precios ajustables, paquetes añadibles/editables/
// desactivables, reparto y tesorería ajustables, solo-owner
// con eventos— y la tienda leerá paquetes y precios del
// contrato cuando esté desplegado)
// también es normal: +0,001 => 0.161.
// La ronda del prototipo de economía del oro (2026-12-21,
// diseño del usuario: precio flotante según compra de paquetes,
// pool de liquidez oro/ETH, reparto 60% liquidez / 30%
// tesorería / 10% fundador 0xF7cEA54A46E59bDDBDEC4E915a0F2ED0082a2924,
// mint en cada compra de paquete, burn en ítems y mejoras, mint
// de la Fundición con su tope diario; token ERC-20 GhorzunGold +
// GhorzunGoldEconomyV4 creados, compilados y probados 12/12 SIN
// DESPLEGAR —desplegar requiere confirmación expresa y hasta
// entonces la compra sigue por el V3—; panel de economía con
// simulador en la tienda de oro, contadores de quemado/minteado
// por jugador sin perder progreso, /docs EN/ES y constants.json
// con el diseño completo) es GRANDE: +0,01 => 0.172.
// La ronda de activar el prototipo V4 ya desplegado en Base
// Sepolia (2026-12-21, confirmación expresa «Sí, despliega el
// prototipo V4»: GGOLD 0x381B1f12566ce3C429Ca3369f16991A0b0a9EA7E
// bloque 74836185, GhorzunGoldEconomyV4
// 0xae37105d3462C615C2139A35638f0A3593357568 bloque 74836212,
// setMinter bloque 74836217; compra por buyPackage con
// cotización exacta y mint al comprador, reparto 60/30/10,
// quema de ítems/mejoras firmable desde el panel, mint de
// Fundición en cola con tope diario, migración 1:1 registrada
// una sola vez y panel con datos reales de cadena) es normal:
// +0,001 => 0.173.
// La ronda de conectar GhorzunGoldShopV3 ya desplegado en Base
// Sepolia (2026-12-21, confirmación expresa «Sí, despliega el
// contrato V3»: 0xD80756982942C3Ceb1AeF2695Fb561d8e8f1254d,
// bloque 74829256; la tienda lee paquetes y precios del
// contrato configurable, compra con buyGold sin límite diario
// y el servidor acredita verificando el evento GoldPurchased
// del V3) también es normal: +0,001 => 0.162.
//
// Por qué el banner no apareció en 0.101 (diagnóstico
// 2026-12-21): el comprobador nació en la propia 0.101, así que
// el cliente anterior no podía anunciarla; al recargar, el
// teléfono ya tenía 0.101 embebida y version.json decía 0.101,
// sin nada que anunciar. Desde esta ronda un cliente 0.101 sí
// verá el banner cuando se despliegue 0.102, y el banner además
// se muestra sobre la pantalla de login/carga (antes solo dentro
// del juego) y se comprueba también al volver de bfcache
// (pageshow), al recuperar red (online) y con reintentos cortos
// al abrir.
//
// La versión embebida en el cliente se compara contra
// /version.json del mismo dominio (generado por build-web.ts
// desde esta constante y servido sin caché): si la desplegada es
// mayor, el juego muestra el banner «Actualización disponible»
// con botón ACTUALIZAR (guarda la partida y recarga). La versión
// actual también se ve al final de Configuración.
// La ronda de corregir críticos y altos de la auditoría
// 2026-12-21 (oro gratis cerrado, syncBalance sin saldo
// declarado ni suelo por llamada, fuente única sin doble gasto
// en modo prototipo, contrato V5 creado/probado SIN desplegar,
// techo de nivel arreglado con Fundición alcanzable, liquidez/
// pool/descuento en V5, bypass legacy cerrado, anti-alt con
// topes globales y entrega única, Blob sin reescritura
// incondicional, misiones al ritmo real, reasignación offline
// automática y XP de orco alcanzable) es GRANDE: +0,01 => 0.183.
// La ronda de activar el contrato V5 ya desplegado en Base
// Sepolia (2026-12-21, confirmación expresa «Sí, despliega el
// contrato V5»: GGOLD V5 0x9E5174FDc5b06df3a0e0d3d451F5a643dBE1BC4D
// bloque 74844514, GhorzunGoldEconomyV5
// 0x3Cf20d904715E64d1d76286a984BB8E756736d10 bloque 74844519,
// setMinter bloque 74844544, reservas de precio 500 ETH
// virtuales / 100.000 oro; compra de paquetes por el V5 con
// descuento de paquete grande y cotización exacta,
// venta/redención disponible, quema forzada al gastar, mint
// de Fundición/migración acotado al derecho registrado, panel
// con cobertura real y V4 legacy solo para honrar compras
// anteriores sin doble derecho) es normal: +0,001 => 0.184.
// La ronda de quitar el simulador y dejar la compra de oro
// con los contratos nuevos (2026-12-21, orden del usuario con
// capturas: la tienda decía «No se pudieron leer los paquetes
// del contrato» y los paquetes salían desactivados porque el
// único RPC devolvía 403 por límite; lectura de paquetes/
// cotización del V5 con fallback y reintento entre RPC
// públicos, botón REINTENTAR, simulador fuera de la tienda y
// texto REPARTO 60/30/10 sin duplicar) es normal:
// +0,001 => 0.185.
// La ronda de quemar de una vez al comprar (2026-12-21, orden
// del usuario: «comprar el ítems debería de quemar de una vez
// el oro»): comprar un ítem en la tienda, construir/mejorar
// una sala con oro y los servicios premium firman la quema
// (approve si falta allowance + burnForItem/burnForUpgrade)
// en la misma compra y solo entregan si la quema se confirma
// en cadena; si el usuario rechaza o la tx falla no se cobra
// ni se entrega nada. Sin cola de quema pendiente nueva: el
// resto cubierto por derecho sin mintear netea contra ese
// derecho al sincronizar, la pendiente anterior se quema una
// vez con el botón del panel (el servidor registra la quema
// inmediata sin descontar esa cola) y el saldo jugable queda
// coherente con el GGOLD en wallet; la confirmación de cada
// transacción —ítems/mejoras con quema, paquetes, venta y
// quema pendiente antigua— sale en ventana emergente centrada
// con qué se firma, coste exacto y saldo resultante, sin
// subir ni hacer scroll, y la tienda permite comprar hasta
// 5 ítems por transacción con una sola quema por el total)
// es normal: +0,001 => 0.186.
// La ronda del Banco (2026-12-21, orden del usuario con
// capturas: «quita la economía y toda esa información
// innecesaria; ahora no se llamará tienda de oro si no banco,
// aquí abre 3 sesiones, depositar, retirar, historial, el
// historial muestra 10 transacciones por página tanto de
// compra, gastos, retiro; los orcos en el break siguen
// haciendo la animación de trabajo»): fuera el panel de
// economía y toda la información innecesaria, la tienda de
// oro pasa a ser el BANCO con 3 pestañas (DEPOSITAR paquetes
// con cotización exacta y descuento, RETIRAR oro a ETH e
// HISTORIAL de 10 en 10 con compras, gastos y retiros reales
// de la cadena) y los orcos en break se ven sentados y
// quietos, sin animación ni barra de trabajo) es GRANDE:
// +0,01 => 0.196.
// La ronda de la segunda auditoría (2026-12-22, orden del
// usuario «Corrige críticos y altos» + «agrega que retirar se
// cobre el 30% y se vaya a tesorería»): contrato V6 creado,
// compilado y probado SIN desplegar (retiro con 30% a
// tesorería y 70% al jugador, bruto acotado por respaldo
// real, topes globales, timelocks de paquetes/config, roles
// separados, cobertura sin depender de quemas); depositar y
// retirar pausados en cliente/servidor hasta desplegarlo con
// el desglose 30/70 visible en el Banco; botín reequilibrado
// contra producción, energía con degradación por prioridad y
// salvamento de emergencia, nivel 15 demostrado con motor
// real en 4 semillas (media 17,6 h activas), granjas de
// puntos cerradas por picos/únicos, sesiones v2 con dominio,
// nonce, 24 h y revocación, rate-limit antes de verificar
// firma y persistente, RPC con fallback/timeout y 3
// confirmaciones, todos los logs, intención de quema del
// servidor con recuperación, venta sin doble descuento,
// fundición validada por tiempo/estado con tope global,
// anti-alt (oro inicial no redimible, sin oro de bienvenida,
// allowance acorde al ingreso) y referidos con un solo
// backend y reentrega idempotente) es GRANDE: +0,01 => 0.206.
// La ronda del token nuevo con migración inmediata
// (2026-12-22, orden del usuario «Activa de una vez» +
// «Token nuevo con migración inmediata»): GGOLD nuevo
// 0x41D6a14D05D0673734c64859335bD8095Bc0f5e3 bloque 74976398,
// economía V6 activa 0x70899A514ecCcc6F6a735c079a53F69C524E4988
// bloque 74976424 sembrada con 2 ETH, setMinter bloque
// 74976448 verificado, migración de 319,1 registrada para
// 0x898116872cC7A0C093Bfaec82d9ddD3F0dE65A0a bloque 74976457;
// Banco abierto ya (depositar/retirar, retirar 30% a
// tesorería con desglose), quemar/historial/migración sobre
// el token nuevo, V6 anterior abandonada y token viejo con
// 3,636 ETH como legacy pausado) es normal: +0,001 => 0.208.
// La ronda de registrar el contrato V6 ya desplegado
// (2026-12-22, confirmación expresa «Sí, despliega el
// contrato V6»: GhorzunGoldEconomyV6
// 0x16BF5b058D7AeaE9D0DC2Dc8ED5e2B626D65ddBA bloque 74974774,
// proposeMinter bloque 74974777 con timelock hasta el
// 2026-12-29T05:20:24Z, compras V5 pausadas en cadena bloque
// 74974781; depositar/retirar siguen pausados hasta activar
// el minter el 29-12) es normal: +0,001 => 0.207.
// La ronda de claim de Fundición + nivel 5 con oro (2026-12-22,
// órdenes del usuario «en fundición el mínimo de claim es de 1
// oro y se hace mint y cada actualización quema oro» +
// «todas las salas para subir a nivel 5 requiere oro también»
// + «subir a nivel 5 cuesta oro Y hierro»): la producción de
// la Fundición se acumula en la sala sin entrar en el saldo;
// desde 1 oro se reclama en su panel y el servidor lo valida
// con sus topes existentes y lo mintea a la wallet (sin
// reclamo o por debajo de 1 no se acepta nada, se acumula).
// Mejorar la Fundición quema su oro al instante con ventana
// emergente (como desde v0.186), y subir CUALQUIER sala a
// nivel 5 cuesta hierro Y oro (coste base/10, Fundición 40
// como su tabla), quemado al instante en la misma transacción
// con su confirmación; las salas ya a nivel 5 no se tocan.
// Panel, motor, servidor y /docs EN/ES actualizados; anuncio
// 24 h exacto de esta ronda. Es normal: +0,001 => 0.209.
// La ronda del mint real al reclamar en la Fundición
// (2026-12-22, bug del usuario «fundición no hace la
// transacción del mint cuando se presiona reclamar» + pregunta
// «esta bien el tope diario de la fundición?»): el claim ya no
// encola un mint que nadie firma; el servidor firma
// mintSmeltery a la economía V6 activa con la clave del
// operator de GHORZUN_OPERATOR_PRIVATE_KEY (variable de
// entorno, nunca en código), espera confirmación, devuelve el
// hash y el panel muestra el mint confirmado con enlace al
// explorador. Si la tx falla no se acredita ni se descuenta el
// acumulado; idempotente por claimId; sin la variable, error
// claro sin acreditar. Tope diario revisado contra producción
// real y payback: se mantiene 3/4,5/6,5/9/12 y global 240/día
// (números en /docs EN/ES). Anuncio 24 h exacto de esta ronda.
// Es normal: +0,001 => 0.210.
// La ronda de la auditoría Cloudflare (2026-12-22, orden
// «Corrige altos y medios»: 16 altos y 39 medios corregidos,
// bajos no): doble gasto de migración legacy cerrado en
// servidor/cliente (sin entitlement desde saldo sin quemar,
// baja del legacy debita, claimed reconciliado, neteo nunca
// contra derecho en cadena, quema legacy antes de reclamar),
// Fundición con coste Sybil (sin quema verificada de
// construirla: 1/día y subtope global 12/día), sesiones con
// challenge del servidor + dominio allow-list + token en
// sessionStorage, burn intent con precio/cobertura del
// servidor y claim antes de entregar, mint del operator con
// nonce asignado y hash persistido antes de emitir, gate sin
// reescribir el Blob, migración legacy atómica y topes
// welcome concurrentes. Contrato V7 creado y probado SIN
// desplegar. Es GRANDE: +0,01 => 0.220.
// La ronda del V7 activo con token nuevo (2026-12-22,
// órdenes del usuario «Sí, despliega el contrato V7» +
// «ya hazlo con la v7» + «Token nuevo y V7 activo ya»): la
// primera economía V7 desplegada
// (0x143B20b02b410bEc9a37AdbbC1eFBCFD8D9a5f45, bloque
// 75098043, proposeMinter bloque 75098047 con timelock hasta
// el 2026-12-29T12:11:18Z) queda abandonada y se activa de
// una vez con token GGOLD nuevo
// 0x034E33c0b7C9f453fF6ca4Bf3d0D30099b47e7dF (tx
// 0x04a7b0388cab6fd6e1be9f867e697700d79281ea2018d1a03023f4e9a47b4c1f,
// bloque 75098390) + GhorzunGoldEconomyV7 ACTIVA
// 0x62DF74d3BcF0944C3F3e4fd99b618aBa2dB66F4E (tx
// 0x8cfc8287932ea2083fb522ae617da64120e6caca09aa88739e92fb1a8b957981,
// bloque 75098395), legacy = token anterior
// 0x41D6a14D05D0673734c64859335bD8095Bc0f5e3, setMinter tx
// 0x763529359ff073f9446a3733e35cbda7e68e587cd315e5a86581ee60113dd4ea
// bloque 75098399 verificado. Spot 0,00509, comisión de
// retiro 3000 bps, reservas heredadas 502,718 ETH virtuales
// / 98.691 oro. Migración registrada para
// 0x898116872cC7A0C093Bfaec82d9ddD3F0dE65A0a por sus 66,1
// GGOLD actuales (tx
// 0xe87724e19fb0d10ee364768e3dfcdd7e66103b4b7ffac4cbeec6f20187de6124,
// bloque 75098424): reclamar exige entregar el legacy
// (approve + claimMigration, el contrato lo bloquea). La
// economía V6 queda legacy/abandonada; Banco abierto ya con
// V7: depositar, retirar 30% a tesorería, quemar, mint de
// Fundición e historial sobre token/economía nuevos en
// cliente, servidor, api/gold.js, /docs EN/ES y
// constants.json. Es normal: +0,001 => 0.221.
// La ronda del Banco más claro (2026-12-22, capturas del
// usuario: retiró todo su GGOLD (18,09) y al intentar
// retirar 100/20 con 0 GGOLD en wallet la cotización salía
// 0 sin explicación; «también dice que tengo 16 oro pero de
// que?»): el Banco muestra el desglose oro en el juego
// (ganado/Fundición sin mintear, se gasta en tienda y
// mejoras, no se retira hasta mintearlo) separado del
// GGOLD en wallet (retirable a ETH), releído de cadena al
// cambiar de pestaña y al cambiar el oro en juego. En
// Retirar la cantidad se limita al GGOLD en wallet: si
// pide más se ajusta al máximo disponible (botón, input al
// salir y botón MÁX) y avisa «solo tienes X GGOLD en
// wallet; el oro en juego no se retira hasta mintearlo»;
// con 0 en wallet se explica que no hay nada que retirar y
// cuántos de oro en juego quedan sin mintear. Cotización
// nunca 0 sin explicación: bruto 0 (pool sin respaldo) o
// ilegible pausan el retiro con el motivo visible y no se
// abre la confirmación. Anuncio 24 h exacto «v0.222 — Banco
// más claro» / «Oro en juego y GGOLD en wallet separados.»
// Es normal: +0,001 => 0.222.
// La ronda del contrato Banco (2026-12-22, órdenes del
// usuario «y si mejor se hace un contrato de bank donde el
// contrato es el que mueve el oro de los usuarios dentro del
// juego» + «Sí, haz el contrato Banco así»): GhorzunBank
// creado, compilado y probado con Forge SIN DESPLEGAR NI
// FIRMAR — un solo saldo de oro en cadena custodiado por el
// contrato, sin doble libro oro-en-juego/GGOLD-en-wallet.
// Comprar paquetes 20/110/240 con la misma curva y descuentos
// (reparto 60/30/10) acredita al saldo; Vender paga ETH menos
// 30% a tesorería (topes 240/día jugador y global, bruto
// capado a la parte proporcional); Gastar tienda (hasta 5
// ítems/firma), mejoras/nivel 5 y premium debita y quema con
// una firma y popup; Ganar Fundición (desde 1, 12/240) y
// misiones/enemigos (15/500) acredita al mismo saldo vendible
// validado por servidor/operator con id idempotente; consumo
// upkeep/robo debita el operator con topes; Historial
// 10/página desde eventos (compra/venta/gasto/consumo/
// ganancia); migración sin doble gasto (oro en juego
// registrado una vez + GGOLD en wallet entregado y bloqueado);
// roles separados, timelocks y anti-arbitraje/anti-Sybil de la
// auditoría se mantienen. Cliente/servidor/docs EN/ES
// integrados dormidos (bankActive=false) y pestañas del Banco
// ya como COMPRAR/VENDER/HISTORIAL sobre la V7 hasta
// activarse. Desplegarlo es actualización GRANDE +0,01 =>
// 0.232 con confirmación expresa del dueño; esta ronda sin
// desplegar es normal: +0,001 => 0.223, anuncio 24 h exacto
// «v0.223 — Contrato Banco listo» / «Un solo saldo de oro en
// cadena, pendiente de despliegue.»
// La ronda del Banco activo (2026-12-22, orden del usuario
// «Sí, despliega el contrato Banco», desplegado y verificado
// en cadena por el agente principal): GhorzunBank
// 0x05bc28b14225596a0B80205f1A9EcFd1926bB20A (tx
// 0xeac0653fd7f5e703ed253ff4b2f707c30582faf2062409e9ff2bcf64d2038cce,
// bloque 75137431, gas 5138006), spot 0,00509, reservas
// heredadas de la V7, token wallet legacy
// 0x034E33c0b7C9f453fF6ca4Bf3d0D30099b47e7dF, roles como la
// V7, snapshot cap 10.000 y ventana 90 días. Siembra
// inicial 0,01 ETH desde tesorería (tx
// 0x5f8f6a54bc90738c5c1cd10ba7fd1be73d4c47613f4e9bcdfdaeb567610892b4;
// la liquidez crece con cada compra: 60%). Migración
// registrada para 0x898116872cC7A0C093Bfaec82d9ddD3F0dE65A0a:
// 16 de oro en juego (wallet GGOLD 0), tx
// 0xb7faf2adb35c4c5922b8a775ca2aa5bd3943144d83443acca4053c493d30b577,
// bloque 75137482. bankActive=true en cliente/servidor:
// Banco Comprar/Vender/Historial sobre el contrato, un solo
// saldo, gastar/ganar/consumir contra el saldo del Banco,
// /docs EN/ES y constants.json actualizados, V7 legacy. Es
// GRANDE: +0,01 desde 0.223 => 0.232, anuncio 24 h exacto
// «v0.232 — Banco activo: un solo saldo» / «Comprar, vender
// e historial en cadena. Reclama tu migración.»
// La ronda de partidas sincronizadas (2026-12-22, bug del
// usuario: al conectar su wallet la partida aparecía desde 0):
// la v0.242 guardaba 63 celdas pero la carga solo aceptaba
// 21/24, así que nacía una partida nueva y el autoguardado
// pisaba la buena. Carga por wallet exacta sin importar
// mayúsculas (21/24/63), recuperación desde otra clave/
// respaldo/BD si la cargada es vacía y hay una con progreso
// (con aviso), y autoguardado que nunca pisa progreso con
// una partida vacía, en cliente, acciones del Space y web.
// La partida se guarda además en Supabase (tabla
// ghorzun_saves por wallet, /api/save) como fuente principal
// con Blob solo de respaldo, y gold/referrals/social pasan a
// Supabase (ghorzun_docs) con lecturas cacheadas y escritura
// solo si cambió, para recortar el uso de Vercel Blob.
// Es normal: +0,001 => 0.243, anuncio 24 h exacto
// «v0.243 — Partidas sincronizadas» / «Tu partida se carga
// por wallet, sin empezar de cero.»
// La ronda de restauración de partida (2026-12-22, orden del
// usuario «no volvió»): su wallet seguía en nivel 1 porque la
// fila de ghorzun_saves ya era la partida vacía que pisó la
// buena antes de la protección v0.243. Partida de
// restauración equivalente a lo que tenía (nivel 26 con
// levelFloor 26, 64 orcos con niveles/skills altos, salas
// principales en niveles altos con Fundición nivel 5,
// recursos abundantes y oro 16, su saldo real en el Banco)
// que solo se aplica a esa wallet y solo si su partida está
// borrada (vacía o casi), una sola vez: en /api/save al
// cargar/guardar, en las acciones del Space y con el script
// restore-0x8981.ts contra Supabase. Ningún otro jugador se
// toca y no crea derecho de mint ni referidos retroactivos.
// Además, un autoguardado mucho peor ya no pisa una partida
// mucho mejor, aunque ya no cuente como vacía.
// Es normal: +0,001 => 0.244, anuncio 24 h exacto
// «v0.244 — Restauración de partida» / «Progreso recuperado
// para cuentas afectadas.»
// La ronda de carga por wallet corregida (2026-12-22, capturas
// del usuario: seguía nivel 1 tras la restauración): había DOS
// filas para la misma wallet —la restaurada nivel 26 con clave
// checksum y una fresca nivel 1 en minúsculas que el cliente
// recreaba y cargaba— y la constante de restauración en
// checksum nunca igualaba la wallet normalizada. Wallet en
// minúsculas en TODO (cliente, /api/save, gold, referrals,
// social y clave local); /api/save busca case-insensitive,
// elige la fila con progreso entre duplicadas, rechaza guardar
// fresh sobre progreso en cualquier caso y al guardar renombra
// la clave a minúsculas borrando la duplicada; al cargar, la
// partida con progreso de la BD gana siempre a la local fresca
// y el autoguardado no sube nada hasta resolver la carga de la
// BD. Es normal: +0,001 => 0.245, anuncio 24 h exacto
// «v0.245 — Carga por wallet corregida» / «Tu progreso de la
// BD manda sobre el guardado local.»
// La ronda de auditoría corregida + profundidad (2026-12-22,
// órdenes del usuario «las salas están mal optimizadas y
// agrega mucha más profundidad» y «Corrige críticos, altos y
// medios» sobre la auditoría run-2): comercio con escrow
// servidor y pago quemado ligado a listing/comprador/precio,
// revokes SQL de migración legacy, rutas V5/V6/V7 cerradas,
// GhorzunBankV2 corregido probado SIN desplegar, doble gasto/
// resurrección de oro cerrados, fundición verificada, bypass
// roomType, tesorería con cap diario, sesiones/revocación
// unificadas, split-brain Blob fail-closed, clanes no
// farmeables, welcome diferido y DoS acotado. Salas con
// render virtualizado por filas y 10 pisos (210 celdas) con
// minerales +75%/piso, enemigos +45%/piso y jefes más duros.
// Es GRANDE: +0,01 => 0.255, anuncio 24 h exacto
// «v0.255 — Auditoría corregida y más profundidad» /
// «Comercio seguro, salas optimizadas y pisos más profundos.»
// La ronda de paneles compactos (2026-12-22, capturas del
// usuario en la 0.255): EXCAVAR con tarjetas compactas (una
// línea + info al tocar) y selector solo de orcos disponibles
// tras elegir sala; Banco sin bloques explicativos e
// historial legible; tienda/misiones/mercado/social/ajustes
// recortados. Aceleración corregida: la intención era
// burnUpgrade pero la quema premium verifica como burnItem,
// así que se pagaba y nunca se entregaba; ahora gasto
// premium coherente, recuperación sin cobrar dos veces y
// duplicadas bloqueadas en servidor. Torre de guardia pasa
// a Estación de vigilancia en cueva (mirilla de roca y
// catalejo, sin ventana), la Prisión solo captura
// saqueadores que entran a robar (goblin y el nuevo orco
// saqueador) y cada sala tiene herramienta, ropa y gorro
// propios (el pico solo al excavar).
// Es normal: +0,001 => 0.256, anuncio 24 h exacto
// «v0.256 — Paneles compactos» / «Excavar y Banco sin texto
// innecesario; aceleración corregida.»
// La ronda del gasto directo del Banco (2026-12-22, captura
// del usuario en la 0.256 comprando un ítem: «EL GASTO NO SE
// CONFIRMO (BURN_INTENT_UNCOVERED)» con 15 de oro y coste 9):
// el servidor lee el saldo real del Banco en cadena al emitir
// la intención y cubre ítems, acelerar, revivir y re-roll
// firmando spendGold (ítem/mejora/premium) por el precio
// entero si el Banco alcanza, sin exigir cobertura del ledger
// off-chain; solo el resto no cubierto por el Banco usa
// derecho neteable. Lo ya pagado se completa sin cobrar otra
// vez y los errores salen en lenguaje claro, sin códigos.
// Perfil con barra de nivel: XP del tramo y la que falta
// para el siguiente nivel.
// Es normal: +0,001 => 0.257, anuncio 24 h exacto
// «v0.257 — Aceleración corregida» / «Acelerar excavación
// funciona con tu saldo del Banco.»
// La ronda de quitar el Ascensor (2026-12-22, orden del
// usuario «quita la sala ascensor es realmente inútil»): la
// sala desaparece de EXCAVAR SALA, docs y constantes (sin
// factor de viaje rápido) y una partida que ya la tenga
// construida la demuele automáticamente al cargar con
// reembolso del 75% del hierro invertido, sin romper la
// partida (orcos liberados, excavación/pendiente canceladas
// con el mismo reembolso).
// Es normal: +0,001 => 0.258, anuncio 24 h exacto
// «v0.258 — Ascensor eliminado» / «La sala Ascensor ya no
// existe; reembolso si la tenías.»
// La ronda grande de patrullas y bebés (2026-12-22, órdenes del
// usuario): los vigías patrullan pasillos y salas buscando
// enemigos ocultos y corren armados a defender una sala sin
// defensores; los orcos son mamíferos (madre embarazada que no
// trabaja, parto y cuidado del bebé en la cuna hasta edad
// adecuada); tesorería con depósito/retiro de hierro protegido
// e interés; armería aleatoria con tiempo y rarezas común/no
// común/raro (épico/legendario/mítico en tienda en oro, salvo
// % muy bajo de épico/legendario a nivel 5); templo con
// confesión/pedir/misa; sala de estar sin asignación laboral;
// enemigos más rápidos; laboratorio con pociones variadas por
// nivel; fundición sin coste de excavar si ya existe una;
// scroll optimizado para cuevas grandes; primer nombre gratis
// y cambio por oro cada 7 días.
// Es grande: +0,01 => 0.268, anuncio 24 h
// «v0.268 — Patrullas, bebés y armería» / «Vigilancia patrulla,
// tesorería con depósito y scroll suave.» (el título inicial
// decía «huevos»; la corrección posterior «los orcos son
// mamíferos» lo cambió a «bebés»).
// La ronda de scroll fluido y paneles (2026-12-22, capturas del
// usuario): la cueva desliza sin tirones en móvil (modo ligero
// al deslizar, virtualización por fila, lienzo en pausa con
// panel abierto, inercia sin encadenar gestos); ficha del orco
// con equipo equipado y rareza siempre visible y MOVER A por
// piso/tipo con buscador, ocupación y nivel; embarazo
// impredecible y raro (coqueteo, dormitorio, probabilidad baja
// de embarazo o ninguno; herencia al azar de un padre, de
// ambos o propia); clan y comercio rediseñados con buscador,
// filtros, precios y rareza; y un solo saldo de oro visible en
// todo el juego, el del Banco en cadena con decimales, igual
// en la barra superior y en el Banco tras cada gasto/crédito.
// Es grande: +0,01 => 0.278, anuncio 24 h exacto
// «v0.278 — Scroll fluido y paneles» / «Clan, comercio y ficha
// del orco rediseñados.»
// La ronda de auditoría completa run-3 (2026-12-22, orden del
// usuario «Corrige críticos, altos y medios»): doble
// crédito/débito concurrente cerrado con lease de vuelo, quema
// ligada a intención/categoría/refId, oro inicial no
// convertible, caja/cofre con EV justo, tesorería/patrulla/
// prisión/expediciones/armería/laboratorio con límites, jefes
// de piso sin perder la sala pagada, kills de clan no
// forjables, comercio con recuperación de estados, sueño que
// vuelve al puesto, madre no atrapada, estados ocupados
// respetados, revocación única, guardado con expected-version,
// split-brain fail-closed, saldo de oro único, scroll sin
// re-renders, docs/constants coherentes e i18n completo.
// Banco V2 corregido y probado sin desplegar.
// Es GRANDE: +0,01 => 0.288, anuncio 24 h exacto
// «v0.288 — Auditoría completa corregida» / «Economía cerrada,
// estados recuperables y saldo único.»
// La ronda de comercio corregido (2026-12-22, captura del
// usuario en la 0.288 vendiendo Botas rápidas x2:
// «item_not_in_server_inventory»): el inventario comerciable
// se sincroniza con el servidor al cargar y al ganar ítems
// (tienda, armería, laboratorio, bienvenida, cajas y botín),
// los ítems legacy existentes migran una sola vez con topes
// anti-abuso por rareza/valor, las pociones del laboratorio
// son comerciables y los errores de clan/comercio salen en
// lenguaje claro sin códigos técnicos. Barra oculta con el
// oro completo con decimales y botón de panel de usuario.
// Misma ronda: 3 enemigos nuevos (escorpión de cristal,
// babosa ácida, espectro de la mina) con NV1/NV2/NV3 y
// ataque distinto por nivel, arañas con mejor aspecto,
// enemigos que caminan notablemente más rápido y cuenta
// regresiva visible desde que aparecen caminando.
// Es normal: +0,001 => 0.289, anuncio 24 h exacto
// «v0.289 — Comercio corregido» / «Tus ítems se pueden
// vender sin errores.»
// La ronda de la cuenta de combate (2026-12-22, orden del
// usuario «yo quiero que empiece atacando a los orcos o a la
// salas»): se revierte el «LLEGA EN» de la 0.289 — sin cuenta
// regresiva mientras el enemigo aparece/camina (ni en la
// banda ni sobre el enemigo); la cuenta de combate arranca
// con su primer ataque a los orcos o a la sala y el deadline
// se fija en ese instante con el plazo entero.
// Es normal: +0,001 => 0.290, anuncio 24 h exacto
// «v0.290 — Cuenta de combate» / «La cuenta empieza al
// atacar, como pediste.»
// La ronda de documentación GitBook (2026-12-22, orden del
// usuario «la documentación creala con gitbook, trata de no
// colocar información innecesaria que no necesiten saber los
// usuarios, agrega las imágenes de las cosas»): /docs pasa a
// menú lateral por secciones, buscador y páginas cortas solo
// con lo que el jugador necesita (sin contratos ni economía
// interna), con imágenes de salas, enemigos NV1/NV2/NV3
// (escorpión de cristal, babosa ácida, espectro de la mina y
// arañas incluidos), ítems y orcos, en EN/ES. El JS de la
// guía va externo (/docs.js): el inline anterior quedaba
// bloqueado por la CSP del despliegue.
// Es normal: +0,001 => 0.291, anuncio 24 h exacto
// «v0.291 — Documentación nueva» / «Guía clara con imágenes
// de salas y enemigos.»
// La ronda de la auditoría run-4 (2026-12-22, orden del
// usuario «Corrige críticos, altos y medios»): sync de
// inventario con high-water diario y topes reducidos (sin
// míticos/legendarios en migración, startCredit no
// sincronizable, no re-acreditar tras vender), BankV2 bajo
// EIP-170 con rescue solo para wallets de rol y pendingEth
// fuera de la liquidez (sin desplegar, con plan de migración
// V1→V2), doble débito de consumo y quema con kind cruzado
// cerrados, comercio recuperable con reembolso, expectedVersion
// obligatorio, economía armería/laboratorio/SUE/expedición
// rebalanceada, Banco sin refetch constante ni saldo que
// rebota, scroll sin reiniciar el canvas y docs con precios
// reales y sin horizontal falso.
// Es GRANDE: +0,01 => 0.301, anuncio 24 h exacto
// «v0.301 — Auditoría corregida» / «Comercio cerrado y
// Banco estable.»
// La ronda de la auditoría run-5 (2026-12-22, orden del
// usuario «Corrige críticos, altos y medios»): sync de
// inventario solo con progreso verificable (migración pre-
// corte sin épico/legendario declarado, consume cupo
// diario, contadores monotónicos con tope de por vida),
// inventoryConsume falso cerrado, comercio recuperable en
// todos los estados con una sola lectura del doc gold,
// startCredit reservado por burn intent, referidos
// fail-closed, poda del doc único, expedición tier2/3 con
// gate y XP con tope, cap diario de prisión, cifra de oro
// unificada, errores en lenguaje claro, guardado con
// reintento y aviso, SQL idempotente, script de despliegue
// BankV2 y recompilación limpia sin desplegar.
// Es GRANDE: +0,01 => 0.311, anuncio 24 h exacto
// «v0.311 — Auditoría corregida» / «Inventario verificable
// y comercio recuperable.»
// La ronda de rendimiento (2026-12-22, orden del usuario
// «el juego se queda pegado» en el teléfono): tick en sitio
// sin structuredClone ni re-render completo, derived() en
// una pasada con ensureState cacheado, lienzo a 30 fps en
// táctil con bandas estáticas por bloques y telones
// cacheados, scroll pasivo, guardado en idle, timers sin
// peticiones redundantes y RPC del Banco por lotes.
// Es normal: +0,001 => 0.312, anuncio 24 h exacto
// «v0.312 — Rendimiento» / «El juego ya no se queda pegado.»
// La ronda del oro que bajaba solo (2026-12-22, cuenta nueva
// nivel 1 sin salas nv5: +3 de objetivo y el saldo quedó en
// 2,63 y luego 2,57 sin gastar): lo ganado se acredita en
// fracciones por allowance (1,25/h) y solo entra al Banco al
// juntar 1 entero; la cifra visible era cadena + pendiente
// neto, así que cada fracción acreditada salía del pendiente
// y no aparecía en ningún sitio, y el oro inicial no se veía
// nunca. Saldo único completo (Banco + oro inicial + ganado
// acreditado sin entrar al Banco + pendiente - gasto/quema
// sin liquidar), movimientos fuera de cadena en el historial
// del Banco, upkeep nv5 registrado en el log de la tribu y
// capado al saldo, y log con importe en excavación de
// Fundición, acelerar, bendición del templo y mercado.
// Es normal: +0,001 => 0.313, anuncio 24 h exacto
// «v0.313 — Oro sin pérdidas» / «Cada gasto de oro queda registrado.»
// La ronda de menos consumo de Vercel (2026-12-22, aviso del
// 75% del Fluid Active CPU gratuito): guardado en servidor
// como mucho 1/min con flush al ocultar/cerrar, sync de oro
// cada 2 min con pendientes y 5 min sin ellos, reporte de
// referidos cada 5/15 min, inventario comerciable agrupado
// 4 s, versión cada 15 min sin cache-buster, firma de sesión
// verificada cacheada por token en la instancia, gate de
// revocación cacheado, mutaciones sobre la copia cacheada
// con CAS, RPC del servidor por lotes con caché de legacy/
// migración y guardado sin reparsear la partida entera.
// Es normal: +0,001 => 0.314, anuncio 24 h exacto
// «v0.314 — Menos consumo» / «Servidor optimizado para no pausarse.»
// La ronda de ataques offline (2026-12-22, orden del usuario
// «deberían de aparecer también, así incita a los jugadores a
// estar pendiente del juego»): los enemigos también atacan
// mientras no estás, cada 3-7 min en la ventana offline de
// 3 h, resueltos según la defensa real (sala + vigías) con
// resumen al volver; botín de hierro al 50%, robo con topes,
// ningún orco cae ni ninguna sala se arruina offline. Además
// la caja de bienvenida muestra la imagen del ítem ganado con
// su rareza, y vender oro GANADO en el Banco exige nivel 15
// de jugador (el oro comprado se vende a cualquier nivel).
// Es normal: +0,001 => 0.315, anuncio 24 h exacto
// «v0.315 — Ataques offline» / «Los enemigos también atacan
// mientras no estás.»
// La ronda de la aceleración rechazada (2026-12-22, capturas
// del usuario: 15,46 de oro, acelerar cuesta 10 y salía «no
// tienes oro suficiente en el Banco»; además «fuera del
// Banco: -0,01»): las intenciones de gasto ya quemadas
// reservaban otra vez su importe (ya debitado del Banco) y
// las emitidas sin firmar reservaban 7 días, así que el
// saldo disponible del servidor quedaba por debajo del
// precio con saldo de sobra. Ahora solo reserva lo emitido
// hace menos de 30 min sin firmar, una aceleración
// abandonada ya no bloquea su celda, sin lectura fresca del
// servidor se respeta la lectura del cliente (la entrega
// sigue exigiendo la quema verificada) y ningún saldo se
// muestra negativo.
// Es normal: +0,001 => 0.316, anuncio 24 h exacto
// «v0.316 — Aceleración» / «Acelerar excavación funciona con
// tu saldo.»
// La ronda de la auditoría completa run-6 (2026-12-23, orden
// del usuario «Corrige altos y medios»: 147 hallazgos, 0
// críticos, 4 altos, 54 medios, 89 bajos fuera de alcance):
// contratos sucesores con migración sin reclamar en el
// pro-rata, registro de migración con timelock y pausa,
// operator suspendible y distinto del owner, ventas legacy
// cerrables y acotadas al respaldo; servidor con topes que
// ya no se llenan con Sybils vacías, crédito de cobertura
// atado y caduco, consumo final sin reembolso, fundición
// verificada por continuidad con tope graduado, precio
// creciente exacto, clanes/misión/comercio sin farmeo,
// referidos sin allowance inicial, guardado plausible y
// firmas inválidas con caché negativa; cliente sin cura al
// equipar y sin usar ítems sin confirmar en servidor. Lo
// on-chain desplegado que exige firma queda preparado en
// contracts/RUN6-ONCHAIN-PLAN.md, sin firmar.
// Es grande: +0,01 => 0.326, anuncio 24 h exacto
// «v0.326 — Auditoría corregida» / «Altos y medios cerrados.»
// La ronda de los 89 bajos de run-6 + página /migration y
// contrato nuevo GhorzunBankV3 (sin desplegar) es GRANDE:
// +0,01 => 0.336, anuncio 24 h exacto
// «v0.336 — Auditoría completa» / «También los bajos corregidos.»
// La ronda de niveles (2026-12-23, orden del usuario «no se
// sube de nivel tan rápido»): cada nivel de refugio cuesta ×5
// XP (nivel 2 = 60, 10 = 100, 15 = 125, 28 = 190) y nadie baja
// del nivel ya alcanzado (crédito de migración que conserva
// nivel y progreso dentro del nivel escalado ×5).
// Es normal: +0,001 => 0.337, anuncio 24 h exacto
// «v0.337 — Niveles» / «Subir de nivel cuesta más XP.»
// La ronda de XP de orcos (2026-12-23, orden del usuario
// «aumenta que pida más XP por nivel»): cada nivel de orco
// cuesta ×3 XP (40·nivel^1,2 -> 120·nivel^1,2; nivel 50
// ≈ 972 h trabajando a 5 XP/min) y nadie baja del nivel ya
// ganado (la XP parcial se escala ×3 una sola vez).
// Es normal: +0,001 => 0.338, anuncio 24 h exacto
// «v0.338 — Orcos» / «Los orcos piden más XP por nivel.»
// La ronda de la Fundición exigente (2026-12-23, orden del
// usuario «ahora fundición requiere orcos nivel 10 y 3
// habilidades mínimo nivel 8»): trabajar en la Fundición pide
// orco nivel 10+ y mínimo 8 en 3 habilidades base (antes nivel
// 6+ y mínimo 5); quien ya no cumple queda sin sala al cargar.
// Es normal: +0,001 => 0.339, anuncio 24 h exacto
// «v0.339 — Fundición» / «Fundición pide orcos nivel 10 y 3
// habilidades en 8.»
// La ronda de salas nuevas (2026-12-23, orden del usuario):
// vigilancia, armería, invernadero, laboratorio, tesorería,
// guardería, templo, prisión y cervecería son premium (hierro
// y oro al construir y mejorar); cada 9 salas es un piso, cada
// piso requiere nivel de refugio y romper su losa a pico antes
// de excavar; sala de clanes, sala de expedición y sala de
// mercado nuevas (botón CLAN solo comercio, sin botón de
// mercado); si los orcos caen el enemigo destruye la sala y
// busca otra con el tiempo que le quede; los vigilantes
// vuelven a su puesto al terminar.
// Es grande: +0,01 => 0.349, anuncio 24 h exacto
// «v0.349 — Salas nuevas» / «Clanes, expedición y mercado en
// salas.»
// La ronda del historial (2026-12-23, capturas del usuario:
// «GANADO, PENDIENTE DE ACREDITAR +24», «GASTO PENDIENTE DE
// LIQUIDAR -12,36» y «No se pudo guardar»): cada gasto/ganancia
// entra al momento en un diario con concepto y el Historial lo
// muestra sin pendientes agregados ni duplicados; el servidor
// netea el gasto contra ganado aún sin acreditar (topes
// diarios/globales, sin oro vendible nuevo) y acepta el precio
// premium al construir/mejorar (v0.349 lo rechazaba); la sesión
// caducada en memoria ya no deja guardado y sync fallando con
// 401 para siempre, el reintento fuerza el guardado y los
// deltas de plausibilidad dejan de bloquear partidas legítimas.
// Es normal: +0,001 => 0.350, anuncio 24 h exacto
// «v0.350 — Historial» / «Cada gasto de oro queda registrado.»
// La ronda USDC (2026-12-23, «el contrato puede aceptar
// USDC? / si»): BankV3 ya estaba desplegado/pausado y es
// inmutable, así que nace GhorzunBankV4 (compilado y
// testeado, SIN desplegar ni firmar) con compra de paquetes
// en USDC de Base Sepolia además de ETH: misma curva,
// descuento y reparto 60/30/10, referido 5% desde tesorería,
// conversión con feed ETH/USD fresco y venta en USDC con el
// mismo 30% y topes compartidos. Cliente y servidor quedan
// preparados pero dormidos (bankV4Active=false): la UI
// muestra USDC como próximo y no cobra hasta desplegar V4,
// registrar la migración con timelock y activarlo.
// Es grande: +0,01 => 0.360, anuncio 24 h exacto
// «v0.360 — USDC» / «El Banco aceptará USDC además de ETH.»
// La ronda del token nuevo (2026-12-23, «hazlo de una vez y
// crea un nuevo token con foto del token y con nombre y
// símbolo»): token Ghorzun Gold (GGOLD) con logo pixel art
// (logoURI/contractURI en cadena y tarjeta en el Banco con
// botón de añadir a la wallet) y GhorzunBankV5 con ese token
// (respaldo 1:1 del saldo: mint al acreditar, burn al
// debitar) y USDC, compilados y testeados SIN desplegar ni
// firmar; el agente principal firma token + BankV5,
// setMinter, siembra de liquidez separada ETH y USDC (cada
// venta cobra de su pool) y registro de la migración de
// saldos con timelock antes de apuntar el juego
// (bankV5Active). BankV4 desplegado/pausado nunca se activó
// y queda legacy. Precio base 0,005 USDC por oro, NO fijo:
// la curva flotante se denomina en USDC y ETH se convierte
// con el feed ETH/USD.
// Es grande: +0,01 => 0.370, anuncio 24 h exacto
// «v0.370 — Token nuevo» / «Ghorzun Gold (GGOLD) con logo.»
// La ronda del guardado (2026-12-23, «sigue aún con los
// problema al guardar la partida» tras la 0.350): causa real
// encontrada en la BD —último guardado bueno 13:58 UTC, sync
// de oro vivo—: la v0.349 migró la rejilla a 216 celdas
// (24 pisos x 9) pero los validadores de partida del
// servidor (/api/save), de la web (build-web) y del Space
// seguían aceptando solo 21/24/63/210, así que cada
// autoguardado de 216 celdas se rechazaba (400 bad_state) y
// el aviso quedaba pegado. Ahora 216 es válido en todos
// (y los descriptores de quema de /api/gold aceptan celdas
// 210-215). Es normal: +0,001 => 0.371, anuncio 24 h exacto
// «v0.371 — Guardado» / «Guardado corregido de verdad.»
// La ronda de mantenimiento (2026-12-23, orden del usuario
// «pon en mantenimiento el juego»): al entrar se muestra la
// pantalla de mantenimiento y no se puede jugar hasta nuevo
// aviso (MAINTENANCE_MODE en App.tsx; ponerlo en false y
// subir versión para reabrir). La partida y el oro no se
// tocan. Es normal: +0,001 => 0.372, anuncio 24 h exacto
// «v0.372 — Mantenimiento» / «El juego está en mantenimiento.»
// La ronda visual (2026-12-23, orden del usuario «hay una
// neblina como amarilla quítala que se ve mal»): fuera el halo
// de luz cálida por sala (ROOM_LIGHT en Shelter.tsx), cuyo
// degradado radial se derramaba sobre las celdas vecinas y se
// leía como neblina amarilla sobre todo el refugio. La
// iluminación queda en el arte de cada sala; humo, chispas y
// demás efectos siguen. Es normal: +0,001 => 0.373, anuncio
// 24 h exacto «v0.373 — Visual» / «Sin neblina amarilla.»
// La ronda de imágenes (2026-12-23, orden del usuario «todo
// lo que esté en jpg ponlo en formato avif»): no había JPG
// servidos en el juego ni en la web (los fondos de sala eran
// WebP y el logo/sprites PNG); los 28 fondos de sala pasan a
// AVIF (1.240 KB -> 620 KB, misma resolución), también en
// /docs y en la documentación GitBook. El logo GGOLD sigue
// en PNG (logoURI de la wallet) y los sprites pixel de docs
// en PNG (transparencia nítida). Es normal: +0,001 => 0.374,
// anuncio 24 h exacto «v0.374 — Imágenes» / «Imágenes en
// AVIF, carga más rápido.»
// La ronda grande (2026-12-23, orden del usuario «ok aplica
// los cambios» + «por ahora solo deja compras en USDC» +
// «después de que apliques los cambios quitas el
// mantenimiento del juego»): pisos visibles solo hasta donde
// alcanza el nivel (5 niveles por piso, más hierro/tiempo,
// oro desde el piso 5 quemado con intención), hospital
// premium nuevo (médico/enfermeros nv10+ AGI/INT/CAR 6+,
// rescatan caídos si están de humor, máx. 3 pacientes, cura
// más rápido consumiendo más, enfermeros atienden la
// enfermería), cervecería -> taberna (1 tabernero + 3
// clientes, borrachera breve), dormitorios sin saturar con
// el break (estar/taberna/dormitorio; sin sitio, molestia
// creciente con consumo y vida), límites y cargos por sala
// (prisión 2 policías, tesorería 1 banquero, guardería 2
// niñeras, templo 1 padre, clanes 1 Heraldo del clan,
// expedición 1 Guía, mercado 2), salas únicas (expedición,
// clanes, mercado, tesorería, radio), laboratorio nv15+
// INT 8+, vigilante vuelve a su puesto tras curarse,
// armería y laboratorio avisan listo/libre, compras solo en
// USDC (ETH desactivado) y mantenimiento quitado. Es grande:
// +0,01 => 0.384, anuncio 24 h exacto «v0.384 — Hospital y
// cargos» / «Hospital premium, taberna y límites por sala.»
// La ronda del Banco nuevo (2026-12-23, órdenes del usuario
// «desplega todo nuevo y el botón para migrar el oro del
// contrato nuevo ya usa el bank 4» + «Sí, despliega todo y
// activa»): token GGOLD nuevo
// 0x21159C5B08DF4de4d3dB8A456551aF8753BBfFeb y BankV5
// 0xb8F2d5DE48303acab1fCF5a540cf05B25Eb30C7D desplegados
// (pausado, minter fijado) y activados en el juego
// (bankV5Active=true en cliente y api/gold.js): compras en
// USDC contra BankV5 (ETH sigue desactivado), tarjeta GGOLD
// activa con spot/pools y añadir a la wallet, y el botón de
// migrar/reclamar oro lee y firma contra BankV5 (el Banco
// anterior queda legacy en el historial). El principal
// siembra el pool USDC, registra la migración, despausa,
// redespliega y sube a GitHub. Es grande: +0,01 => 0.394,
// anuncio 24 h exacto «v0.394 — Banco nuevo» / «GGOLD y
// compras en USDC activas.»
// La ronda del precio del oro (2026-12-23, capturas del
// usuario: el Banco mostraba «Precio: 0,00 USDC por oro» y
// paquetes 20/110/240 a 0,000001 USDC; orden: corregir a
// 0,005 USDC por oro base): causa verificada en cadena —
// BankV5 se desplegó con pricingReserveUsd en escala USDC
// de 6 decimales (500.000.000) en vez de USD de 18
// decimales (500 ether), así que spotPriceUsdc() da 0 y
// quotePackageUsdc() cobra 1 unidad por paquete. El
// cliente recalcula spot, coste de paquete y venta USDC
// desde las reservas de la curva detectando la escala
// (base 0,005 USDC/oro; spot en vivo ≈0,005019 tras las
// compras ya hechas, paquetes ≈0,1004/0,5025/1,0063 USDC).
// OJO: el contrato sigue cobrando 1 unidad por paquete y
// pagando 0 al vender en USDC hasta redesplegar BankV5 con
// la reserva en 500 ether; el minNetOut corregido hace que
// vender revierta en vez de regalar el oro. El principal
// redespliega la web y sube a GitHub. Es normal: +0,001
// => 0.395, anuncio 24 h exacto «v0.395 — Precio» / «Oro a
// 0,005 USDC base.»
// La ronda del Banco redesplegado (2026-12-23): BankV5
// redesplegado con la reserva correcta (500 ether; la
// primera llevaba pricingReserveUsd en escala 6 decimales
// y el precio salía 0, v0.395): token GGOLD nuevo
// 0xA6F8Be53b30D83fFf263be9782e9de22Cf7a1300 (bloque
// 75618883) y BankV5 nuevo
// 0x476fFB664780549412f525806568C9f3365EA43F (bloque
// 75618894), spot 5000 (0,005 USDC por oro), pool USDC
// sembrado con 10.000 USDC y despausado; verificado en
// cadena (spotPriceUsdc=5000, reserva 500 ether,
// liquidez USDC 10.000, paused=false). Cliente
// (gold-config.ts) y servidor (api/gold.js) apuntan a
// estas direcciones; la corrección de escala de v0.395
// detecta la reserva de 18 decimales y sigue valiendo.
// Es normal: +0,001 => 0.396, anuncio 24 h exacto
// «v0.396 — Banco» / «Precio del oro corregido en cadena.»
// La ronda del gasto de romper piso (2026-12-23, captura
// del usuario intentando romper el piso: «NO SE PUDO
// COMPLETAR EL GASTO» y el historial con dos «gasto en
// mejoras -10»): causa — el cliente firma floorBreak con
// categoría 1 (mejora) pero verifyEconomyTx en api/gold.js
// esperaba categoría 2 (premium) para todo descriptor que
// no fuera build/upgrade, así que la quema no coincidía
// con la intención, el oro se cobraba y no se entregaba.
// Corregido: floorBreak espera categoría 1 y una intención
// activa del mismo piso bloquea crear otra (sin doble
// cobro al reintentar); la recuperación entrega la ya
// pagada al volver. Es normal: +0,001 => 0.397, anuncio
// 24 h exacto «v0.397 — Gastos» / «Gasto de oro corregido.»
// La ronda de los orcos picando el piso (2026-12-23, captura
// del usuario «no se ven los orcos picando con el pico las 9
// salas» con el aviso «ese gasto ya está pagado o en curso»):
// causa doble — el lienzo saltaba a los picadores porque su
// celda de roca no tiene sala construida (faltaba el respaldo
// floorBreakFloor como mina, igual que excavar) y todos
// picaban amontonados en la primera celda; y la entrega del
// gasto ya pagado podía fallar tras el claim (elegidos ya
// asignados) o quedar huérfana (quema registrada sin
// intención), dejando el piso sin romper y bloqueando el
// reintento por duplicado. Corregido: picadores visibles con
// pico repartidos por las 9 celdas (0, 2, 4, 6) con grietas,
// polvo, barra y %; tocar «romper» entrega primero lo ya
// pagado; la recuperación usa orcos libres o saca a los
// capaces de su puesto sin reexigir el oro cobrado; y
// api/gold.js enlaza la quema huérfana con su intención si
// categoría/ref/importe coinciden. Es normal: +0,001 =>
// 0.398, anuncio 24 h exacto «v0.398 — Piso» / «Orcos
// picando el piso visibles.»
// La ronda del piso pagado (2026-12-23, captura del usuario
// «sigue diciendo y ya se pagó para romperse»: piso 5 sin
// romper, coste 550 hierro y 10 oro, botón ROMPER EL PISO 5
// tras haber pagado): causa — el enlace de quema huérfana de
// v0.398 en api/gold.js era inalcanzable, porque el chequeo
// previo de tx ya registrada lanzaba burn_intent_mismatch
// antes de llegar al enlace; la intención quedaba "issued",
// el piso sin picar y cada reintento salía «ya está pagado
// o en curso». Además la recuperación probaba solo la
// primera tx candidata (con dos quemas de 10, la de la otra
// intención) y abandonaba, y un piso reclamado sin entregar
// desaparecía de la lista de intenciones. Corregido: la
// huérfana se enlaza con su intención (categoría + refId +
// importe + ventana, sin contar dos veces, aunque la
// recuperación llegue tras caducar si la quema cayó en
// ventana); la recuperación prueba todas las tx candidatas;
// el piso reclamado sin entregar sigue visible 24 h y se
// entrega sin cobrar; tocar «romper» con un gasto pagado
// pendiente no crea otro gasto; el panel dice «Ya pagado»
// y el botón completa sin coste; y la entrega ya pagada no
// falla por orco asignado/de break/durmiendo ni por hierro
// justo (descuenta lo que haya). Es normal: +0,001
// => 0.399, anuncio 24 h exacto «v0.399 — Piso» / «Piso
// pagado se rompe sin volver a cobrar.»
// La ronda del jefe sin tiempo (2026-12-23, capturas del
// usuario: «ese jefe dejo 22 caído y la celda sigue bloqueada
// y ya se le acabó el tiempo al jefe que pasa en ese caso?»,
// jefe del piso 5 guardando la celda del Mercado): causa —
// al vencer el plazo el jefe se retiraba 10 min y volvía en
// bucle (v0.288), la sala pagada quedaba en cola y la celda
// bloqueada para siempre, con más caídos en cada vuelta.
// Corregido: si se le acaba el tiempo, el jefe se retira
// para siempre y libera la celda (la sala pagada se construye
// y el piso queda abierto, sin botín); las partidas ya
// bloqueadas se liberan al cargar. Es normal: +0,001
// => 0.400, anuncio 24 h exacto «v0.400 — Jefe» / «Jefe sin
// tiempo libera la celda.»
// La ronda de skills de gamedev (2026-12-23, orden del
// usuario: aplicar performance-optimization, game-ui-ux,
// save-systems, game-feel, game-ai, audio-design,
// web-game-playtest y game-loop): calidad adaptativa que
// mide el coste de dibujo y se recupera con histéresis,
// foco gestionado en paneles (diálogo modal, foco al abrir
// y devuelto al cerrar), libro de partidas que descarta
// entradas corruptas al cargar, sacudida con trauma
// decreciente al construir/mejorar/demoler (fuera con
// movimiento reducido), vigías que acuden los más cercanos
// (máx. 3, todos contra un jefe) dejando la estación
// cubierta, música/ambiente atenuados en batalla y efectos
// con variación y tope de repetición, y playtest de bucle
// completo en tests/engine-0.410.test.ts. Es GRANDE:
// +0,01 => 0.410, anuncio 24 h exacto «v0.410 — Mejoras» /
// «Rendimiento y jugabilidad mejorados.»
// La ronda pixelfx (2026-12-23, orden del usuario con
// https://github.com/patch-gg/pixelfx y skill local
// ~/workspace/custom-skills/pixelfx): núcleo mínimo y dos
// efectos reales de la librería (collect-burst y torch, MIT)
// en client/src/game/pixelfx/, compuestos color+luz aditiva
// a baja resolución. Estallidos al construir/mejorar/demoler
// recoloreados, antorchas en salas calientes, curación
// periódica en enfermería/hospital y estallido por golpe en
// combate; fuera en calidad baja, deslizando o en pausa.
// Misma ronda (orden «hazlo»): game-visuals (motas en salas
// encendidas), input-systems (teclado en la cueva),
// camera-systems (enfoca la sala atacada), dialogue-systems
// (frases nuevas), procedural-gen + create-game-assets
// (hongos/cristales sembrados por celda), level-design
// (peligro ☠ por piso), rpg (título por nivel del orco),
// survival-crafting (aviso de raciones en cocina),
// tower-defense (defensa y vigías en la torre) e itch-publish
// (paquete y guía en el repo, sin publicar: falta cuenta).
// Es GRANDE: +0,01 => 0.420, anuncio 24 h exacto
// «v0.420 — Efectos» / «Efectos pixel mejorados.»
// v0.430 (orden «mejora la animación de ataques de los orcos
// y de los ítems»): el ciclo de golpe se ancla al impacto real
// (combatFx/enemyFx) con anticipación (echarse atrás y
// agacharse), tajo rápido, recuperación, guardia botando,
// squash/lean del cuerpo, retroceso al ser golpeado y polvo en
// los pies; el enemigo carga su golpe igual y retrocede con
// cada impacto; el número de daño salta (pop). El ítem
// equipado se ve en la mano todo el combate con animación
// propia (hacha con estela, escudo que embiste, guantes a doble
// puño, cetro/amuleto con proyectil en espiral, botas con
// fantasmas, tambor con onda y notas, collar que brilla al
// rugir, colmillo a zarpazos), estela teñida por la rareza y
// chispas desde épico. Ítems de tienda/mochila/equipo flotan
// con el brillo de su rareza. Sin cambios de daño ni cadencia.
// Es GRANDE: +0,01 => 0.430, anuncio 24 h exacto
// «v0.430 — Combate» / «Animaciones de ataque mejoradas.»
// v0.440 (ronda de avisos y orden, 2026-12-23): prisión avisa
// prisioneros, entrenamiento/biblioteca avisan orcos sin
// entrenar/estudiar, anuncios arriba en el centro, botón de
// retroceso entre ventanas, 2 paquetes de oro más (500 y
// 1.200) con bonus reducido, historial de hierro al tocar el
// chip, nada desaparece al deslizar, sin ambiente (solo
// música y efectos), salas de doble propósito preguntan a qué
// va el orco, ataques escalonados por orco, vigía con su ropa
// al defender, bata de paciente, burbuja ⚠ que desliza a la
// sala atacada, excavación Generales/Premium con 2 botones,
// filtro de tribu (buscar/ordenar/libres/caídos) y animación
// de trabajo en cada sala. Es GRANDE: +0,01 => 0.440, anuncio
// 24 h exacto «v0.440 — Mejoras» / «Avisos, filtros y
// animaciones.»
// v0.441 (orden «hazlo» / «Sí, redespliega con 5 paquetes» +
// «que se puedan agregar, cambiar o eliminar paquetes sin
// timelock»): el contrato Banco (BankV5) nace con los 5
// paquetes desde el constructor (20/110/240/500/1.200, bonus
// reducido 0/5/10/15/20% = descuentos 0/476/909/1304/1667
// bps) y el owner los gestiona al momento con
// addPackage/setPackage/removePackage, sin propuesta ni
// timelock (límites duros y anti-arbitraje se quedan; tope
// por paquete 1.200). Compilado y testeado, listo para que
// el principal despliegue token + Banco, siembre 10.000 USDC
// y active; las direcciones se pegan al desplegar. Es
// normal: +0,001 => 0.441, anuncio 24 h exacto
// «v0.441 — Paquetes» / «Cinco paquetes de oro.»
// v0.442 (Banco redesplegado con 5 paquetes sin timelock,
// 2026-12-23): token GGOLD nuevo
// 0xa355BF5488C1a671896E5E1903362f6C10b81A29 (bloque
// 75681555) y Banco nuevo
// 0x14062907aAa16a3090aBb8c3701a89A0081ABbB1 (bloque
// 75681565), spot 5000 (0,005 USDC por oro), pool 10.000
// USDC y despausado; verificado en cadena
// (spotPriceUsdc=5000, paused=false, packageCount=5 con
// descuentos 0/476/909/1304/1667 bps). Cliente
// (gold-config.ts) y servidor (api/gold.js) apuntan a
// estas direcciones; el Banco de v0.396 queda legacy. Es
// normal: +0,001 => 0.442, anuncio 24 h exacto
// «v0.442 — Paquetes» / «Cinco paquetes activos.»
// v0.443 (capturas del usuario, 2026-12-23): etiquetas
// corregidas — la confirmación de compra ya no repite «Oro
// en el juego después» para el saldo USDC (ahora «USDC en tu
// wallet después», y la línea de aprobación dice
// «Aprobación»); el distintivo de paciente en el hospital
// dice HOSPITAL, no ENFERMERIA; el hospital ya no pasa de
// 3 pacientes (los heridos de camino y los rescates
// asignados cuentan para el tope, y el personal herido de
// un hospital lleno va a la enfermería); el Banco muestra
// «Precio actual» releído de cadena al comprar/cambiar de
// pestaña y cada 20 s (antes quedaba el 0,005 de al abrir).
// Es normal: +0,001 => 0.443, anuncio 24 h exacto
// «v0.443 — Banco» / «Etiquetas corregidas.»
// v0.450 (capturas del usuario, 2026-12-23): la confirmación
// de compra de la tienda salía arriba del panel desplazado
// (portal al body + px-rise sin transform retenido, centrada
// en pantalla); el festín de la tribu se puede comprar en
// tribus grandes (el rango servidor [5,12] rechazaba su
// precio 4+1/8 orcos: 96 orcos = 16, ahora precio exacto);
// SIN ENTRENAR/SIN ESTUDIAR cuenta solo los orcos de esa
// sala, no toda la tribu; la tarjeta GGOLD deja solo precio
// actual, última actualización y botón de añadir a la
// wallet; los paquetes ya no muestran el precio por oro;
// liquidar funciona (antes firmaba spendGold sin refId —
// bytes32 cero, revertía siempre— y de una vez contra el
// tope 1.000/firma y 2.000/día: ahora trozos de 1.000 con
// refId único, progreso parcial y explicación de para qué
// sirve). Es GRANDE: +0,01 => 0.450, anuncio 24 h exacto
// «v0.450 — Banco» / «Confirmaciones y Banco limpios.»
// La ronda de corrección completa de la auditoría run-7
// (2026-12-23: 102 hallazgos, 0 críticos, 2 altos legacy,
// 27 medios, 73 bajos; contratos, servidor, SQL y cliente
// corregidos en código, lo on-chain en plan sin firmar) es
// GRANDE: +0,01 => 0.460, anuncio 24 h exacto
// «v0.460 — Auditoría» / «Hallazgos corregidos.»
// Mayordomo (2026-12-23, orden del usuario «agrega
// mayordomo»): sala premium única, construir 1.000 de hierro
// + 50 de oro fijos, activo consume 1 de oro/día prorrateado.
// Auto-asigna orcos según habilidad, cuida comida/agua,
// sueño y salud, trae defensores y hace huir según la vida
// elegida, con prioridades del jugador en su panel. Es
// GRANDE: +0,01 => 0.470, anuncio 24 h exacto
// «v0.470 — Mayordomo» / «Nueva sala premium.»
// Historial de hierro completo (2026-12-23, orden del
// usuario «no se está agrega al historial todos los
// movimientos de hierro»): cada fuente asienta su movimiento
// con su motivo en el momento (addIron), producción y
// consumo brutos por separado con bloque «en curso», red de
// seguridad en tick/offline/acciones para cualquier resto,
// 300 movimientos guardados y la venta de prisioneros por
// fin suma su hierro. Incluye el reclamo de Fundición de la
// captura (mint_failed/execution reverted): el Banco activo
// quedó con sellPaused al activarse y creditSmeltery exige
// !sellPaused; el servidor lee la pausa antes de firmar y
// responde en lenguaje simple (falta que el owner despause
// ventas en cadena para que el reclamo minte). Es normal:
// +0,001 => 0.471, anuncio
// 24 h exacto «v0.471 — Historial» / «Historial de hierro
// completo.»
// Reclamo completo de Fundición (2026-12-24, capturas del
// usuario: reclamó 3,00 y quedaron 8,16 acumulados; el
// segundo reclamo decía que los topes del servidor no
// cubrían 1 oro): fuera el tope graduado de 3/día la
// primera semana tras verificar y la allowance de tiempo
// ya no parte el reclamo verificado; se reclama todo lo
// acumulado válido hasta el tope diario por nivel (nv5 =
// 12) y el global 240/día. Sin verificar sigue 1/día con
// allowance. Es normal: +0,001 => 0.472, anuncio 24 h
// exacto «v0.472 — Fundición» / «Reclamo completo.»
// Tienda y reclamo (2026-12-24, capturas del usuario: reclamó
// 8,17 y quedaron 2,86 sin cubrir 1 oro por el tope diario de
// Fundición; compra de 5 Botas del vacío por 475 rechazada y
// wallet con comisión «--» y Confirmar desactivado): el
// reclamo verificado acepta todo lo acumulado y el resto que
// no cabe en el tope de Fundición mintea por la vía de oro
// ganado; el gasto grande firma solo el allowance diario que
// queda del Banco y el resto queda pendiente respaldado por
// el saldo, liquidable después; antes de firmar se estima el
// gas y se pasa explícito a la wallet (si revertiría, no se
// abre la wallet). Además: Biblioteca ya no dice SIN ESTUDIAR
// de quien está estudiando, panel de entrenamiento/biblioteca
// recortado y guardado solo en Supabase (fuera Blob de todas
// las rutas). Es normal: +0,001 => 0.473, anuncio 24 h
// exacto «v0.473 — Tienda» / «Compras y reclamo corregidos.»
// Mejoras (2026-12-24, orden del usuario): JEFE NV3 ataca un
// conjunto fijo de salas y se mueve entre ellas a la de menos
// vida hasta agotar su tiempo; magia/grito le pegan desde otra
// sala atacada siguiendo su posición y puño/hacha/patada
// corren a su sala y vuelven a su puesto. El Mayordomo dice
// en su burbuja lo que mandó hacer. De expedición ya no sale
// para asignarse en otra sala; la expedición muestra primero
// los disponibles con vida, equipo y habilidades. En
// excavación la sala única ya construida pasa al fondo. Los
// vigías protegen también las salas de menos de 4 orcos bajo
// ataque y la sala pegada a la vigilancia se alcanza directo,
// sin recorrer toda la escalera. Ajustes: 1 solo clic — el
// operador (ya creado y fondeado en Base Sepolia) confirma
// los gastos de oro del juego sin firmar cada vez; el oro
// queda reservado en el Banco y se liquida onchain con una
// firma (el Banco actual no deja al operador debitar al
// jugador: spendGold es solo msg.sender). Cada ítem y cada
// mejora guardan su ID exacto en BD (subjectId + libro de
// compras/ventas) y el historial lo muestra. Es grande:
// +0,01 => 0.483, anuncio 24 h exacto «v0.483 — Mejoras» /
// «Combate, expedición y 1 clic.»
// Banco (2026-12-24, captura del usuario: el historial
// mostraba el ID y las transacciones no se realizaban
// onchain): el ID exacto queda solo en BD y el historial
// muestra el nombre legible; fuera la reserva de 1 solo
// clic (el Banco actual no deja al operador debitar al
// jugador), cada gasto de oro firma spendGold onchain al
// momento y su hash queda en el historial. Es normal:
// +0,001 => 0.484, anuncio 24 h exacto «v0.484 — Banco» /
// «Historial limpio.»
// Banco nuevo con operador (2026-12-24, orden del usuario
// «Sí, Banco nuevo con operador»): GhorzunBankV6 = BankV5 +
// setSpendAllowance (autorización onchain del jugador, una
// firma, revocable) y spendGoldFor (el operador firma los
// gastos sin firma por gasto, mismos topes e idempotencia).
// Contrato, tests, script de despliegue y migración desde
// BankV5 preparados (contracts/BANK-V6-OPERATOR.md); cliente
// y servidor cableados e inactivos hasta que el principal
// despliegue con firma del owner y pegue la dirección.
// Ajustes: interruptor 1 solo clic. Es grande:
// +0,01 => 0.494, anuncio 24 h exacto «v0.494 — Banco» /
// «1 solo clic onchain.»
// BankV6 desplegado (2026-12-24, principal): dirección
// 0x8d0150e668E6e9F2722BdF9859287C4AB72D4186 pegada y
// bankV6Active=true en cliente y servidor (spot 5000, 5
// paquetes, 10.000 USDC sembrados, despausado). Minter
// propuesto con timelock de 7 días: hasta ejecutarlo el
// crédito en V6 revertiría, así que la economía respalda
// en BankV5 y cada gasto lo firma el jugador; la
// autorización de 1 solo clic ya se firma/lee en BankV6.
// Es normal: +0,001 => 0.495, anuncio 24 h exacto
// «v0.495 — Banco» / «Banco nuevo activo.»
// Actívalo de una vez (2026-12-24, orden del usuario
// «activalo de una vez»): GGOLD nuevo + BankV6 fresco en un
// solo despliegue, sin esperar el timelock de minter de 7
// días ni el de registro de migración de 2 días: minter
// fijado en el mismo broadcast y snapshot de saldos de
// BankV5 registrado en el constructor. Economía completa
// en BankV6 y 1 solo clic activo desde la primera tx;
// BankV5 y el BankV6 anterior quedan legacy pausados.
// Historial del Banco optimizado: caché en el dispositivo
// por wallet/fuente, escaneo solo del delta, tramos en
// paralelo del más reciente al más antiguo y pintado
// progresivo. Desplegado por el principal: GGOLD
// 0xf5D5Dd85Bfa2BEEad84Fa0b120fc14E179721bFb (bloque
// 75990902) y BankV6
// 0x9fE936e5b75680680EDbbd66FA38B36AEC4390A2 (bloque
// 75990927), minter = BankV6, spot 5000, pool 10.000
// USDC, despausado, migración 5708,5 registrada; las
// direcciones/bloques van pegados en cliente y servidor.
// Es grande:
// +0,01 => 0.505, anuncio 24 h exacto «v0.505 — Banco» /
// «1 solo clic activo.»
// 1 clic sin firmas (2026-12-24, captura del usuario:
// autorizado restante 2.000 de oro, 1 SOLO CLIC ON, y aun
// así la wallet pedía confirmación por gasto): la ruta
// operatorBurnIntent fallaba de verdad en el servidor —
// prepareBankOperatorTx leía sellPaused(), que es internal
// en BankV5/BankV6 y no tiene getter, así que toda tx del
// operador revertía antes de firmarse — y el cliente tragaba
// el fallo en silencio y caía a firmar spendGold con la
// wallet. Fuera esa lectura (la pausa de ventas se detecta
// por el revert Paused de estimateGas), sin fallback a la
// wallet con 1 solo clic (error claro y nada cobrado, o
// recuperación de la tx en vuelo sin doble cobro), comercio
// también por operador y cancelar ya no borra intenciones
// con tx del operador en vuelo. Verificado en cadena:
// operador del BankV6 = operador del servidor con gas,
// autorización 2.000 y spendGoldFor simulado OK. Es normal:
// +0,001 => 0.506, anuncio 24 h exacto «v0.506 — Banco» /
// «1 clic sin firmas.»
// Compras seguidas (2026-12-24, capturas del usuario:
// compró 1 Hacha de la montaña por 95 de oro y ya no dejó
// comprar más, gasto rechazado genérico): verificado en
// cadena, el tope diario de gasto (2.000/día) quedaba en
// 7 de oro y la segunda compra debía firmar 7 y diferir
// 88 (v0.473), pero la simulación del allowance probaba
// los 3 RPC en cada paso de la bisección (>17 s, a veces
// null) y la intención nacía por los 95 enteros sin 1 solo
// clic, revirtiendo CapExceeded con error genérico.
// Simulación por endpoint definitivo, lecturas de la
// intención en paralelo, autorización comparada contra lo
// firmado (no el precio) y errores claros de tope/
// autorización. Es normal:
// +0,001 => 0.507, anuncio 24 h exacto «v0.507 — Tienda» /
// «Compras seguidas corregidas.»
// Compra corregida (2026-12-24, capturas del usuario:
// «todavía no se puede», Hacha de guerra 18 de oro con
// error genérico): compra real simulada onchain contra
// Base Sepolia —saldo Banco 6.115,5, autorización 1.067,
// tope diario restante 7, spendGoldFor de 7 simulado OK y
// de 18 CapExceeded, estimateGas 137.033, intención 7 +
// 11 diferidos de 1 solo clic preparada sin emitir— así
// que el fallo era de estado del servidor, no de cadena:
// intenciones viejas bloqueaban por límite genérico,
// mutaciones sobre copia cacheada rechazaban intenciones
// recién creadas en otra instancia, la lectura de pausa
// exigía quórum RPC y una tx del operador atascada
// bloqueaba el nonce. Todo eso corregido, errores con
// texto claro por código y la ventana de tienda dice
// spendGoldFor con 1 solo clic. Orden del usuario: al
// llegar al tope de la autorización se vuelve a pedir
// una firma para aumentarlo (a 2.000) y la compra sigue
// sola con 1 solo clic (tienda, mejoras, premium y
// comercio; también botón en Ajustes). Es normal:
// +0,001 => 0.508, anuncio 24 h exacto «v0.508 — Tienda» /
// «Compra corregida.»
// Compra sin cuelgues (2026-12-24, captura del usuario:
// compra de 475 de oro con 1 solo clic quedó gris mucho
// tiempo y nunca se confirmó): el overlay de progreso
// (z70) quedaba DETRÁS de la ventana de tienda (z80), el
// cliente cortaba operatorBurnIntent a los 30 s mientras
// el servidor esperaba el recibo hasta 45 s, y antes de la
// intención podía gastar decenas de segundos en sync +
// lectura RPC de saldo. Overlay visible con segundos,
// timeouts alineados (operador 50 s cliente / ~20 s
// servidor), sondeo de la intención si la respuesta se
// pierde y esperas previas acotadas. Es normal:
// +0,001 => 0.509, anuncio 24 h exacto «v0.509 — Tienda» /
// «Compra sin cuelgues.»
// Tope diario 10k (2026-12-24, orden del usuario «Sí, tope
// diario 10k»): el tope diario de gasto de BankV6 (2.000/día)
// dejaba gastos diferidos sin txid hasta el día siguiente
// (captura: unos movimientos con txid y otros no). Banco
// nuevo BankV7 = BankV6 con tope diario 10.000/día, token
// GGOLD nuevo y migración de saldos de BankV6 en el
// constructor: todo se firma onchain al momento. Al activar
// 1 solo clic el jugador elige el tope entre 1.000, 2.000,
// 5.000 y 10.000 (selector en Ajustes, elección guardada y
// reutilizada al aumentar el tope; BankV7 solo acepta esos
// importes en setSpendAllowance). DESPLEGADO por el
// principal (2026-12-24): GGOLD nuevo
// 0x7e78cca04e792F537B30eCFA5BA610Bb46546355 bloque
// 76029447 y BankV7
// 0xD074446874146ab88d76C69d7F1132600Fb1ea8e bloque
// 76029473, minter = BankV7, spot 5000, pool 10.000 USDC,
// despausado y migración de 7308,5 registrada. Cliente y
// servidor apuntan a BankV7; BankV6 queda legacy.
// Es grande:
// +0,01 => 0.519, anuncio 24 h exacto «v0.519 — Banco» /
// «Tope diario 10.000.»
// Página /statistics (2026-12-24, orden del usuario): datos
// de todos los jugadores y del oro — comprado, vendido,
// gastado, quemado, ítems más comprados, salas más
// construidas, cantidad de usuarios, supply y todo lo
// relevante — actualizados cada 10 min (/api/statistics con
// caché de 600 s en servidor/CDN y re-petición automática de
// la página; contadores de los 4 Bancos + eventos on-chain y
// agregado de partidas de Supabase). Es grande:
// +0,01 => 0.529, anuncio 24 h exacto «v0.529 — Estadísticas» /
// «Nueva página /statistics.»
// Estadísticas corregidas (2026-12-24, orden del usuario
// «hay algunas estadísticas que no son correctas»): auditadas
// /api/statistics contra cadena (contadores y eventos de
// todos los contratos, vía RPC y Blockscout) y BD. Faltaban
// las dos BankV5 anteriores, las economías V5/V6/V7 y las
// tiendas legacy (comprado 26.500 -> 32.540, vendido 21 ->
// 280,09, gastado 9.668,67 -> 12.172,58, quemado 9.749,22
// -> 12.512,22); la migración sumaba generaciones y contaba
// el mismo oro dos veces (13.033 -> 7.308,5 del Banco
// actual); el nivel salía del suelo guardado y no del real
// del HUD (30 -> 31); salas creadas/mejoras salían por
// debajo de lo actual; el hierro no contaba la Tesorería;
// «ítems más comprados» y «salas más construidas» en
// realidad cuentan lo tenido/actual y se renombran. Es
// normal: +0,001 => 0.530, anuncio 24 h exacto
// «v0.530 — Estadísticas» / «Datos corregidos.»
// Hongos y cadenas nuevos (2026-12-24, orden del usuario con
// captura: «esos hongos y esas cadenas no tienen el diseño
// correcto»): los hongos de las celdas sin excavar eran una
// «T» magenta plana con círculo sólido y las cadenas elipses
// finas de un trazo, muy por debajo del arte de la cueva.
// Rediseñados en pixel art con la paleta de la cueva: racimo
// de hongos con sombrero abovedado por pasos, manchas,
// láminas, tallo sombreado, crías y resplandor suave (tres
// variantes de color), y cadena de eslabones gruesos de
// hierro alternos de frente y de canto con contorno, luz,
// sombra, óxido, placa remachada y gancho, balanceándose
// desde la placa; las cadenas de las salas (fondo procedural)
// usan el mismo diseño. Es normal:
// +0,001 => 0.531, anuncio 24 h exacto «v0.531 — Cueva» /
// «Hongos y cadenas nuevos.»
// Logs de uso por sala (2026-12-24, orden del usuario:
// «debería haber logs de cada sala para saber realmente si
// los orcos la usan o no»): cada tipo de sala registra
// entradas, minutos-orco dentro, desglose por actividad
// (trabajando, de descanso, durmiendo, tomando en la
// taberna, visita al templo, paciente, embarazo, encuentro,
// entrenamiento, patrulla, defensa…) y hechos puntuales
// (borracheras, encuentros, embarazos, partos, confesiones/
// pedir/misa, sesiones, pacientes recuperados, candidatos,
// charlas, ítems fabricados y pociones), con las últimas
// 300 entradas. Se ve en el panel de cada sala y en la hoja
// «Logs de salas» de Ajustes (salas sin uso marcadas). El
// registro arranca en cero, sin inventar uso pasado; sin
// conexión suma los minutos simulados (tope 3 h). Es grande:
// +0,01 => 0.541, anuncio 24 h exacto «v0.541 — Salas» /
// «Logs de uso por sala.»
// Orcos usando salas (2026-12-24, orden del usuario con
// captura del log: Dormitorio, Entrenamiento, Prisión, Sala
// de clanes, Sala de estar y Taberna SIN USO «todo este
// tiempo»). Causas: el break exigía cansancio 80-94 a
// +0,22/min (>6 h trabajando) y el sueño 85 a +0,35/min
// (4 h), así que en una sesión nadie descansaba; el descanso
// elegía siempre la primera sala con sitio (el segundo
// dormitorio no se usaba nunca) y la taberna solo recibía
// clientes si la sala de estar estaba llena; entrenar era
// solo manual y el Mayordomo lo bloqueaba sin prioridad
// «entrenamiento»; clanes/prisión/tabernero solo se ocupaban
// a mano o con un orco sin sala que el Mayordomo moviera
// (su histéresis de +45 impedía mover colocados a esas salas
// vacías y exigía energía); y los orcos sin sala no hacían
// nada. Corrección de IA: cansancio +0,35/min con break a
// 48-68 y sueño +0,45/min con umbral 70-85 por orco;
// descanso repartido por ocupación entre dormitorios, salas
// de estar y taberna; IA de orcos sin sala cada 15 s que
// ocupa tabernero/Heraldo/policías libres, se apunta sola a
// Entrenamiento si sobra hierro (reserva 500, coste x4
// cubierto, máx. 220) y manda a los cansados de break o a
// dormir; Mayordomo con cuidados antes, puestos de servicio
// aunque falte energía, entrenamiento sin exigir prioridad
// si sobra hierro y sin histéresis hacia salas vacías de
// servicio/entrenamiento. Es grande:
// +0,01 => 0.551, anuncio 24 h exacto «v0.551 — Salas» /
// «Orcos usando salas.»
// Mercado con función (2026-12-24, orden del usuario:
// «agrega esas funciones que se venda parte de los recursos
// cuando esté a buen precio según el nivel; agrega también
// al lado de subida y bajada el % que cambió»). Causa: los
// mercaderes solo ocupaban el puesto; vender recursos solo
// exigía tener el Mercado construido. Ahora los mercaderes
// presentes (sala con energía, sin ataque) venden solos
// parte del excedente a buen precio según el nivel del
// Mercado: umbral +25/+20/+15/+10/+5% sobre el precio base
// y parte 10/15/20/25/30% del excedente en nv1-5 (x1,5 con
// 2 mercaderes, tope 45% y 50·nivel u.), una vez por recurso
// y hora de precio, sin tocar la reserva (comida/agua ~8 min
// de consumo de la tribu, energía 10 min, 30 minerales) y
// sin vender lo que se consume más de lo que se produce.
// También sin conexión, a mitad de parte, contado en el
// resumen. Cada venta queda en historial de hierro,
// contadores y registro. El panel del Mercado enseña el %
// que cambió al lado de subiendo/bajando, marca «★ buen
// precio» con su % sobre la base y la última venta
// automática. Es grande:
// +0,01 => 0.561, anuncio 24 h exacto «v0.561 — Mercado» /
// «Venta automática de recursos.»
// Cargos con función real (2026-12-24, orden del usuario
// «hazlo» tras validar en código que Niñera, Padre, Policía,
// Heraldo y Guía solo ocupaban el puesto). Ahora, presentes
// en su sala: Niñera embarazo 18%+6% por niñera, gestación y
// crianza -15%/-30% y bebé +1 en 2 habilidades por niñera;
// Padre bendición +20+4/nivel, visitas x0,6 de intervalo y
// +4 de felicidad; Policía captura +8% y venta +15% por
// policía y fugas 3%/1%/0% por hora según policías (nuevo,
// solo en línea); Heraldo defensa aliada +2%/nivel sobre el
// tope +10% del clan y misión semanal +10%/nivel de hierro
// al reclamarla; Guía fijado al salir, +10%/nivel de botín
// y -10%/nivel de heridos. Paneles con el estado de cada
// cargo y precio de venta de prisionero corregido en el
// botón (decía 150+50/nivel; el motor paga 80+20/nivel más
// bono policial). Es grande:
// +0,01 => 0.571, anuncio 24 h exacto «v0.571 — Salas» /
// «Cargos con función real.»
// Salas ajustadas (2026-12-24, orden del usuario «hazlo pero
// armería y laboratorio que en tiempo base nivel 1 sea cada
// 24h y nivel 5 cada 6» tras validar en código que la Radio
// no aceleraba por nivel, Armería/Laboratorio no aceleraban
// con trabajadores, Enfermería/Hospital curaban sin
// personal, Vigilancia ignoraba el CAR y el Dormitorio se
// podía asignar despierto). Ahora: Radio x1,4 de señal por
// nivel (CAR 5: ~20 min nv1, ~5 min nv5); Armería y
// Laboratorio con tiempo base 24/18/12/9/6 h en nv1-5 con 1
// trabajador, cada trabajador presente acelera según su
// habilidad y sin personal el avance se pausa sin perderse
// (también offline con el personal de al salir, tope 3 h al
// 50%); Enfermería/Hospital sin personal presente curan 0;
// el CAR del vigía mejora probabilidad y botín de patrulla
// y la frecuencia de rondas; el Dormitorio no tiene puestos
// (asignar manda a dormir y los despiertos heredados quedan
// sin sala). Es grande:
// +0,01 => 0.581, anuncio 24 h exacto «v0.581 — Salas» /
// «Salas ajustadas.»
// Demostración de movimientos (2026-12-24, orden del usuario
// «hazlo y con varios escenarios y nombre, ms y dirección de
// cada uno» tras preguntar si en GitHub estaba cada movimiento
// de orcos y enemigos con demostración). Nueva página /demo
// con 7 escenarios animados con los sprites reales: misma
// fila, escalera derecha, sala pegada (850 ms), huida x1,6 y
// defensor /1,8, patrulla ida-busca-vuelta, los 10 enemigos
// entrando y el JEFE NV3 entre salas atacadas; cada actor con
// nombre, ms en vivo (tramo/total) y dirección, más tabla
// resumen. Los tiempos salen del motor (travelMs,
// FLEE_SPEED_MULT y el nuevo enemyArriveMs/ENEMY_WALK_SPEED
// exportados, misma fórmula que al aparecer el enemigo).
// README de GitHub con la tabla de movimientos y enlace a
// /demo. Sin cambios de jugabilidad. Es normal:
// +0,001 => 0.582, anuncio 24 h exacto «v0.582 — Demo» /
// «Movimientos con demostración.»
// Combate (2026-12-24, orden del usuario con capturas de una
// rata NV2 en Tesorería SIN ORCOS: «el ataque de botas está
// mal debe hacerse animaciones con patadas del orco» +
// «habían orcos disponibles para luchar y el mayordomo no
// los envio, por qué?»). Causa raíz de lo segundo: los
// defensores ocupaban cupo de trabajador y el recorte de
// cupo de ensureState (corre al final de cada tick) los
// expulsaba de salas de cupo 1-2 («ahora solo caben 1
// trabajador (Banquero)», visible en su captura), dejándolos
// sin sala con defending=true; ese defending atascado
// bloqueaba a los vigías («ya hay 3 fuera») y el Mayordomo
// además solo llamaba a los gestionados por nivel —con el
// nivel de la sala ATACADA—, sanos al 60% y que no estuvieran
// de break, durmiendo, de patrulla o caminando. Ahora los
// defensores no ocupan cupo, la defensa del Mayordomo llama
// a toda la tribu despertando a quien haga falta (break,
// sueño, patrulla, templo) con vida sobre el % de huida, el
// Mayordomo se despierta si está de break/durmiendo durante
// un ataque y es puesto de servicio único, y los vigías solo
// cuentan defensores que van de verdad a la sala atacada.
// Patadas: nueva pose "kick" del sprite (guardia, rodilla
// recogida, pierna extendida con la bota al final y bajada)
// anclada a la fase del golpe real, tronco de contrapeso y
// la bota equipada pegada a la punta del pie con arco de
// viento; ya no vuela una bota sola despegada del orco. Es
// normal: +0,001 => 0.583, anuncio 24 h exacto
// «v0.583 — Combate» / «Patadas y defensores.»
// La ronda de auditoría run-8 (2026-12-24, orden del
// usuario «Corrige todo»: 105 hallazgos, 6 altos, 37
// medios, 62 bajos) es GRANDE: +0,01 => 0.593. Fundición
// capada también verificada, resto diferido registrado en
// servidor, doble crédito de migración cerrado en Banks,
// sesiones con sign-by de 10 min, plausibilidad de save
// completa, statistics/social/referrals endurecidos y
// contratos sucesores bajo EIP-170. Anuncio 24 h exacto
// «v0.593 — Auditoría» / «Hallazgos corregidos.» SQL:
// re-pegar supabase-referrals.sql entero (índice de
// rate-limit y fusión de claims con id nuevo).
// Bucle de auditoría (2026-12-24/25, orden del usuario
// «auditorías, ve corrigiendo hasta que haya menos del 10%
// de hallazgos»): 105 -> 10 hallazgos en tres rondas
// seguidas en 10, corregidos en código local (web-src +
// api + SQL). SQL nuevo aplicado por el usuario en
// Supabase el 2026-12-25. Es GRANDE: +0,01 => 0.603.
// Anuncio 24 h exacto «v0.603 — Auditoría» /
// «Hallazgos bajo el 10%.»
// Guardado (2026-12-25, capturas del usuario en teléfono y
// laptop: «No se pudo guardar» y la laptop con partida
// vieja). Causa real: counters.goldEarned es HIERRO ganado
// (addEarnedIron, nombre histórico), pero el validador de
// /api/save le daba presupuesto de oro [100, 100/día]; una
// partida avanzada gana miles de hierro por hora y todo
// guardado caía con «salto de contador goldEarned». Además
// el renombre de fila checksum a minúsculas va ahora en el
// mismo PATCH (la constraint nueva lo exige) y el banner
// muestra el error del servidor. Es normal: +0,001 =>
// 0.604, anuncio 24 h exacto «v0.604 — Guardado» /
// «Partida sincronizada.»
// Guardado y sesión única (2026-12-25, capturas del
// usuario: «400 implausible_save: incident subcampos» con
// un JEFE NV3 en curso y «misiones reclamada sin
// progreso»). Causas reales, auditadas contra la partida
// avanzada y simulación del motor: el validador calculaba
// la vecindad con 9 columnas (celdas por piso) en vez de
// GRID_COLS=7, así que las salas vecinas verticales del
// jefe rechazaban todo guardado durante el ataque; la
// reclamada sin progreso viene de la fusión de tombstones
// entre dispositivos (claimed no paga nada). Auditoría del
// resto de rechazos: areaDamage/roomDamage con el tope
// real del motor (defensores caídos destruyen al 100%),
// orcHitAt y trainPaid escalan con la tribu (100 orcos),
// labNextAt derivado puede desaparecer sin personal y la
// holgura de goldGeneratedTotal cuenta las recompensas de
// misiones reclamadas. Sesión única entre dispositivos
// (orden del usuario): al abrir en otro, el anterior
// guarda y se cierra con aviso, el nuevo entra con la
// última partida guardada tras un loading; splash al
// arrancar. Es normal: +0,001 => 0.605, anuncio 24 h
// exacto «v0.605 — Guardado» / «Partida sincronizada.»
export const GAME_VERSION = "0.605";

/** Compara versiones decimales "0.101": true si `remote` es mayor. */
export function isNewerVersion(remote: string, current: string = GAME_VERSION): boolean {
  if (!/^\d+\.\d+$/.test(remote) || !/^\d+\.\d+$/.test(current)) return false;
  return Number(remote) > Number(current) + 1e-9;
}
