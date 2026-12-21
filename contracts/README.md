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
