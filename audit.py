import json, math, os
C = json.load(open(os.path.expanduser("~/workspace/orc-shelter/constants.json")))
rooms = C["rooms"]

def prod(room, level, stat_avg=5, workers=2):
    r = rooms[room]
    if not r["prod"]: return 0.0
    return r["base"] * (C["upgrade_prod_mult"] ** (level - 1)) * workers * (0.5 + 0.05 * stat_avg)

print("== AUDITORIA DE ECONOMIA — Orc Shelter retro 8-bit ==")
# 1. Balance inicial: 6 orcos, cocina+destileria+generador nivel 1, 2 trabajadores c/u
for res, room in [("comida","cocina"),("agua","destileria"),("energia","generador")]:
    p = prod(room, 1)
    cons = C["consumption_per_orc_min"][res] * 6 if res in C["consumption_per_orc_min"] else C["energy_use_per_room_level_min"] * 3
    print(f"{res}: produce {p:.2f}/min, consume {cons:.2f}/min, neto {p-cons:+.2f}/min")
# 2. Escalado: produccion vs consumo a 20 y 40 orcos con salas nivel 3 y 5
for orcos, lvl, nrooms in [(20,3,1),(40,5,2)]:
    p = prod("cocina", lvl, stat_avg=7, workers=3) * nrooms
    cons = C["consumption_per_orc_min"]["comida"] * orcos
    print(f"{orcos} orcos, {nrooms} cocinas nv{lvl}: comida {p:.1f}/min vs consumo {cons:.1f}/min, excedente {(p/cons-1)*100:.0f}% -> {'OK' if p>cons else 'DEFICIT'}")
# 3. Ritmo de construccion: oro inicial y coste de primeras salas
oro = C["starting"]["oro"]; built = 3
for room in ["granja","dormitorio","forja","taller","radio"]:
    cost = round(rooms[room]["cost"] * C["build_cost_growth_per_room"] ** built)
    print(f"construir {room}: {cost} oro (oro inicial {oro})")
    built += 1
# 4. Ingreso de oro vs tienda
ingreso = prod("forja",1) + prod("taller",1)
print(f"ingreso oro forja+taller nv1: {ingreso:.2f}/min -> hacha de hierro (150) en {150/ingreso:.0f} min")
ingreso3 = prod("forja",3,7,3) + prod("taller",3,7,3)
print(f"ingreso oro nv3: {ingreso3:.2f}/min -> caja sorpresa (300) en {300/ingreso3:.0f} min")
# 5. Tablas completas hasta maximo
for room, r in rooms.items():
    costs = [round(r["cost"] * C["upgrade_cost_mult"] ** (l-1)) for l in range(1, C["room_max_level"]+1)]
    assert all(c > 0 for c in costs) and len(costs) == C["room_max_level"]
print(f"tablas de coste completas: {len(rooms)} salas x {C['room_max_level']} niveles, sin huecos")
xp = [round(60 * l ** 1.6) for l in range(1, C["orc_max_level"]+1)]
assert all(xp[i] < xp[i+1] for i in range(len(xp)-1))
print(f"curva XP orco completa hasta nivel {C['orc_max_level']}: nv1={xp[0]} nv10={xp[9]} nv25={xp[24]} nv50={xp[49]}")
# 6. Mercado: vender excedente no rompe la tienda (arbitraje)
for res, price in C["market_sell"].items():
    buy = C["shop"].get(f"caja_{res}", {}).get("precio", None)
    if buy:
        unit_buy = buy / 50
        max_sell = price * (1 + C["market_fluctuation"])
        print(f"mercado {res}: compra {unit_buy:.2f}/u, venta max {max_sell:.2f}/u -> {'ARBITRAJE!' if max_sell > unit_buy else 'sin arbitraje'}")
# 7. Offline
print(f"offline: {C['offline_cap_hours']}h al {int(C['offline_rate']*100)}% de produccion")
