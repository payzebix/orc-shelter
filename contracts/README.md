# GhorzunGoldShop — contrato de cobro y distribución

Compra de oro de Ghorzun con ETH nativo de **Base Sepolia**
(testnet, chainId 84532), sin WalletConnect y sin servidor de
terceros: el jugador firma con la wallet de extensión de su
navegador y el contrato cobra y reparte en la misma
transacción.

## Reglas en cadena

- Precio: **1 oro = 0,005 ETH**. Paquetes: **20 oro = 0,1 ETH**,
  **110 = 0,55 ETH**, **240 = 1,2 ETH** (ids 0, 1, 2). El de
  650 no existe: supera el tope diario.
- Cada paquete **1 vez por día UTC** por wallet y **tope total
  de 240 de oro comprado al día** por wallet, aplicados por el
  contrato (`PackageAlreadyBoughtToday`, `DailyCapExceeded`).
- Distribución inmediata: **95% a la tesorería**
  `0x86b015FC8c706eb937Aa10Dc54ed2AcB79AfEE77` y **5% a quien
  refirió** al comprador si tiene referidor registrado; sin
  referidor, 100% a la tesorería. Sin custodia: el ETH nunca
  queda retenido en el contrato.
- Referidor: se registra una sola vez (`setReferrer` o en la
  primera compra pasando su dirección a `buyGold`), nunca uno
  mismo y no se puede cambiar.
- Evento `GoldPurchased(buyer, packageId, gold, paidWei,
  referrer, referralWei, treasuryWei)`: el servidor del juego
  (`/api/gold`) lo verifica antes de acreditar el oro.
- Dueño (quien despliega): pausar compras, cambiar tesorería y
  transferir la propiedad. Sin proxy ni actualizabilidad.

## Estado: DESPLEGADO (v0.147, 2026-12-21)

- **Dirección (Base Sepolia, 84532):**
  [`0x515F37Ba5e65E43b61201998B7EBbc279d0f0A06`](https://sepolia.basescan.org/address/0x515F37Ba5e65E43b61201998B7EBbc279d0f0A06)
- **Tx de despliegue:**
  [`0x21591feeb2933e97f157d32c1b92773adc119afc1f61149453b9c9f001064c9c`](https://sepolia.basescan.org/tx/0x21591feeb2933e97f157d32c1b92773adc119afc1f61149453b9c9f001064c9c)
  — bloque **74790982**, gas usado **885511**, código
  desplegado **3629 bytes**, estado exitoso.
- **Treasury y owner verificados en cadena:**
  `0x86b015FC8c706eb937Aa10Dc54ed2AcB79AfEE77` (la wallet
  principal del dueño, que desplegó con su confirmación
  expresa «Sí, despliega el contrato»).
- Compilado con solc 0.8.24, optimizador 200: bytecode de
  creación 3.817 bytes, desplegado 3.629 bytes.
- Probado: `forge test` en esta carpeta, **12/12** (paquetes y
  precios, reparto 95/5, 1 paquete/día, tope 240/día, reinicio
  al día siguiente, monto exacto, referidor único, pausa,
  dueño, tesorería).
- **Conectado al juego en la v0.147 y desconectado en la
  v0.158** al quitar la limitación diaria (ver V2 abajo): su
  dirección queda como `legacyContractAddress` histórica.

## Despliegue (histórico)

Se desplegó el 2026-12-21 tras la vista previa y la
confirmación expresa del dueño, con constructor
`treasury = 0x86b015FC8c706eb937Aa10Dc54ed2AcB79AfEE77` en
Base Sepolia (ETH de testnet, solo gas). Un redespliegue
futuro (p. ej. mainnet) requiere de nuevo vista previa y
confirmación expresa del dueño, y pegar la nueva dirección
en los dos sitios de arriba.

## GhorzunGoldShopV2 — SIN límites diarios (DESPLEGADO, v0.159)

Orden del usuario 2026-12-21: «quita la limitación diaria de
compra de oro por ahora». El V1 desplegado aplica 1
paquete/día y tope 240/día **en cadena** y no se pueden
apagar, así que la tienda ya no lo usa. El dueño confirmó el
despliegue del V2 («Sí, despliega el contrato V2») y desde la
v0.159 la tienda cobra por este contrato.

- **Dirección (Base Sepolia, 84532):**
  [`0xa8D68015EAdbE0A1f3Fe8A05CbE2d934333e54b0`](https://sepolia.basescan.org/address/0xa8D68015EAdbE0A1f3Fe8A05CbE2d934333e54b0)
- **Tx de despliegue:**
  [`0x4f6d92c9b31841877f4b2a063275de2215f7370c33f91dec0faba823a57c2db0`](https://sepolia.basescan.org/tx/0x4f6d92c9b31841877f4b2a063275de2215f7370c33f91dec0faba823a57c2db0)
  — bloque **74815013**, gas usado **679615**, código
  desplegado **2677 bytes**, estado exitoso.
- **Treasury y owner verificados en cadena:**
  `0x86b015FC8c706eb937Aa10Dc54ed2AcB79AfEE77` (la wallet
  principal del dueño).
- `src/GhorzunGoldShopV2.sol`: igual que el V1 (paquetes
  20/110/240 a 0,005 ETH/oro, reparto 95% tesorería / 5%
  referidor, referidor único, pausa/dueño/tesorería, evento
  `GoldPurchased`) pero **sin límites diarios**: cualquier
  paquete, las veces que se quiera, también más de 240/día.
- Probado: `forge test` **10/10** en
  `test/GhorzunGoldShopV2.t.sol` (incluye mismo paquete 5
  veces el mismo día y 590 de oro en un día).
- **Conectado al juego en la v0.159:** `contractAddressV2` en
  `client/src/game/gold-config.ts` y en `GOLD_CONFIG` de
  `api/gold.js` llevan la dirección de arriba; la tienda
  llama `buyGold(paquete, referidor)` sin límite diario y el
  servidor acredita verificando el evento `GoldPurchased`
  del V2.

## GhorzunGoldShopV3 — precios con descuento y configurable (DESPLEGADO, v0.162)

Orden del usuario 2026-12-21: «la compra de oro ejemplo la de
0.55 debe costar es 0.5 así el usuario recibe un poco más por
un precio un poco más bajo así como el otro de 1.2». El V2
desplegado tiene los precios viejos grabados y no se pueden
cambiar, así que desde la v0.161 la tienda ya no lo usa para
comprar (solo acredita compras V2 anteriores aún sin
verificar, a los precios viejos).

- `src/GhorzunGoldShopV3.sol`: paquetes iniciales **20 oro =
  0,1 ETH**, **110 oro = 0,5 ETH (+10% extra** frente al
  precio base de 0,005 ETH/oro; antes 0,55) y **240 oro =
  1,0 ETH (+20% extra**; antes 1,2), **sin límite diario**,
  reparto inicial **95% tesorería / 5% referidor** en la
  misma transacción, referidor único, pausa/dueño/tesorería
  y evento `GoldPurchased` idéntico al V1/V2.
  `packageBonusPct` calcula el extra desde el precio base.
- **Configurable por el dueño sin redesplegar** (orden del
  usuario 2026-12-21: no crear contratos nuevos a cada
  momento y que acepte varios paquetes): `setPackagePrice`
  cambia el precio de un paquete, `addPackage` añade paquetes
  nuevos (hasta 256), `setPackage` edita oro/precio/activo,
  `setPackageActive` desactiva/reactiva, `setReferralBps`
  ajusta el reparto (máx. 50%) y `setTreasury` la tesorería;
  todo **solo-owner** y con **evento de cada cambio**
  (`PackageAdded`, `PackageUpdated`, `ReferralBpsUpdated`,
  `TreasuryUpdated`). La tienda lee paquetes y precios del
  contrato con `getPackages()` cuando está desplegado y el
  servidor verifica la compra contra el paquete en cadena,
  así cambiar un precio no exige actualizar el juego.
- **Dirección (Base Sepolia, 84532):**
  [`0xD80756982942C3Ceb1AeF2695Fb561d8e8f1254d`](https://sepolia.basescan.org/address/0xD80756982942C3Ceb1AeF2695Fb561d8e8f1254d)
- **Tx de despliegue:**
  [`0xa78d8307834668ec01a695091f8bd29ee2b4b7718ae2105c8095083e5ec2b3eb`](https://sepolia.basescan.org/tx/0xa78d8307834668ec01a695091f8bd29ee2b4b7718ae2105c8095083e5ec2b3eb)
  — bloque **74829256**, gas usado **1520657**, código
  desplegado **5411 bytes**, estado exitoso.
- **Treasury y owner verificados en cadena:**
  `0x86b015FC8c706eb937Aa10Dc54ed2AcB79AfEE77` (la wallet
  principal del dueño). Paquetes en cadena verificados:
  **20 = 0,1 ETH**, **110 = 0,5 ETH** y **240 = 1,0 ETH**,
  los tres activos.
- Compilado con solc 0.8.24, optimizador 200: bytecode de
  creación 5.953 bytes, desplegado 5.411 bytes.
- Probado: `forge test` **17/17** en
  `test/GhorzunGoldShopV3.t.sol` (precios y bonus, los
  precios viejos 0,55/1,2 revierten, cambiar precio y comprar
  al nuevo, añadir paquete y comprarlo, editar/desactivar/
  reactivar, solo-owner en toda la configuración, reparto
  ajustable con tope 50%, reparto 95/5 inicial, mismo paquete
  5 veces el mismo día, 590 de oro en un día, monto exacto,
  referidor único, pausa, dueño, tesorería); suite total
  **39/39** con V1 y V2.
- **Conectado al juego en la v0.162:** el dueño confirmó el
  despliegue («Sí, despliega el contrato V3») y
  `contractAddressV3` en `client/src/game/gold-config.ts` y
  en `GOLD_CONFIG` de `api/gold.js` llevan la dirección de
  arriba; la tienda lee paquetes y precios del contrato
  (`getPackages`), compra con `buyGold` sin límite diario y
  el servidor acredita verificando el evento `GoldPurchased`
  del V3 contra el paquete en cadena. Una compra anterior
  aún sin verificar (transferencia directa de la v0.161 o V2
  a precios viejos) también se acredita.

## GhorzunGold + GhorzunGoldEconomyV4 — prototipo de economía del oro (DESPLEGADO, v0.173)

Diseño del usuario 2026-12-21: precio flotante según compra de
paquetes, pool de liquidez **oro/ETH**, reparto **60% liquidez /
30% tesorería / 10% fundador**, mint en cada compra de paquete,
burn en ítems y mejoras, mint de la Fundición con su tope
diario. Prototipo en Base Sepolia testnet, sin dinero real ni
mainnet. **Desplegado en la v0.173** con confirmación expresa
del dueño («Sí, despliega el prototipo V4») y conectado al
juego: la compra va por el V4 y el V3 ya no se usa para
comprar (compras anteriores sin verificar se acreditan).

- **GGOLD (Base Sepolia, 84532):**
  [`0x381B1f12566ce3C429Ca3369f16991A0b0a9EA7E`](https://sepolia.basescan.org/address/0x381B1f12566ce3C429Ca3369f16991A0b0a9EA7E)
  — tx de despliegue
  [`0x3ca64d2de30227989b3bf42b261b2464ddea778fe03276ece4873259da028b8f`](https://sepolia.basescan.org/tx/0x3ca64d2de30227989b3bf42b261b2464ddea778fe03276ece4873259da028b8f),
  bloque **74836185**.
- **GhorzunGoldEconomyV4:**
  [`0xae37105d3462C615C2139A35638f0A3593357568`](https://sepolia.basescan.org/address/0xae37105d3462C615C2139A35638f0A3593357568)
  — tx de despliegue
  [`0x496a7456fca880470602af54eff6332c9649bc3e26d0a6eaea9e883094e230f9`](https://sepolia.basescan.org/tx/0x496a7456fca880470602af54eff6332c9649bc3e26d0a6eaea9e883094e230f9),
  bloque **74836212**. `setMinter` tx
  [`0x00e4fe2c14558cbc3b71de51ea4efba615566fccaa67cfd25b69e49f0aaec92f`](https://sepolia.basescan.org/tx/0x00e4fe2c14558cbc3b71de51ea4efba615566fccaa67cfd25b69e49f0aaec92f),
  bloque **74836217**.
- **Verificado en cadena al activar (v0.173):** reparto
  6000/3000/1000 bps (60% liquidez en el propio contrato, 30%
  tesorería `0x86b015FC8c706eb937Aa10Dc54ed2AcB79AfEE77`, 10%
  fundador `0xF7cEA54A46E59bDDBDEC4E915a0F2ED0082a2924`), owner
  y operator = tesorería, minter del token = V4, spot
  0,005 ETH/oro, reservas virtuales 100 ETH / 20.000 oro,
  paquetes 20/110/240 activos y quote del de 20 =
  0,100100 ETH.
- **Conectado al juego en la v0.173:** direcciones en
  `client/src/game/gold-config.ts` + `game/economy.ts` y en
  `GOLD_CONFIG` de `api/gold.js`; la tienda lee paquetes y
  cotización exacta (`packages` + `quotePackage`), compra con
  `buyPackage(paquete, maxCostWei)` (mint al comprador, reparto
  60/30/10) y el servidor acredita verificando
  `PackagePurchased`. Gastar en ítems/mejoras acumula quema
  pendiente que el jugador firma (`approve` +
  `burnForItem`/`burnForUpgrade`) y el servidor registra con
  `verifyEconomyTx`. La Fundición acumula mint pendiente que
  el servidor acepta con el tope diario (máx. 12/día) para que
  el operador lo mintee con `mintSmeltery`. El saldo actual de
  cada jugador se registra **una sola vez** como derecho de
  migración 1:1 (sin el oro ya minteado por compras V4): el
  contrato no tiene función de mint de migración y
  `mintSmeltery` topa a 12/día, así que ese mint lo ejecuta el
  dueño (p. ej. como minter temporal con reason 2, que
  `verifyEconomyTx` reconcilia) o una futura V5. El panel de
  economía muestra datos reales de cadena.

- `src/GhorzunGold.sol`: token ERC-20 (Ghorzun Gold, GGOLD, 18
  decimales, 1 token = 1 moneda de oro). Mint/burn solo desde el
  contrato de economía autorizado (`minter`); `totalSupply`,
  `totalMinted` y `totalBurned` públicos con eventos
  `GoldMinted`/`GoldBurned`. Bytecode desplegado 3.296 bytes.
- `src/GhorzunGoldEconomyV4.sol`: pool virtual oro/ETH estilo
  AMM sembrado en 100 ETH / 20.000 oro (precio inicial
  0,005 ETH/oro). Cotización exacta `reserveEth * G /
  (reserveGold - G)` visible antes de firmar (`quotePackage`,
  con desglose 60/30/10 y precio resultante) y `maxCostWei` del
  comprador contra movimientos de precio. `buyPackage` mintea
  el oro y reparte el pago: 60% liquidez (queda en el contrato
  como reserva del pool por defecto), 30% tesorería
  `0x86b015FC8c706eb937Aa10Dc54ed2AcB79AfEE77`, 10% fundador
  `0xF7cEA54A46E59bDDBDEC4E915a0F2ED0082a2924`; reparto y
  wallets configurables por el dueño (`setSplit` suma 100%,
  `setWallets`), paquetes 20/110/240 añadibles/editables/
  desactivables, sin límite diario de compra. Sin parte de
  referidos en cadena (el reparto suma 100%).
  `burnForItem`/`burnForUpgrade` queman el oro de ítems y
  mejoras (supply baja, precio sube). `mintSmeltery` mintea lo
  producido por la Fundición con tope diario por jugador/día
  UTC enforced en cadena (máximo duro 12/día), solo operador.
  Bytecode desplegado 7.913 bytes.
- Cotizaciones iniciales exactas: 20 oro = 0,100100 ETH
  (0,060060 liquidez / 0,030030 tesorería / 0,010010 fundador,
  precio después 0,005008); 110 oro = 0,553042 ETH (0,331825 /
  0,165913 / 0,055304, precio 0,005044); 240 oro = 1,214575 ETH
  (0,728745 / 0,364372 / 0,121457, precio 0,005098).
- Probado: `forge test` **12/12** en
  `test/GhorzunGoldEconomyV4.t.sol` (precio inicial y
  cotización exacta, mint en compra con reparto 60/30/10
  exacto, precio se mueve con cada compra, exceso devuelto y
  precio movido revierte, burn en ítems/mejoras con allowance,
  mint de Fundición con tope diario y máximo duro, solo-minter,
  solo-owner en toda la configuración, semilla solo antes de
  vivir, ERC-20 transfer/allowance, pausa); suite total
  **51/51** con V1, V2 y V3.
- Despliegue hecho con `script/DeployV4.s.sol` (token +
  economía + `setMinter`, ver direcciones arriba).

## GhorzunGoldV5 + GhorzunGoldEconomyV5 — economía corregida (DESPLEGADO y activo, v0.184)

Corrección de la auditoría 2026-12-21 (críticos y altos de la
v0.173) sobre el prototipo V4. **Desplegado en la v0.184** con
confirmación expresa del dueño («Sí, despliega el contrato
V5») y activo en el juego: la compra de paquetes va por el V5
y el V4 queda **legacy**, solo para honrar compras anteriores
al corte (2026-12-21T22:06:00Z) convirtiendo su GGOLD a
derecho de migración 1:1 una sola vez, sin doble derecho.

- **GhorzunGoldV5 (GGOLD, Base Sepolia, 84532):**
  [`0x9E5174FDc5b06df3a0e0d3d451F5a643dBE1BC4D`](https://sepolia.basescan.org/address/0x9E5174FDc5b06df3a0e0d3d451F5a643dBE1BC4D)
  — tx de despliegue
  [`0x287d9862fe6afb511b02331a727304b52441a6f497908723a48e23054b8915c0`](https://sepolia.basescan.org/tx/0x287d9862fe6afb511b02331a727304b52441a6f497908723a48e23054b8915c0),
  bloque **74844514**. Cap de supply **10.000.000** de oro,
  minter con timelock de 7 días.
- **GhorzunGoldEconomyV5:**
  [`0x3Cf20d904715E64d1d76286a984BB8E756736d10`](https://sepolia.basescan.org/address/0x3Cf20d904715E64d1d76286a984BB8E756736d10)
  — tx de despliegue
  [`0x57bb32a1fb9452ba810331ccce299d9717af721379b9faff8b8d6e75e01eea22`](https://sepolia.basescan.org/tx/0x57bb32a1fb9452ba810331ccce299d9717af721379b9faff8b8d6e75e01eea22),
  bloque **74844519**, reservas de precio iniciales **500 ETH
  virtuales / 100.000 oro** (spot 0,005 ETH/oro). `setMinter`
  tx
  [`0x41f9b69bcf36d65fead3057669056e06ced0cbb35bd5bf45bb5ef7ab2d0043bf`](https://sepolia.basescan.org/tx/0x41f9b69bcf36d65fead3057669056e06ced0cbb35bd5bf45bb5ef7ab2d0043bf),
  bloque **74844544**.
- **Verificado en cadena al activar (v0.184):** owner =
  tesorería `0x86b015FC8c706eb937Aa10Dc54ed2AcB79AfEE77`,
  minter del token = economía V5, reparto 6000/3000/1000 bps
  (60% liquidez / 30% tesorería / 10% fundador
  `0xF7cEA54A46E59bDDBDEC4E915a0F2ED0082a2924`), spot
  0,005 ETH/oro.
- **Conectado al juego en la v0.184:** direcciones en
  `client/src/game/gold-config.ts` + `game/economy.ts`, en
  `GOLD_CONFIG` de `api/gold.js` y en el servidor del Space.
  La tienda lee paquetes y cotización exacta (`packages` +
  `quotePackage`) con **descuento de paquete grande** (110
  con 909 bps paga como 100; 240 con 1667 bps paga como 200;
  al ancla 20 = 0,100020 ETH, 110 = 0,500556, 240 = 1,002366)
  y compra con `buyPackage(paquete, maxCostWei, referidor)`
  (mint al comprador, reparto 60/30/10 y 5% al referidor
  desde tesorería); el servidor acredita verificando
  `PackagePurchased` exacto. **Venta/redención disponible:**
  `sellGold` quema GGOLD y paga ETH real del pool (comisión
  1%, tope 240 oro/día/jugador) y el servidor descuenta el
  saldo al verificar `GoldSold`. **Quema forzada al gastar:**
  ítems/mejoras/upkeep/robo acumulan quema pendiente que el
  jugador firma (`approve` + `burnForItem`/`burnForUpgrade`)
  y no puede seguir gastando con quema pendiente y GGOLD en
  wallet. **Mint acotado:** Fundición (`mintSmeltery`, máx.
  12/día) y oro ganado (`mintEarned`, 25/día/jugador y
  1.000/día global) solo operador con topes en cadena;
  migración 1:1 registrada una vez por el operador
  (`registerMigration`, cap 10.000/jugador y 1.000.000 total)
  y reclamable por el jugador (`claimMigration`) solo hasta
  su derecho. El panel muestra **cobertura real**
  (`coverageBps`: ETH real del contrato frente a supply ×
  spot); retirar liquidez exige timelock de 7 días, máx. 10%
  del balance real y cobertura resultante ≥ 50%.
- `src/GhorzunGoldV5.sol`: token ERC-20 con cap de supply,
  minter con timelock y eventos `GoldMinted`/`GoldBurned` con
  razón. `src/GhorzunGoldEconomyV5.sol`: pool oro/ETH con
  ancla de precio 500 ETH / 100.000 oro, descuento de paquete,
  venta/redención, quema sin doble reducción de la reserva,
  mint de Fundición/ganado/migración acotado y timelocks de
  configuración (2 días) y retirada (7 días).
- Probado: `forge test` en esta carpeta (suite completa con
  V1–V5) y regresiones del servidor en `api/gold.test.js`
  (0 ETH declarando v5:2 acredita 0, V4 legacy con corte y
  conversión sin doble derecho, venta y reclamo acotado).
- Despliegue hecho con `script/DeployV5.s.sol` (token +
  economía + `setMinter`, ver direcciones arriba).

## GhorzunBank — SIN DESPLEGAR (v0.223)

Diseño aprobado por el usuario el 2026-12-22 («y si mejor se
hace un contrato de bank donde el contrato es el que mueve el
oro de los usuarios dentro del juego» + «Sí, haz el contrato
Banco así»): **un solo saldo de oro en cadena custodiado por
el contrato Banco**, sin doble libro oro-en-juego /
GGOLD-en-wallet. Creado, compilado y probado **sin desplegar
ni firmar**; desplegarlo exige vista previa y confirmación
expresa del dueño y saldrá como actualización grande **0.232**.
Hasta entonces Comprar/Vender/Historial siguen sobre la V7.

- `src/GhorzunBank.sol` (solc 0.8.24, optimizador 200):
  código desplegado **21.481 bytes** (límite 24.576),
  bytecode de creación 23.894 bytes.
- **Comprar** `buyPackage`: paquetes **20/110/240** con la
  misma curva flotante y descuentos (110: 909 bps, 240:
  1667 bps), reparto **60/30/10** liquidez/tesorería/
  fundador y 5% al referidor desde tesorería; el oro se
  acredita al saldo del contrato (`goldBalance`), no se
  mintea a la wallet. `maxCostWei` protege del movimiento
  de precio y el exceso se devuelve.
- **Vender** `sellGold`: debita/quema el saldo y paga ETH
  menos **30% a tesorería** (recibes el 70%), topes
  **240/día por jugador y 240/día global**, bruto capado al
  mínimo entre la parte proporcional de la liquidez real y
  el 50% de la curva (anti-wash de la V7). Comprar y vender
  el mismo oro pierde; las wallets de rol no comercian.
- **Gastar** `spendGold`: tienda (hasta **5 ítems por
  firma**), mejoras/nivel 5 y servicios premium debitan el
  saldo con una firma y popup de confirmación en el cliente;
  el gasto quema (baja `totalGoldSupply`), sin approve.
- **Ganar**: Fundición `creditSmeltery` (claim desde **1**,
  topes **12/día jugador y 240 global**) y oro de
  misiones/enemigos `creditEarned` (**15/día jugador, 500
  global**) acreditan al mismo saldo vendible, solo operator
  y con `creditId` idempotente compartido (repetir revierte).
- **Consumo** `debitConsumption`: upkeep nivel 5 y robo
  debitan vía operator en lote (no pueden firmar cada
  minuto), topes duros 30/día jugador y 5.000 global,
  `debitId` idempotente y nunca por encima del saldo.
- **Historial**: eventos en cadena por compra
  (`PackagePurchased`), venta (`GoldSold`), gasto
  (`GoldSpent` con categoría), consumo (`GoldConsumed`),
  ganancia (`EarnedGoldCredited`), fundición
  (`SmelteryGoldCredited`) y migración (`MigrationClaimed`,
  `WalletGoldMigrated`); la pestaña Historial lee **10 por
  página** desde eventos.
- **Migración sin doble gasto**: el oro en juego se registra
  una vez por jugador (`registerMigration` /
  `registerMigrationBatch`, cap 10.000/jugador y cap total
  de snapshot, ventana de 90 días) y se reclama una sola vez
  (`claimMigration`); el GGOLD en wallet se entrega con
  approve + `migrateWalletGold` y queda **bloqueado para
  siempre** en el Banco (sin función de retirada) acreditando
  1:1. Sin entregar el token no hay crédito, y el token
  entregado ya no se puede vender en la economía anterior.
- **Roles y timelocks**: owner/tesorería/fundador/operator
  obligatoriamente distintos, ownership en dos pasos,
  cambios de reparto/wallets/operator/paquetes con timelock
  de 2 días (el reparto solo puede endurecerse a favor de
  liquidez; paquetes con límites duros y chequeo
  anti-arbitraje), retirada de liquidez con timelock de
  7 días, máx. 10% del balance real y cobertura neta
  resultante ≥ 100%, pausas separadas de compra/gasto y de
  venta, y reentrancy guard en las operaciones principales.
- Probado: `forge test --match-contract GhorzunBankTest`
  **18/18** (compra/split/referidor, venta 30/70 y doble
  venta revertida, wash perdedor, topes entre alts, gasto
  hasta 5 ítems, fundición/ganado/consumo idempotentes,
  migración combinada 16 + 66,1 = 82,1 una sola vez, pausas,
  timelocks y roles) + suite Forge completa en verde.
- Despliegue futuro con `script/DeployBank.s.sol` (NO
  ejecutar sin confirmación expresa): vista previa con
  reservas V7 refrescadas de cadena, desplegar sembrando
  liquidez, pausar compra/venta V7, registrar el snapshot
  de oro en juego, pegar la dirección en cliente/servidor/
  docs/constants (`bankActive=true`), regenerar la web y
  redesplegar como 0.232.

## Estado v0.311 (auditoría run-5)

- **Banco V1 ACTIVO** en Base Sepolia:
  `0x05bc28b14225596a0B80205f1A9EcFd1926bB20A` (desde v0.232;
  la nota «SIN DESPLEGAR» de arriba es histórica).
- **GhorzunBankV2 SIN DESPLEGAR**: corrige la pausa que no
  cortaba al operator, pagos push bloqueables y `spendGold`
  sin idempotencia/topes. Script de despliegue:
  `script/DeployBankV2.s.sol` (añadido en v0.311; NO
  ejecutar sin confirmación expresa del dueño). Plan de
  migración en `BANK-V2-MIGRATION.md`. Recompilación limpia
  y tests verificados en v0.311 sin desplegar.
- **Legacy V5**: contrato inmutable cuya venta no comprueba
  la pausa según el informe run-5; el juego ya no ofrece
  rutas V5 nuevas. Pendiente del dueño: verificar on-chain
  pausa/balance/minter de V5/V6/V7 y, si procede, pausar o
  retirar liquidez con su firma. Nada de eso se hizo en
  v0.311 (sin firmas ni despliegues en esta ronda).
