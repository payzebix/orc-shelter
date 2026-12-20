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
- Objetivos/misiones con recompensa de oro; ganancias offline 8h al 50%.

## Economía (constants.json = única fuente de verdad)
- Recursos: comida, agua, energía, oro, minerales. Consumo 0.30 comida y agua por
  orco/min; energía 0.35 por nivel de sala/min solo si la sala tiene al menos un
  orco asignado: una sala vacía consume 0 (`empty_room_energy_use: 0`). El cupo
  del dormitorio y el almacenamiento del almacén son estructurales y se
  mantienen aunque estén vacíos.
- Producción base/min por trabajador (stat 5): cocina/destilería 1.3, granja 0.9,
  generador 1.0, forja 0.9 oro, taller 0.7 oro, mina 1.0 minerales (FUE, coste
  base 250, energía 2; almacenamiento de minerales 200, +200 por almacén). Con un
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
- Tablas completas sin huecos: 13 salas x 5 niveles; XP de orco hasta nivel 50.
- Corregido tras la primera auditoría: producción inicial era ~12x el consumo y el
  mercado permitía arbitraje (venta 1.62 > compra 1.20). Ambos cerrados.
