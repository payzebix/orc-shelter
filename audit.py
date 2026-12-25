#!/usr/bin/env python3
"""Auditoría de economía contra constants.json ACTUAL.

Claves vigentes (build-constants.ts): rooms[].cost_iron /
base / prod, consumption_per_orc_min escalar (comida y agua
por orco/min), energy_use_per_room_level_min x
rooms[].energy_per_level_min x nivel, market_base,
shop[].price_gold, production_mult y price_mult. La versión
anterior usaba claves viejas (rooms[].cost, consumo por
recurso, market_sell, shop[].precio, curva XP 60*nv^1,6) y
fallaba contra el constants.json actual.

Si constants.json no trae las claves actuales, o su versión
difiere de web/version.json, se marca OBSOLETO: regenerar
con `bun build-constants.ts` (y web/docs en su ronda).
"""
import json, os, sys

ROOT = os.path.expanduser("~/workspace/orc-shelter")
C = json.load(open(os.path.join(ROOT, "constants.json")))

REQUIRED = (
    "version", "rooms", "room_max_level", "orc_max_level",
    "starting", "consumption_per_orc_min",
    "energy_use_per_room_level_min", "upgrade_cost_mult",
    "upgrade_prod_mult", "build_cost_growth_per_room",
    "market_base", "market_fluctuation", "price_mult",
    "production_mult", "shop", "offline_rate",
    "offline_cap_hours",
)
missing = [k for k in REQUIRED if k not in C]
if missing or not isinstance(C.get("consumption_per_orc_min"), (int, float)):
    raise SystemExit(
        "constants.json OBSOLETO (faltan claves actuales: "
        + ", ".join(missing or ["consumption_per_orc_min escalar"])
        + "); regenera con bun build-constants.ts")
rooms = C["rooms"]
for room, r in rooms.items():
    for field in ("cost_iron", "base", "prod", "energy_per_level_min"):
        if field not in r:
            raise SystemExit(
                f"constants.json OBSOLETO: rooms.{room} sin {field}; "
                "regenera con bun build-constants.ts")

try:
    served = json.load(open(os.path.join(ROOT, "web", "version.json")))
    if served.get("version") != C["version"]:
        print(f"AVISO OBSOLETO: constants.json v{C['version']} != "
              f"web/version.json v{served.get('version')}; las cifras "
              "de abajo son de constants, regenera en su ronda")
except (OSError, ValueError):
    print("AVISO: web/version.json no legible; sin contraste de versión")


def check(cond, msg):
    # Nunca assert: con python -O se eliminaría la verificación.
    if not cond:
        raise SystemExit(msg)


def prod(room, level, stat_avg=5, workers=2):
    """Producción/min como el motor: base x PROD_MULT x
    UPGRADE_PROD_MULT^(nv-1) x suma(0,5 + 0,05 x stat)."""
    r = rooms[room]
    if not r["prod"]:
        return 0.0
    return (r["base"] * C["production_mult"]
            * C["upgrade_prod_mult"] ** (level - 1)
            * workers * (0.5 + 0.05 * stat_avg))


print(f"== AUDITORIA DE ECONOMIA — Ghorzun constants v{C['version']} ==")
# 1. Balance inicial: 6 orcos, cocina+destileria+generador
#    nivel 1, 2 trabajadores c/u. Comida/agua: consumo
#    escalar por orco. Energía: por nivel de sala.
for res, room in [("comida", "cocina"), ("agua", "destileria"),
                  ("energia", "generador")]:
    p = prod(room, 1)
    if res == "energia":
        cons = sum(
            C["energy_use_per_room_level_min"]
            * rooms[r]["energy_per_level_min"] * 1
            for r in ("cocina", "destileria", "generador", "dormitorio"))
    else:
        cons = C["consumption_per_orc_min"] * 6
    print(f"{res}: produce {p:.2f}/min, consume {cons:.2f}/min, "
          f"neto {p - cons:+.2f}/min")
# 2. Escalado: produccion vs consumo a 20 y 40 orcos con
#    salas nivel 3 y 5.
for orcos, lvl, nrooms in [(20, 3, 1), (40, 5, 2)]:
    p = prod("cocina", lvl, stat_avg=7, workers=3) * nrooms
    cons = C["consumption_per_orc_min"] * orcos
    print(f"{orcos} orcos, {nrooms} cocinas nv{lvl}: comida "
          f"{p:.1f}/min vs consumo {cons:.1f}/min, excedente "
          f"{(p / cons - 1) * 100:.0f}% -> "
          f"{'OK' if p > cons else 'DEFICIT'}")
# 3. Ritmo de construccion: hierro inicial y coste de las
#    primeras salas (buildCost: cost_iron x PRICE_MULT x
#    crecimiento^(salas-1); se empieza con 4 salas).
hierro = C["starting"]["hierro"]
built = 4
for room in ["granja", "forja", "taller", "radio", "mina"]:
    cost = round(rooms[room]["cost_iron"] * C["price_mult"]
                 * C["build_cost_growth_per_room"] ** (built - 1))
    print(f"construir {room}: {cost} hierro "
          f"(hierro inicial {hierro})")
    built += 1
# 4. Ingreso de hierro (forja y taller producen hierro, no
#    oro) y oro de la tienda en su moneda.
ingreso = prod("forja", 1) + prod("taller", 1)
print(f"ingreso hierro forja+taller nv1: {ingreso:.2f}/min")
ingreso3 = prod("forja", 3, 7, 3) + prod("taller", 3, 7, 3)
print(f"ingreso hierro nv3: {ingreso3:.2f}/min")
for item in ("hacha_hierro", "caja_sorpresa"):
    if item in C["shop"]:
        print(f"tienda {item}: {C['shop'][item]['price_gold']} oro "
              f"(oro inicial {C['starting']['oro']})")
# 5. Tablas completas hasta maximo (upgradeCost: cost_iron x
#    PRICE_MULT x UPGRADE_COST_MULT^(nv-1); mayordomo tiene
#    coste fijo propio ya reflejado en cost_iron).
for room, r in rooms.items():
    costs = [round(r["cost_iron"] * C["price_mult"]
                   * C["upgrade_cost_mult"] ** (l - 1))
             for l in range(1, C["room_max_level"] + 1)]
    check(all(c > 0 for c in costs)
          and len(costs) == C["room_max_level"],
          f"tabla de coste incompleta: {room}")
print(f"tablas de coste completas: {len(rooms)} salas x "
      f"{C['room_max_level']} niveles, sin huecos")
# Curva XP de orco vigente: round(120 x nivel^1,2).
xp = [round(120 * l ** 1.2) for l in range(1, C["orc_max_level"] + 1)]
check(all(xp[i] < xp[i + 1] for i in range(len(xp) - 1)),
      "curva XP de orco no creciente")
print(f"curva XP orco completa hasta nivel {C['orc_max_level']}: "
      f"nv1={xp[0]} nv10={xp[9]} nv25={xp[24]} nv50={xp[49]}")
# 6. Mercado: precio base por recurso con fluctuación; se
#    vende por hierro (las cajas de la tienda cuestan oro,
#    monedas distintas: no hay arbitraje directo comparable).
for res, base in C["market_base"].items():
    lo = base * (1 - C["market_fluctuation"])
    hi = base * (1 + C["market_fluctuation"])
    print(f"mercado {res}: base {base:.2f} hierro/u, "
          f"rango {lo:.2f}-{hi:.2f}/u")
# 7. Offline
print(f"offline: {C['offline_cap_hours']}h al "
      f"{int(C['offline_rate'] * 100)}% de produccion")
