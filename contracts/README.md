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
  (`/api/gold`) lo verifica antes de acreditar el oro, igual
  que hoy verifica la transferencia directa.
- Dueño (quien despliega): pausar compras, cambiar tesorería y
  transferir la propiedad. Sin proxy ni actualizabilidad.

## Estado (v0.146, 2026-12-21)

- Compilado con solc 0.8.24, optimizador 200: bytecode de
  creación 3.817 bytes, desplegado 3.629 bytes.
- Probado: `forge test` en esta carpeta, **12/12** (paquetes y
  precios, reparto 95/5, 1 paquete/día, tope 240/día, reinicio
  al día siguiente, monto exacto, referidor único, pausa,
  dueño, tesorería).
- **No desplegado.** La dirección es configurable: al
  desplegarlo se pega en `contractAddress` de
  `client/src/game/gold-config.ts` y en `GOLD_CONFIG` de
  `api/gold.js`, y la tienda pasa de transferencia directa a
  la tesorería a llamar `buyGold(paquete, referidor)`.

## Vista previa del despliegue (requiere confirmación del dueño)

Desplegar es una firma con la wallet del dueño en Base
Sepolia; no se hace sin su confirmación expresa tras esta
vista previa:

- Red: Base Sepolia (84532), ETH de testnet (faucet).
- Contrato: `GhorzunGoldShop`, constructor con un argumento:
  `treasury = 0x86b015FC8c706eb937Aa10Dc54ed2AcB79AfEE77`.
- Owner: la wallet que despliega.
- Coste: solo el gas de creación (~3,6 KB de bytecode) en ETH
  de testnet, sin valor real.
- Comando (Foundry, con la wallet del dueño):
  `forge script script/Deploy.s.sol --rpc-url https://sepolia.base.org --broadcast`
  añadiendo la cuenta firmante (`--account`/`--ledger` según su
  wallet; nunca pegar una clave privada en el chat).
- Después: pegar la dirección resultante en los dos sitios de
  arriba, redesplegar el juego y probar una compra de 20 de
  oro verificando el evento y el reparto en el explorador.
