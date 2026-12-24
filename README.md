# Ghorzun

Juego de refugio estilo Fallout Shelter con orcos, pixel art neo-retro 16-bit.
Wallet de extensión del navegador (EIP-1193/EIP-6963, sin WalletConnect
ni servidor de terceros; Base Sepolia testnet): conectar la wallet es
obligatorio para jugar y es la identidad del jugador (partida, saldo de
oro y referidos por dirección). Contratos de cobro y distribución en `contracts/` (Base
Sepolia): V1 y V2 desplegados con precios viejos (ya no se
usan para comprar) y GhorzunGoldShopV3 configurable por el
dueño (precios ajustables, paquetes añadibles/editables/
desactivables, reparto y tesorería ajustables) desplegado
en la v0.162 en
[`0xD80756982942C3Ceb1AeF2695Fb561d8e8f1254d`](https://sepolia.basescan.org/address/0xD80756982942C3Ceb1AeF2695Fb561d8e8f1254d)
(bloque 74829256); la tienda de oro lee paquetes y precios
del contrato y cobra con `buyGold` sin límite diario
(paquetes iniciales con descuento: 20 = 0,1, 110 = 0,5,
240 = 1,0 ETH).

**Jugar:** https://orc-shelter.vercel.app (en teléfono, orientación horizontal)

## Demostración de movimientos

**Demo animada:** https://orc-shelter.vercel.app/demo — 7 escenarios con los
sprites reales del juego; cada orco y enemigo lleva su **nombre**, los **ms**
de su tramo en vivo y su **dirección**. Los tiempos salen del motor
(`travelMs`, `enemyArriveMs` en el cliente), no están escritos a mano.

| Movimiento | Nombre | ms | Dirección |
|---|---|---|---|
| Orco entre salas, misma fila (5 columnas) | Brakk / Urzog | 5.263 | → derecha / ← izquierda |
| Orco a otra fila por la escalera derecha | Mokna / Thokk | 12.337 | → · ↓/↑ 800 ms/fila · ← |
| Sala pegada, paso directo | Zarga / Grubnak | 850 | → ← ↓ ↑ |
| Huida a enfermería (x1,6) | Shagra | 2.632 | → derecha |
| Defensor corriendo (/1,8, mín. 900) | Varguk | 2.339 | ← izquierda |
| Patrulla del vigía (ida/búsqueda/vuelta) | Nazgrel | 6.738 / 7.000–12.000 / 6.738 | → · ◎ buscando · ← |
| JEFE NV3 entre salas atacadas | Troll NV3 | 700 (tope 700–2.600) | ← → entre vecinas |
| Cuerpo a cuerpo persiguiendo al JEFE (/1,8) | Bolgash | 1.169 | ← → tras el jefe |

Cada enemigo entrando a una sala de la fila 4, columna 3, sin torre
(ms = (700 + 240·fila + 70·columna + 3.000·nivel de torre) / ritmo, mín. 600;
dirección ↓ escalera y ← hasta la sala):

| Enemigo | Ritmo | ms | Dirección |
|---|---|---|---|
| Incendio | x1,15 | 1.626 | ↓ · ← |
| Arañas de cueva | x1,35 | 1.385 | ↓ · ← |
| Rata de cueva | x1,5 | 1.247 | ↓ · ← |
| Goblin saqueador | x1,3 | 1.438 | ↓ · ← |
| Orco saqueador | x1,1 | 1.700 | ↓ · ← |
| Murciélago gigante | x1,7 | 1.100 | ↓ · ← |
| Troll de las cavernas | x0,8 | 2.338 | ↓ · ← |
| Escorpión de cristal | x1,25 | 1.496 | ↓ · ← |
| Babosa ácida | x0,75 | 2.493 | ↓ · ← |
| Espectro de la mina | x1,6 | 1.169 | ↓ · ← |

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
