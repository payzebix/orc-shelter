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
