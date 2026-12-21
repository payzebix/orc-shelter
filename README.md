# Ghorzun

Juego de refugio estilo Fallout Shelter con orcos, pixel art neo-retro 16-bit.
Wallet de extensión del navegador (EIP-1193/EIP-6963, sin WalletConnect
ni servidor de terceros; Base Sepolia testnet): conectar la wallet es
obligatorio para jugar y es la identidad del jugador (partida, saldo de
oro y referidos por dirección). Contrato de cobro y distribución
GhorzunGoldShop en `contracts/`, desplegado en Base Sepolia
en `0x515F37Ba5e65E43b61201998B7EBbc279d0f0A06` (v0.147; la tienda de oro cobra por el contrato
y reparte el 5% de referidos en la misma transacción).

**Jugar:** https://orc-shelter.vercel.app (en teléfono, orientación horizontal)

## Qué es

Gestiona una colonia subterránea de orcos en corte transversal: excava salas,
asigna orcos con habilidades distintas (FUE/AGI/INT/CAR/SUE, nivel 1-50),
produce comida, agua, energía y oro, compra equipo en la tienda, vende
excedentes en el mercado con precios fluctuantes, defiende el refugio de
incidentes y completa objetivos. Partida guardada en el navegador con
ganancias offline.

- 12 salas nivel 1-5: cocina, alquimia, generador, granja de hongos, forja,
  taller, dormitorio, entrenamiento, biblioteca, enfermería, radio, almacén.
- Economía auditada por simulación (`audit.py` sobre `constants.json`):
  balance inicial justo pero positivo, sin arbitraje tienda/mercado.

## Estructura

- `web/index.html` + `web/docs.html` — build estático autocontenido (lo que sirve Vercel).
- `web-src/` — código fuente del cliente (React + canvas).
- `build-web.ts` — regenera `web/index.html` desde `web-src/` con bun.
- `constants.json` — constantes de economía (única fuente de verdad).
- `DESIGN.md` — diseño, economía y auditoría.
- `audit.py` — auditoría de balance.
