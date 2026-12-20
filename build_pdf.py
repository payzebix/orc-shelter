import os
from PIL import Image
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.enums import TA_LEFT, TA_CENTER
from reportlab.lib.colors import HexColor
from reportlab.platypus import (SimpleDocTemplate, Paragraph, Spacer, Image as RLImage,
                                PageBreak, Table, TableStyle, HRFlowable)

BASE = os.path.expanduser("~/workspace/orc-shelter")
OUT = os.path.join(BASE, "Orc-Shelter-10-estilos-de-diseno.pdf")
TMP = os.path.join(BASE, "designs", "jpg")
os.makedirs(TMP, exist_ok=True)

def jpg(n):
    src = os.path.join(BASE, "designs", f"style-{n:02d}.png")
    dst = os.path.join(TMP, f"style-{n:02d}.jpg")
    im = Image.open(src).convert("RGB")
    im.thumbnail((1100, 1100))
    im.save(dst, quality=82)
    return dst

INK = HexColor("#1d1a16"); MUT = HexColor("#5c554b"); ACC = HexColor("#8a5a1e")
title = ParagraphStyle("t", fontName="Helvetica-Bold", fontSize=26, leading=30, textColor=INK, alignment=TA_CENTER)
subtitle = ParagraphStyle("s", fontName="Helvetica", fontSize=12, leading=16, textColor=MUT, alignment=TA_CENTER)
h1 = ParagraphStyle("h1", fontName="Helvetica-Bold", fontSize=17, leading=20, textColor=INK, spaceAfter=4)
h2 = ParagraphStyle("h2", fontName="Helvetica-Bold", fontSize=11, leading=14, textColor=ACC, spaceBefore=8, spaceAfter=2)
body = ParagraphStyle("b", fontName="Helvetica", fontSize=10.5, leading=14.5, textColor=INK)
small = ParagraphStyle("sm", fontName="Helvetica", fontSize=9.5, leading=13, textColor=MUT)

STYLES = [
 (1, "Refugio Clásico HD", "Pixel art HD muy detallado, cueva rocosa iluminada con antorchas, vigas de madera y muros de piedra. UI ámbar y marrón tipo pergamino y madera. Es el estilo más cercano a Fallout Shelter, con la calidad visual del estilo 4 que elegiste para Flomit Island.",
  "Orcos verdes musculosos, proporciones adultas, colmillos y cicatrices leves. Habilidades visibles por oficio: herrero con martillo, cocinero con gorro, chamán con bastón, guerrero con hacha. Stats tipo FUE / AGI / INT / CAR / SUERTE con iconos.",
  "Salas excavadas en roca: forja, cocina, barracones, granja de hongos, foso de entrenamiento, almacén, sala del trono. Fondos con estalactitas, vetas de mineral y antorchas animadas.",
  "Ítems con marco de rareza (común gris, raro azul, épico morado, legendario dorado): hachas, armaduras de cuero, pociones, carne asada, gemas.",
  "Recursos arriba: comida, agua, energía, oro y población. Tienda como tablón de madera con cartas de ítems; mercado como puesto con toldo donde vendes excedentes a caravanas.",
  "Punto fuerte: el más legible y comercial. Riesgo: es el más genérico si no se le da identidad propia."),
 (2, "Grimdark de Guerra", "Pixel art oscuro y crudo: grises, marrones quemados, estandartes de guerra, pinchos y huesos. UI de hierro oscuro con acentos rojos. Ambiente de fortaleza en guerra permanente.",
  "Orcos de batalla con armadura de hierro, cicatrices y pinturas de guerra. Habilidades orientadas a combate: berserker, saqueador, domador de huargos, herrero de guerra, chamán de sangre.",
  "Salas como bastiones: armería, foso de gladiadores, prisión, altar de guerra, criadero de huargos. Fondos de piedra negra con braseros.",
  "Ítems rudos: hachas melladas, escudos con calaveras, trofeos, pociones de furia. Rareza marcada con runas en vez de colores brillantes.",
  "Economía de botín: el oro entra saqueando; la tienda es un intendente de guerra y el mercado un botín repartido tras cada incursión.",
  "Punto fuerte: identidad fuerte, público adulto. Riesgo: puede verse demasiado oscuro en pantallas con brillo bajo."),
 (3, "Retro 8-bit", "Píxel grueso estilo NES, paleta limitada, fondo negro de cueva. UI con marcos de colores primarios y tipografía arcade. Nostalgia pura.",
  "Sprites simples y muy legibles: cada orco es un icono con color de oficio. Habilidades representadas con símbolos grandes (espada, martillo, olla, estrella).",
  "Salas como bloques de color sólido con 2-3 muebles pixelados. Fondos planos con patrón de ladrillo o roca repetido.",
  "Ítems como sprites 16x16 clásicos: espada, escudo, poción, gema, llave. Inventario en cuadrícula arcade.",
  "Tienda y mercado como pantallas de menú retro con cursor parpadeante y precios en monedas doradas grandes.",
  "Punto fuerte: producción de arte baratísima y rápida, rendimiento perfecto. Riesgo: puede sentirse pobre frente a juegos actuales."),
 (4, "Arcano Neón", "Cueva oscura con cristales morados y turquesa brillantes, hongos luminosos y runas. UI violeta con acentos cian que brillan. El refugio es una mina de maná.",
  "Orcos chamanes y brujos con tatuajes brillantes. Habilidades mágicas: invocador, alquimista, vidente, guardián de cristales, además de los oficios clásicos con toque arcano.",
  "Salas con cristales incrustados: laboratorio de alquimia, círculo de invocación, mina de maná, biblioteca de runas. Fondos con brillo ambiental animado.",
  "Ítems mágicos: varas, amuletos, cristales de maná, pociones luminosas, pergaminos. La rareza se nota por la intensidad del brillo.",
  "Economía dual: oro y maná. Tienda arcana con vitrinas brillantes; mercado de cristales con precios que fluctúan según la luna.",
  "Punto fuerte: el más vistoso en capturas y tienda de apps. Riesgo: el brillo constante puede cansar en sesiones largas."),
 (5, "Desierto Chatarrero", "Arena, chatarra oxidada y luz de atardecer entrando por la boca de la cueva. Orcos estilo Mad Max con gafas y armadura de retales. UI naranja óxido.",
  "Orcos saqueadores y mecánicos de chatarra. Habilidades: chatarrero, conductor, francotirador de ballesta, cocinero de raciones, domador de lagartos.",
  "Salas hechas con contenedores y láminas: taller, destilería de agua, garaje de carros de guerra, dormitorios de hamacas. Fondo desértico visible en la entrada.",
  "Ítems de chatarra valiosa: engranajes, bidones, ballestas caseras, máscaras de gas, piezas de motor como moneda premium.",
  "Economía de trueque: agua y chatarra valen más que el oro. Tienda como puesto de carretera; mercado con precios que cambian según tormentas de arena.",
  "Punto fuerte: tema original, poco explotado con orcos. Riesgo: la paleta cálida puede saturar si todo es naranja."),
 (6, "Fortaleza de Hielo", "Cueva congelada azul con nieve, estalactitas de hielo y hogueras cálidas en contraste. Orcos con pieles gruesas. UI celeste escarchada.",
  "Orcos norteños corpulentos con barbas y pieles. Habilidades: cazador de mamuts, pescador de hielo, herrero de escarcha, chamán del invierno, leñador.",
  "Salas talladas en hielo: ahumadero, sauna, almacén frío natural, forja de escarcha, establo de yaks. Fondos con auroras en la entrada.",
  "Ítems invernales: hachas de hielo, capas de piel, pescado ahumado, ámbar, colmillos de mamut como tesoro.",
  "Economía de supervivencia: calor y comida mandan. Tienda como trineo mercante que llega cada cierto tiempo; mercado de pieles y marfil.",
  "Punto fuerte: contraste frío/cálido muy atractivo. Riesgo: tema estacional, puede sentirse limitado a largo plazo."),
 (7, "Pantano Totémico", "Gruta verde y húmeda con cabañas de madera, tótems tallados, enredaderas y luciérnagas. Orcos tribales con pintura corporal y huesos. UI de madera con musgo.",
  "Orcos tribales ágiles. Habilidades: cazador de pantano, herbolario, domador de cocodrilos, tallador de tótems, chamán de espíritus.",
  "Salas de madera sobre pilotes: herbolario, criadero, altar de espíritus, cocina de calderos, puente colgante entre niveles. Fondo con niebla verde.",
  "Ítems naturales: venenos, hierbas raras, máscaras tribales, huevos de cocodrilo, madera sagrada.",
  "Economía de intercambio tribal: favores y ofrendas. Tienda como chamán mercader; mercado de hierbas con demanda por temporada de lluvias.",
  "Punto fuerte: mundo vivo y distinto, mucha personalidad. Riesgo: el verde dominante exige cuidado para que las salas se distingan."),
 (8, "Ingenieros Steampunk", "Latón, tuberías, engranajes y vapor. Orcos y goblins mecánicos con gafas y llaves inglesas. UI de cobre y bronce con remaches.",
  "Orcos ingenieros y goblins ayudantes. Habilidades: mecánico, fogonero, inventor, artillero, relojero. Los goblins serían una segunda raza rápida pero frágil.",
  "Salas industriales: sala de calderas, taller de autómatas, laboratorio de inventos, armería de vapor, ascensor mecánico entre pisos. Fondo con tuberías y manómetros.",
  "Ítems mecánicos: prótesis de latón, autómatas mini, cañones de vapor, engranajes de precisión, núcleos de energía.",
  "Economía industrial: carbón y piezas. Tienda como catálogo de inventos; mercado de patentes donde vendes tus diseños a otros clanes.",
  "Punto fuerte: mezcla orcos + tecnología, muy diferenciada. Riesgo: el arte mecánico detallado es el más caro de producir."),
 (9, "Storybook Suave", "Pixel art suave de cuento ilustrado: paleta pastel cálida, alfombras, faroles y salas acogedoras. UI crema y salvia con esquinas redondeadas. Detallado, sin ser chibi ni infantil.",
  "Orcos amables y expresivos, cocinando y creando. Habilidades domésticas y sociales: panadero, sastre, jardinero, músico, maestro de crías. La felicidad es un stat central.",
  "Salas como hogar: cocina con horno de leña, biblioteca, invernadero de hongos, dormitorios con literas, sala de música. Fondo de cueva cálida con guirnaldas.",
  "Ítems artesanales: pan de hongos, mantas tejidas, instrumentos, semillas raras, muebles decorativos coleccionables.",
  "Economía tranquila: producir y vender artesanías. Tienda como mercadillo acogedor; mercado de trueque con vecinos y eventos de festival.",
  "Punto fuerte: público amplio, sesiones relajadas, ideal para idle. Riesgo: menos atractivo para quien busca guerra y botín."),
 (10, "Minimalista Moderno", "Pixel plano con colores sólidos, fondo oscuro limpio y salas geométricas simples. Orcos como siluetas estilizadas con un color de acento por oficio. UI oscura fina, mucho espacio vacío, pensado para móvil.",
  "Orcos icónicos y ultra legibles a tamaño pequeño. Habilidades con iconos minimalistas y tarjetas de personaje limpias tipo app moderna.",
  "Salas como módulos de color con 1-2 elementos clave. Fondos lisos con degradado sutil; el foco está en la información, no en el decorado.",
  "Ítems como iconos planos con marco de rareza fino. Inventario y tienda con diseño de app premium.",
  "Economía clara y directa: números grandes, gráficos simples. Tienda y mercado como pantallas de comercio modernas con tarjetas y precios destacados.",
  "Punto fuerte: el más rápido de producir y el más claro en móvil. Riesgo: puede sentirse frío o genérico sin buena animación."),
]

story = []
story.append(Spacer(1, 55*mm))
story.append(Paragraph("ORC SHELTER", title))
story.append(Spacer(1, 4*mm))
story.append(Paragraph("Juego de refugio estilo Fallout Shelter con orcos — pixel art", subtitle))
story.append(Spacer(1, 8*mm))
story.append(Paragraph("10 ejemplos de diseño para elegir", ParagraphStyle("s2", parent=subtitle, fontName="Helvetica-Bold", textColor=ACC)))
story.append(Spacer(1, 10*mm))
story.append(Paragraph("Cada propuesta usa la misma composición (corte lateral del refugio con salas apiladas, orcos trabajando, HUD de recursos arriba y menú abajo) para comparar el diseño en igualdad. En cada página: cómo se ve, los orcos y sus habilidades, salas y fondos, ítems, y cómo encajan la economía, la tienda y el mercado. Al final hay una tabla comparativa y mi recomendación. Elige por número y construimos sobre ese estilo.", body))
story.append(PageBreak())

for n, name, visual, orcs, rooms, items, econ, verdict in STYLES:
    story.append(Paragraph(f"{n}. {name}", h1))
    story.append(RLImage(jpg(n), width=170*mm, height=95.6*mm))
    story.append(Paragraph("Cómo se ve", h2)); story.append(Paragraph(visual, body))
    story.append(Paragraph("Orcos y habilidades", h2)); story.append(Paragraph(orcs, body))
    story.append(Paragraph("Salas y fondos", h2)); story.append(Paragraph(rooms, body))
    story.append(Paragraph("Ítems", h2)); story.append(Paragraph(items, body))
    story.append(Paragraph("Economía, tienda y mercado", h2)); story.append(Paragraph(econ, body))
    story.append(Spacer(1, 3*mm)); story.append(HRFlowable(width="100%", color=ACC, thickness=0.6))
    story.append(Paragraph(verdict, small))
    story.append(PageBreak())

story.append(Paragraph("Comparativa rápida", h1))
rows = [["#", "Estilo", "Tono", "Coste de arte", "Ideal para"],
 ["1","Clásico HD","Cálido, comercial","Medio-alto","Lanzamiento seguro"],
 ["2","Grimdark","Oscuro, adulto","Medio-alto","Fans de guerra"],
 ["3","Retro 8-bit","Nostálgico","Bajo","Producción rápida"],
 ["4","Arcano Neón","Mágico, vistoso","Medio","Capturas y tienda"],
 ["5","Desierto Chatarrero","Wasteland","Medio","Tema original"],
 ["6","Fortaleza de Hielo","Frío/cálido","Medio","Evento o temporada"],
 ["7","Pantano Totémico","Tribal, vivo","Medio","Mundo con identidad"],
 ["8","Steampunk","Industrial","Alto","Diferenciación total"],
 ["9","Storybook Suave","Acogedor","Medio","Idle relajado"],
 ["10","Minimalista","Limpio, moderno","Bajo","Claridad en móvil"]]
t = Table(rows, colWidths=[10*mm, 38*mm, 42*mm, 32*mm, 48*mm])
t.setStyle(TableStyle([
    ("FONTNAME", (0,0), (-1,0), "Helvetica-Bold"),
    ("FONTNAME", (0,1), (-1,-1), "Helvetica"),
    ("FONTSIZE", (0,0), (-1,-1), 9.5),
    ("BACKGROUND", (0,0), (-1,0), HexColor("#efe6d8")),
    ("GRID", (0,0), (-1,-1), 0.4, HexColor("#cbbfa8")),
    ("VALIGN", (0,0), (-1,-1), "MIDDLE"),
    ("TOPPADDING", (0,0), (-1,-1), 4), ("BOTTOMPADDING", (0,0), (-1,-1), 4),
]))
story.append(t)
story.append(Paragraph("Mi recomendación", h2))
story.append(Paragraph("El <b>1. Refugio Clásico HD</b> como base, porque es el que mejor se lee en el teléfono y el que más se acerca a la calidad que ya aprobaste en Flomit Island. Si quieres más identidad propia, la mezcla ganadora sería <b>1 + 7</b> (base clásica con toques tribales de pantano) o <b>1 + 4</b> (base clásica con cristales arcanos como recurso premium). Dime el número (o la mezcla) y paso a diseñar el juego completo sobre ese estilo: salas, árbol de habilidades, economía, tienda y mercado.", body))

def footer(canvas, doc):
    canvas.saveState()
    canvas.setFont("Helvetica", 8); canvas.setFillColor(MUT)
    canvas.drawCentredString(A4[0]/2, 12*mm, f"Orc Shelter — 10 ejemplos de diseño · página {doc.page}")
    canvas.restoreState()

SimpleDocTemplate(OUT, pagesize=A4, leftMargin=20*mm, rightMargin=20*mm,
                  topMargin=16*mm, bottomMargin=16*mm,
                  title="Orc Shelter — 10 ejemplos de diseño").build(story, onFirstPage=footer, onLaterPages=footer)
print(OUT, os.path.getsize(OUT))
