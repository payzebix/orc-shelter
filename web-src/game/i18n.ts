// Ghorzun — idiomas (English por defecto, Español disponible).
// Diccionario único para TODA la interfaz: HUD, botones, salas,
// modales, objetivos, tienda, mercado, aviso de girar el teléfono y
// los textos que genera el motor (toasts, registro, avisos de
// demolición), que se traducen por patrones sin tocar la lógica.

import {
  DAILY_MISSIONS, OBJECTIVES, RESOURCE_NAMES, ROOMS, SHOP, STAT_NAMES, WEEKLY_MISSIONS,
  type EnemyType, type IncidentType, type Resource, type RoomType, type Stat,
} from "./engine";

export type Lang = "en" | "es";

export interface Settings {
  lang: Lang;
  music: number; // 0-100
  sfx: number; // 0-100
  ambience: number; // 0-100
  muted: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  lang: "en",
  music: 55,
  sfx: 80,
  ambience: 60,
  muted: false,
};

const SETTINGS_KEY = "orc-shelter-settings-v1";

export function loadSettings(): { settings: Settings; stored: boolean } {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Settings>;
      return {
        stored: true,
        settings: {
          lang: parsed.lang === "es" ? "es" : "en",
          music: clampVol(parsed.music, DEFAULT_SETTINGS.music),
          sfx: clampVol(parsed.sfx, DEFAULT_SETTINGS.sfx),
          ambience: clampVol(parsed.ambience, DEFAULT_SETTINGS.ambience),
          muted: parsed.muted === true,
        },
      };
    }
  } catch {
    // Sin almacenamiento: ajustes por defecto (inglés).
  }
  return { settings: { ...DEFAULT_SETTINGS }, stored: false };
}

export function saveSettings(settings: Settings) {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // La copia en la partida guardada sigue persistiendo.
  }
}

function clampVol(v: unknown, fallback: number): number {
  return typeof v === "number" && Number.isFinite(v)
    ? Math.max(0, Math.min(100, Math.round(v)))
    : fallback;
}

// ------------------------------------------------------------ textos UI

const STR: Record<Lang, Record<string, string>> = {
  en: {
    loading: "LOADING GHORZUN…",
    loadError: "COULD NOT LOAD THE SAVE",
    retry: "RETRY",
    newGameToast: "New game: 6 orcs, 600 gold. Dig and build!",
    rockOnly: "Only rock there. Tap a built room.",
    backToWork: "Back to work!",
    pausedToast: "Paused. The tribe rests.",
    noRock: "No rock left to dig.",
    resetToast: "New game. The tribe digs again.",
    tribeAria: "The tribe, level {level}. View orcs",
    population: "Population",
    happiness: "Happiness",
    noRoomBadge: "{n} NO ROOM",
    allDone: "ALL DONE!",
    claimBadge: "CLAIM! x{n}",
    objectiveAria: "Objective: {text}",
    objectivesDoneAria: "All objectives complete",
    resume: "Resume the game",
    pause: "Pause the game",
    settings: "Settings",
    mute: "Mute all sound",
    unmute: "Unmute sound",
    incidentBanner: "{incident} IN {room} — THE ROOM'S ORCS DEFEND",
    incidentRoomHit: "{incident} IN {room} — NO DEFENDERS: THE ROOM IS TAKING DAMAGE",
    aRoom: "A ROOM",
    assignPrompt: "TAP A ROOM TO ASSIGN {name}",
    cancel: "CANCEL",
    sectionsAria: "Game sections",
    navBuild: "Build",
    navOrcs: "Orcs",
    navTrain: "Train",
    navQuests: "Quests",
    navShop: "Shop",
    navMarket: "Market",
    navNews: "News",
    currentObjectiveAria: "Current objective: {text}",
    whileAway: "WHILE YOU WERE AWAY",
    awayWork: "{time} of work at 50%",
    workBtn: "GET TO WORK!",
    rotateAria: "Rotate your phone to landscape to play",
    rotateTitle: "ROTATE YOUR PHONE",
    rotateBody: "Ghorzun plays in landscape.",
    rotateBtn: "PLAY IN LANDSCAPE",
    rotateHint: "",
    closePanel: "Close panel",
    close: "Close",
    digRoom: "DIG A ROOM",
    roomFallback: "ROOM",
    orcFallback: "ORC",
    tribe: "THE TRIBE",
    shop: "SHOP",
    market: "MARKET",
    questsTitle: "QUESTS / OBJECTIVES",
    training: "TRAINING",
    settingsTitle: "SETTINGS",
    goldAvailable: "Gold available: {gold}. Each new room makes the next one pricier.",
    buildBtn: "BUILD",
    buildAria: "Build {room} for {cost} gold",
    orcCardAria: "View {name}'s card",
    levelShort: "LV",
    noRoom: "No room",
    unexcavatedRock: "Unexcavated rock.",
    levelOf: "LEVEL {level}/5",
    sellAtMarket: "· sell them at the market",
    noOrcsNoEnergy: "No orcs: uses 0 energy",
    consumesEnergy: "Uses {n} energy/min",
    capPlus: "Capacity +{n} orcs",
    storagePlus: "Storage +{n}",
    recruitSignal: "Recruitment signal",
    noCap: "(no capacity)",
    upgradeMax: "MAX LEVEL",
    upgradeTo: "UPGRADE TO LV {level}",
    upgradeAria: "Upgrade {room} to level {level} for {cost} gold",
    maxLevelAria: "Room at max level",
    prodUpgrade: "Production x1.4 on upgrade",
    demolishBtn: "DEMOLISH · RECOVER",
    demolishAria: "Demolish {room} and recover {refund} gold, 75% of what was invested",
    demolishConfirmAria: "Confirm demolishing {room}",
    demolishQ: "DEMOLISH {room} LV {level}?",
    investedLine: "Invested in this room:",
    goldAmount: "{n} gold",
    recoverLine: "You recover 75%:",
    cellRockAgain: "The cell will turn back into diggable rock",
    workerFreedOne: " and the orc working here will be left without a room.",
    workersFreedMany: " and the {n} orcs working here will be left without a room.",
    yesDemolish: "YES, DEMOLISH",
    yesDemolishAria: "Yes, demolish {room} and recover {refund} gold",
    working: "WORKING ({n}/{max})",
    nobodyWorking: "Nobody works here. Assign orcs:",
    remove: "REMOVE",
    removeFromAria: "Remove {name} from {room}",
    idleOrcs: "ORCS WITHOUT A ROOM",
    assign: "ASSIGN",
    assignAria: "Assign {name} to {room}",
    allAssigned:
      "Every orc has a room. Tap an orc in the shelter and press “Assign to a room” to move it here.",
    orcGone: "That orc is gone.",
    noRoomUpper: "NO ROOM",
    levelWord: "LEVEL",
    health: "Health",
    assignToRoom: "ASSIGN TO A ROOM",
    removeFromRoomAria: "Remove {name} from its room",
    potionAria: "Use a health potion on {name}, you have {n}",
    gearInBag: "GEAR IN INVENTORY",
    equip: "EQUIP",
    equipAria: "Equip {item} on {name}",
    moveTo: "MOVE TO…",
    tribeSummary:
      "{n} of {cap} orcs · average happiness {happiness}%. Recruit more with the radio and dormitories.",
    goldLabel: "Gold:",
    inventory: "Inventory:",
    buy: "BUY",
    buyAria: "Buy {item} for {price} gold",
    shopHint: "Gear and potions are used from each orc's card.",
    marketIntro:
      "Sell your surplus. Prices fluctuate every hour (new ones in ~{min} min). Gold:",
    unitsShort: "U.",
    priceLine: "Price:",
    goldPerUnit: "{price} gold/u",
    rising: "▲ rising",
    falling: "▼ falling",
    sellAll: "ALL ({n})",
    sellQty: "SELL {n}",
    sellAria: "Sell {qty} {resource} for {gold} gold",
    goldUpper: "GOLD",
    rewardLine: "reward {n} gold",
    claimBtn: "CLAIM",
    claimAria: "Claim {n} gold for: {text}",
    trainingIntro:
      "Send an orc to train: gold is charged up front, the orc stays locked for 1 hour, then rolls by room level (STR / Agility / Efficiency).",
    trainingNone:
      "There is no Training room yet. Build it, then send orcs: gold is charged up front, each orc stays locked 1 hour and rolls by room level: Strength, Agility or Efficiency.",
    buildTraining: "BUILD TRAINING",
    noRockDig: "NO ROCK LEFT TO DIG",
    buildTrainingAria: "Build the Training room for {cost} gold",
    missingGold: "You need {n} more gold.",
    warriorsBy: "WARRIORS BY STR",
    settingsPaused: "The tribe is paused.",
    settingsWorking: "The tribe is working.",
    audioTitle: "AUDIO",
    musicVol: "Music",
    sfxVol: "Sound effects",
    ambienceVol: "Ambience",
    masterMute: "Mute everything",
    language: "Language",
    docsBtn: "GAME GUIDE (/DOCS)",
    docsHint: "Rooms, items, enemies, training tables and strategy: the full guide opens in a new tab.",
    perfLine: "PERFORMANCE: {fps} · CANVAS {w}×{h} · DPR {dpr} · QUALITY {quality}",
    noMotion: "NO MOTION",
    tribeLog: "TRIBE LOG",
    resetGame: "RESET GAME",
    resetConfirmQ: "DELETE THE SAVE AND START OVER?",
    yesReset: "YES, RESET",
    shelterAria: "Orc shelter",
    orcAria: "Orc {name}, level {level}, in {room}",
    aRoomLower: "a room",
    digCellAria: "Dig a room at row {row}, column {col}",
    roomCellAria: "{room} level {level}, {workers} of {max} orcs",
    noEnergySuffix: ", no energy",
    incidentSuffix: ", incident in progress",
    noEnergyBadge: "NO ENERGY",
    noOrcsBadge: "NO ORCS",
    spriteAlt: "{name}'s sprite",
    candidatesTitle: "CANDIDATES ({n}/{max})",
    candidatesHint:
      "They picked up the signal and are waiting. Accept them before their time runs out or they will leave.",
    noCandidates: "No candidates waiting yet. Keep orcs on the radio to attract them.",
    candidateExpires: "Leaves in {time}",
    accept: "ACCEPT",
    reject: "REJECT",
    acceptAria: "Accept {name} into the tribe",
    rejectAria: "Reject candidate {name}",
    candidateBadge: "{n} CANDIDATE",
    candidatesBadge: "{n} CANDIDATES",
    tabDaily: "DAILY",
    tabWeekly: "WEEKLY",
    tabUnique: "ONE-TIME",
    dailyReset: "New daily quests at 00:00 UTC (in {time})",
    weeklyReset: "New weekly quests Monday 00:00 UTC (in {time})",
    uniqueHint: "One-time quests: they never reset.",
    kitchenWater: "Uses {n} water/min (level {level})",
    kitchenNoWater: "NO WATER: producing at half rate",
    kitchenWaterBadge: "KITCHEN: NO WATER",
    forgeNeedsMine: "REQUIRES A MINE to produce gold",
    forgeNoMinerals: "NO MINERALS: forge stopped",
    forgeMineralsUse: "Uses {n} minerals/min + energy",
    forgeMineBadge: "FORGE: NEEDS MINE",
    forgeMineralsBadge: "FORGE: NO MINERALS",
    lightsOff: "Lights off: nobody works here",
    pauseBtn: "PAUSE GAME",
    resumeBtn: "RESUME GAME",
    trainTableTitle: "HOURLY ROLL · LV {level}",
    trainCostLine: "Cost: {cost} gold per orc per completed hour (cap 20 per stat).",
    trainNoGoldWarn: "Not enough gold: no upgrade this hour until you earn {cost} gold.",
    trainNextRoll: "Next roll in {time}",
    trainWorkerLine: "{name} · next roll in {time}",
    effBonus: "Efficiency: +{n}% production in any room",
    offlineTrained: "Training / study while away:",
    profile: "PLAYER PROFILE",
    profileAria: "Player profile, level {level}",
    chiefFallback: "Chief of the tribe",
    username: "Username",
    usernamePlaceholder: "Your name, chief",
    saveName: "SAVE NAME",
    saveNameAria: "Save username",
    nameSaved: "Name saved, chief.",
    shelterLevel: "Shelter level",
    roomsBuilt: "Rooms built",
    recruited: "Orcs recruited",
    enemiesDefeated: "Enemies defeated",
    objectivesDone: "Objectives completed",
    goldProduced: "Gold produced",
    mineralsExtracted: "Minerals extracted",
    playTime: "Time in the shelter",
    strongestOrc: "Strongest orc",
    candidatesWaiting: "Candidates waiting",
    viewTribe: "VIEW THE TRIBE",
    privyTitle: "PRIVY WALLET · BASE SEPOLIA",
    privyConnect: "CONNECT WALLET",
    privyConnecting: "CONNECTING…",
    privyDisconnect: "DISCONNECT",
    privyNotConfigured: "Privy: pending setup",
    privyNotConfiguredHint: "The wallet is ready but not switched on yet: it needs the App ID from the Privy dashboard. The game plays the same without it.",
    privyHint: "Sign in with your email only (no Google needed): we send you a one-time code here in the game, and Privy creates your embedded wallet on Base Sepolia testnet. No minting, no transactions, and the game economy is untouched.",
    privyEmailLabel: "EMAIL",
    privyEmailPlaceholder: "you@example.com",
    privySendCode: "SEND CODE",
    privySendingCode: "SENDING…",
    privyCodeLabel: "CODE FROM YOUR EMAIL",
    privyCodePlaceholder: "6-digit code",
    privyCodeSent: "Code sent to {email}. Check your inbox (and spam) and type it here.",
    privyVerify: "VERIFY AND CONNECT",
    privyVerifying: "VERIFYING…",
    privyResendCode: "RESEND CODE",
    privyChangeEmail: "USE ANOTHER EMAIL",
    privyInvalidEmail: "Type a valid email address first.",
    privyInvalidCode: "Type the 6-digit code from your email.",
    privyConnected: "Wallet connected",
    privyNetwork: "Network",
    privyLinked: "Save and username linked to this wallet.",
    privyError: "Privy could not connect. Detail:",
    privyErrorCancelled: "Login cancelled. Try again with your email.",
    privyConnectedToast: "Privy wallet connected (Base Sepolia).",
    privyDisconnectedToast: "Privy disconnected.",
    dayShort: "d",
    hourShort: "h",
    minShort: "min",
    trainStart: "TRAIN",
    studyStart: "STUDY",
    trainStartAria: "Send {name} to train for 1 hour, paying {cost} gold up front. Locked until it ends.",
    studyStartAria: "Send {name} to study for 1 hour, paying {cost} gold up front. Locked until it ends.",
    trainLockedBadge: "LOCKED · {time}",
    trainLockedLine: "{name} · locked, finishes in {time}",
    trainIdleLine: "{name} · free, send them again to train another hour",
    trainCostLine2: "Paid up front when you send an orc: {cost} gold per orc. Locked for 1 hour; another hour means sending (and paying) again. Cap 20 per stat.",
    trainNoGoldWarn2: "Not enough gold: sending an orc costs {cost} gold up front.",
    assignTrainHint: "Assigning here charges {cost} gold up front and locks the orc for 1 hour.",
    incidentArriving: "{incident} IS COMING TO {room} — GET READY",
    qualityHigh: "HIGH",
    qualityMedium: "MEDIUM",
    qualityLow: "LOW",
    forgeMineralsUse2: "Uses {n} minerals/min ({per}/orc at lv {level}) + energy",
    newsTitle: "NEWS",
    newsIntro: "Every update, with its release date and time.",
    banish: "BANISH",
    banishAria: "Banish {name} from the shelter forever",
    banishQ: "BANISH {name}?",
    banishBody: "{name} will leave the shelter forever and free up capacity. Their gear returns to your inventory. This cannot be undone.",
    banishLocked: "Locked training: cannot banish until the hour ends.",
    yesBanish: "YES, BANISH",
    offlineSlept: "You were away more than 3 hours: production stopped at 3 h and every orc went to sleep. They are unassigned now — send them back to work!",
    offlineCapNote: "Offline production: max 3 h at 50%.",
    digLevelReq: "Digging the next room requires user level {req} (you are level {level}).",
    digLevelOk: "User level {level} · next room requires level {req}.",
    digLockedBtn: "LEVEL {req}",
    roomHp: "Room health {hp}/{max}",
    roomRuined: "RUINED",
    roomRuinedDesc: "Ruined by an enemy: it produces nothing and cannot be used until you rebuild it.",
    rebuildBtn: "REBUILD",
    rebuildAria: "Rebuild {room} for {cost} gold",
    repairBtn: "REPAIR",
    repairAria: "Repair {room} to full health for {cost} gold",
    candidatesFull: "Waiting list full ({max}/{max}): the radio will not attract more candidates until you accept, reject or one leaves.",
    radioFull: "Waiting list full: no new candidates until one leaves.",
  },
  es: {
    loading: "CARGANDO GHORZUN…",
    loadError: "NO SE PUDO CARGAR LA PARTIDA",
    retry: "REINTENTAR",
    newGameToast: "Nueva partida: 6 orcos, 600 de oro. ¡Excava y construye!",
    rockOnly: "Ahí solo hay roca. Toca una sala construida.",
    backToWork: "¡A trabajar!",
    pausedToast: "Pausa. La tribu descansa.",
    noRock: "No queda roca por excavar.",
    resetToast: "Partida nueva. La tribu vuelve a excavar.",
    tribeAria: "La tribu, nivel {level}. Ver orcos",
    population: "Población",
    happiness: "Felicidad",
    noRoomBadge: "{n} SIN SALA",
    allDone: "¡TODO HECHO!",
    claimBadge: "¡RECLAMAR! x{n}",
    objectiveAria: "Objetivo: {text}",
    objectivesDoneAria: "Todos los objetivos completados",
    resume: "Reanudar el juego",
    pause: "Pausar el juego",
    settings: "Configuración",
    mute: "Silenciar todo el sonido",
    unmute: "Activar el sonido",
    incidentBanner: "{incident} EN {room} — LOS ORCOS DE LA SALA DEFIENDEN",
    incidentRoomHit: "{incident} EN {room} — SIN DEFENSORES: LA SALA RECIBE DANO",
    aRoom: "UNA SALA",
    assignPrompt: "TOCA UNA SALA PARA ASIGNAR A {name}",
    cancel: "CANCELAR",
    sectionsAria: "Secciones del juego",
    navBuild: "Construir",
    navOrcs: "Orcos",
    navTrain: "Entrena",
    navQuests: "Misiones",
    navShop: "Tienda",
    navMarket: "Mercado",
    navNews: "Anuncios",
    currentObjectiveAria: "Objetivo actual: {text}",
    whileAway: "MIENTRAS NO ESTABAS",
    awayWork: "{time} de trabajo al 50%",
    workBtn: "¡A TRABAJAR!",
    rotateAria: "Gira tu teléfono a horizontal para jugar",
    rotateTitle: "GIRA TU TELEFONO",
    rotateBody: "Ghorzun se juega en horizontal.",
    rotateBtn: "JUGAR EN HORIZONTAL",
    rotateHint: "",
    closePanel: "Cerrar panel",
    close: "Cerrar",
    digRoom: "EXCAVAR SALA",
    roomFallback: "SALA",
    orcFallback: "ORCO",
    tribe: "LA TRIBU",
    shop: "TIENDA",
    market: "MERCADO",
    questsTitle: "MISIONES / OBJETIVOS",
    training: "ENTRENAMIENTO",
    settingsTitle: "CONFIGURACION",
    goldAvailable: "Oro disponible: {gold}. Cada sala nueva encarece la siguiente.",
    buildBtn: "CONSTRUIR",
    buildAria: "Construir {room} por {cost} de oro",
    orcCardAria: "Ver tarjeta de {name}",
    levelShort: "NV",
    noRoom: "Sin sala",
    unexcavatedRock: "Roca sin excavar.",
    levelOf: "NIVEL {level}/5",
    sellAtMarket: "· véndelos en el mercado",
    noOrcsNoEnergy: "Sin orcos: consume 0 energía",
    consumesEnergy: "Consume {n} energía/min",
    capPlus: "Cupo +{n} orcos",
    storagePlus: "Almacenamiento +{n}",
    recruitSignal: "Señal de reclutamiento",
    noCap: "(sin cupo)",
    upgradeMax: "NIVEL MAXIMO",
    upgradeTo: "MEJORAR A NV {level}",
    upgradeAria: "Mejorar {room} a nivel {level} por {cost} de oro",
    maxLevelAria: "Sala a nivel máximo",
    prodUpgrade: "Producción x1.4 al mejorar",
    demolishBtn: "DEMOLER · RECUPERAR",
    demolishAria: "Demoler {room} y recuperar {refund} de oro, el 75% de lo invertido",
    demolishConfirmAria: "Confirmar demolición de {room}",
    demolishQ: "¿DEMOLER {room} NV {level}?",
    investedLine: "Invertido en esta sala:",
    goldAmount: "{n} de oro",
    recoverLine: "Recuperas el 75%:",
    cellRockAgain: "La celda volverá a roca excavable",
    workerFreedOne: " y el orco que trabaja aquí quedará sin sala.",
    workersFreedMany: " y los {n} orcos que trabajan aquí quedarán sin sala.",
    yesDemolish: "SI, DEMOLER",
    yesDemolishAria: "Sí, demoler {room} y recuperar {refund} de oro",
    working: "TRABAJANDO ({n}/{max})",
    nobodyWorking: "Nadie trabaja aquí. Asigna orcos:",
    remove: "QUITAR",
    removeFromAria: "Quitar a {name} de {room}",
    idleOrcs: "ORCOS SIN SALA",
    assign: "ASIGNAR",
    assignAria: "Asignar a {name} a {room}",
    allAssigned:
      "Todos los orcos tienen sala. Toca un orco en el refugio y pulsa «Asignar a una sala» para moverlo aquí.",
    orcGone: "Ese orco ya no está.",
    noRoomUpper: "SIN SALA",
    levelWord: "NIVEL",
    health: "Salud",
    assignToRoom: "ASIGNAR A UNA SALA",
    removeFromRoomAria: "Quitar a {name} de su sala",
    potionAria: "Usar poción de salud en {name}, tienes {n}",
    gearInBag: "EQUIPO EN INVENTARIO",
    equip: "EQUIPAR",
    equipAria: "Equipar {item} a {name}",
    moveTo: "MOVER A…",
    tribeSummary:
      "{n} de {cap} orcos · felicidad media {happiness}%. Recluta más con la radio y dormitorios.",
    goldLabel: "Oro:",
    inventory: "Inventario:",
    buy: "COMPRAR",
    buyAria: "Comprar {item} por {price} de oro",
    shopHint: "El equipo y las pociones se usan desde la tarjeta de cada orco.",
    marketIntro:
      "Vende excedentes. Los precios fluctúan cada hora (nuevos en ~{min} min). Oro:",
    unitsShort: "U.",
    priceLine: "Precio:",
    goldPerUnit: "{price} oro/u",
    rising: "▲ subiendo",
    falling: "▼ bajando",
    sellAll: "TODO ({n})",
    sellQty: "VENDER {n}",
    sellAria: "Vender {qty} de {resource} por {gold} de oro",
    goldUpper: "ORO",
    rewardLine: "recompensa {n} oro",
    claimBtn: "RECLAMAR",
    claimAria: "Reclamar {n} de oro por: {text}",
    trainingIntro:
      "Manda un orco a entrenar: el oro se cobra por adelantado, el orco queda bloqueado 1 hora y al acabar hace su tirada según el nivel (FUE / Agilidad / Eficiencia).",
    trainingNone:
      "Aún no hay sala de Entrenamiento. Constrúyela y manda orcos: el oro se cobra por adelantado, cada orco queda bloqueado 1 hora y hace su tirada según el nivel: Fuerza, Agilidad o Eficiencia.",
    buildTraining: "CONSTRUIR ENTRENAMIENTO",
    noRockDig: "NO QUEDA ROCA POR EXCAVAR",
    buildTrainingAria: "Construir sala de Entrenamiento por {cost} de oro",
    missingGold: "Te faltan {n} de oro.",
    warriorsBy: "GUERREROS POR FUE",
    settingsPaused: "La tribu está en pausa.",
    settingsWorking: "La tribu está trabajando.",
    audioTitle: "AUDIO",
    musicVol: "Música",
    sfxVol: "Sonidos",
    ambienceVol: "Ambiente",
    masterMute: "Silencio general",
    language: "Idioma",
    docsBtn: "GUIA DEL JUEGO (/DOCS)",
    docsHint: "Salas, ítems, enemigos, tablas de entrenamiento y estrategia: la guía completa se abre en una pestaña nueva.",
    perfLine: "RENDIMIENTO: {fps} · LIENZO {w}×{h} · DPR {dpr} · CALIDAD {quality}",
    noMotion: "SIN MOVIMIENTO",
    tribeLog: "REGISTRO DE LA TRIBU",
    resetGame: "REINICIAR PARTIDA",
    resetConfirmQ: "¿BORRAR LA PARTIDA Y EMPEZAR DE CERO?",
    yesReset: "SI, REINICIAR",
    shelterAria: "Refugio de orcos",
    orcAria: "Orco {name}, nivel {level}, en {room}",
    aRoomLower: "una sala",
    digCellAria: "Excavar sala en fila {row}, columna {col}",
    roomCellAria: "{room} nivel {level}, {workers} de {max} orcos",
    noEnergySuffix: ", sin energía",
    incidentSuffix: ", incidente en curso",
    noEnergyBadge: "SIN ENERGIA",
    noOrcsBadge: "SIN ORCOS",
    spriteAlt: "Sprite de {name}",
    candidatesTitle: "CANDIDATOS ({n}/{max})",
    candidatesHint:
      "Captaron la señal y están esperando. Acéptalos antes de que se les acabe el plazo o se marcharán.",
    noCandidates: "Aún no hay candidatos esperando. Mantén orcos en la radio para atraerlos.",
    candidateExpires: "Se va en {time}",
    accept: "ACEPTAR",
    reject: "RECHAZAR",
    acceptAria: "Aceptar a {name} en la tribu",
    rejectAria: "Rechazar al candidato {name}",
    candidateBadge: "{n} CANDIDATO",
    candidatesBadge: "{n} CANDIDATOS",
    tabDaily: "DIARIAS",
    tabWeekly: "SEMANALES",
    tabUnique: "UNICAS",
    dailyReset: "Nuevas misiones diarias a las 00:00 UTC (en {time})",
    weeklyReset: "Nuevas misiones semanales el lunes 00:00 UTC (en {time})",
    uniqueHint: "Misiones de una sola vez: no se reinician.",
    kitchenWater: "Consume {n} agua/min (nivel {level})",
    kitchenNoWater: "SIN AGUA: produce a la mitad",
    kitchenWaterBadge: "COCINA SIN AGUA",
    forgeNeedsMine: "REQUIERE MINA para producir oro",
    forgeNoMinerals: "SIN MINERALES: forja parada",
    forgeMineralsUse: "Consume {n} minerales/min + energía",
    forgeMineBadge: "FORJA: REQUIERE MINA",
    forgeMineralsBadge: "FORJA SIN MINERALES",
    lightsOff: "Luces apagadas: nadie trabaja aquí",
    pauseBtn: "PAUSAR JUEGO",
    resumeBtn: "REANUDAR JUEGO",
    trainTableTitle: "TIRADA CADA HORA · NV {level}",
    trainCostLine: "Coste: {cost} de oro por orco y hora completada (tope 20 por stat).",
    trainNoGoldWarn: "Sin oro suficiente: no habrá mejora esta hora hasta reunir {cost} de oro.",
    trainNextRoll: "Próxima tirada en {time}",
    trainWorkerLine: "{name} · próxima tirada en {time}",
    effBonus: "Eficiencia: +{n}% de producción en cualquier sala",
    offlineTrained: "Entrenamiento / estudio mientras no estabas:",
    profile: "PERFIL DEL JUGADOR",
    profileAria: "Perfil del jugador, nivel {level}",
    chiefFallback: "Jefe de la tribu",
    username: "Nombre de usuario",
    usernamePlaceholder: "Tu nombre, jefe",
    saveName: "GUARDAR NOMBRE",
    saveNameAria: "Guardar nombre de usuario",
    nameSaved: "Nombre guardado, jefe.",
    shelterLevel: "Nivel del refugio",
    roomsBuilt: "Salas construidas",
    recruited: "Orcos reclutados",
    enemiesDefeated: "Enemigos derrotados",
    objectivesDone: "Objetivos completados",
    goldProduced: "Oro producido",
    mineralsExtracted: "Minerales extraídos",
    playTime: "Tiempo en el refugio",
    strongestOrc: "Orco más fuerte",
    candidatesWaiting: "Candidatos esperando",
    viewTribe: "VER LA TRIBU",
    privyTitle: "WALLET PRIVY · BASE SEPOLIA",
    privyConnect: "CONECTAR WALLET",
    privyConnecting: "CONECTANDO…",
    privyDisconnect: "DESCONECTAR",
    privyNotConfigured: "Privy: pendiente de configurar",
    privyNotConfiguredHint: "La wallet está lista pero aún no activada: falta el App ID del dashboard de Privy. El juego funciona igual sin ella.",
    privyHint: "Inicia sesión solo con tu correo (Google no hace falta): te enviamos un código de un solo uso aquí en el juego y Privy crea tu wallet embebida en Base Sepolia (testnet). Sin minteo, sin transacciones y sin tocar la economía del juego.",
    privyEmailLabel: "CORREO",
    privyEmailPlaceholder: "tu@correo.com",
    privySendCode: "ENVIAR CÓDIGO",
    privySendingCode: "ENVIANDO…",
    privyCodeLabel: "CÓDIGO DE TU CORREO",
    privyCodePlaceholder: "código de 6 dígitos",
    privyCodeSent: "Código enviado a {email}. Revisa tu bandeja (y spam) y escríbelo aquí.",
    privyVerify: "VERIFICAR Y CONECTAR",
    privyVerifying: "VERIFICANDO…",
    privyResendCode: "REENVIAR CÓDIGO",
    privyChangeEmail: "USAR OTRO CORREO",
    privyInvalidEmail: "Escribe primero un correo válido.",
    privyInvalidCode: "Escribe el código de 6 dígitos de tu correo.",
    privyConnected: "Wallet conectada",
    privyNetwork: "Red",
    privyLinked: "Partida y nombre de usuario vinculados a esta wallet.",
    privyError: "Privy no pudo conectar. Detalle:",
    privyErrorCancelled: "Inicio de sesión cancelado. Inténtalo de nuevo con tu correo.",
    privyConnectedToast: "Wallet Privy conectada (Base Sepolia).",
    privyDisconnectedToast: "Privy desconectado.",
    dayShort: "d",
    hourShort: "h",
    minShort: "min",
    trainStart: "ENTRENAR",
    studyStart: "ESTUDIAR",
    trainStartAria: "Mandar a {name} a entrenar 1 hora pagando {cost} de oro por adelantado. Bloqueado hasta que acabe.",
    studyStartAria: "Mandar a {name} a estudiar 1 hora pagando {cost} de oro por adelantado. Bloqueado hasta que acabe.",
    trainLockedBadge: "BLOQUEADO · {time}",
    trainLockedLine: "{name} · bloqueado, acaba en {time}",
    trainIdleLine: "{name} · libre, mándalo de nuevo para otra hora",
    trainCostLine2: "Se cobra por adelantado al mandar al orco: {cost} de oro por orco. Bloqueado 1 hora; otra hora es mandarlo (y pagar) de nuevo. Tope 20 por stat.",
    trainNoGoldWarn2: "Sin oro suficiente: mandar un orco cuesta {cost} de oro por adelantado.",
    assignTrainHint: "Asignar aquí cobra {cost} de oro por adelantado y bloquea al orco 1 hora.",
    incidentArriving: "{incident} VIENE HACIA {room} — PREPARATE",
    qualityHigh: "ALTA",
    qualityMedium: "MEDIA",
    qualityLow: "BAJA",
    forgeMineralsUse2: "Consume {n} minerales/min ({per}/orco a nv {level}) + energía",
    newsTitle: "ANUNCIOS",
    newsIntro: "Cada actualización, con su fecha y hora de lanzamiento.",
    banish: "DESTERRAR",
    banishAria: "Desterrar a {name} del refugio para siempre",
    banishQ: "¿DESTERRAR A {name}?",
    banishBody: "{name} abandonará el refugio para siempre y liberará cupo. Su equipo vuelve a tu inventario. No se puede deshacer.",
    banishLocked: "Bloqueado entrenando: no se puede desterrar hasta que acabe la hora.",
    yesBanish: "SÍ, DESTERRAR",
    offlineSlept: "Estuviste fuera más de 3 horas: la producción se cortó a las 3 h y todos los orcos se fueron a dormir. Quedan sin asignar: ¡mándalos a trabajar de nuevo!",
    offlineCapNote: "Producción offline: máximo 3 h al 50%.",
    digLevelReq: "Excavar la siguiente sala requiere nivel de usuario {req} (tienes nivel {level}).",
    digLevelOk: "Nivel de usuario {level} · la siguiente sala requiere nivel {req}.",
    digLockedBtn: "NIVEL {req}",
    roomHp: "Vida de la sala {hp}/{max}",
    roomRuined: "ARRUINADA",
    roomRuinedDesc: "Arruinada por un enemigo: no produce ni funciona hasta reconstruirla.",
    rebuildBtn: "RECONSTRUIR",
    rebuildAria: "Reconstruir {room} por {cost} de oro",
    repairBtn: "REPARAR",
    repairAria: "Reparar {room} a vida completa por {cost} de oro",
    candidatesFull: "Lista de espera llena ({max}/{max}): la radio no atraerá más candidatos hasta que aceptes, rechaces o se marche alguno.",
    radioFull: "Lista de espera llena: sin candidatos nuevos hasta que se marche alguno.",
  },
};

export function t(
  lang: Lang,
  key: string,
  params?: Record<string, string | number>,
): string {
  let s = STR[lang][key] ?? STR.en[key] ?? key;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      s = s.split(`{${k}}`).join(String(v));
    }
  }
  return s;
}

// ------------------------------------------------------------ catálogos

const ROOM_EN: Record<RoomType, { name: string; desc: string; short: string }> = {
  cocina: { name: "Kitchen", desc: "Produces food. Scales with AGI. From lv3 uses water (0.5/min per orc; lv4: 1.0; lv5: 1.5).", short: "KITCHEN" },
  destileria: { name: "Distillery", desc: "Produces water. Scales with INT.", short: "DISTILL." },
  generador: { name: "Generator", desc: "Produces energy. Scales with STR. Uses none.", short: "GENERATOR" },
  granja: { name: "Mushroom Farm", desc: "Edible mushrooms. Scales with AGI.", short: "FARM" },
  forja: { name: "Forge", desc: "Forges weapons and earns gold. Scales with STR. Requires a built mine and uses minerals per orc by level (lv1: 0.4/min; lv2: 0.6; lv3: 0.8; lv4: 1.0; lv5: 1.2).", short: "FORGE" },
  taller: { name: "Workshop", desc: "Gadgets that sell. Scales with INT.", short: "WORKSHOP" },
  dormitorio: { name: "Dormitory", desc: "+4 capacity per level. Resting heals and cheers.", short: "DORMITORY" },
  entrenamiento: { name: "Training", desc: "Send an orc: pays gold up front and stays locked 1 hour, then rolls by room level: Strength, Agility or Efficiency.", short: "TRAINING" },
  biblioteca: { name: "Library", desc: "Send an orc: pays gold up front and stays locked 1 hour, then rolls by room level: Intelligence, Charisma or Luck.", short: "LIBRARY" },
  enfermeria: { name: "Infirmary", desc: "Heals assigned orcs. Scales with CHA.", short: "INFIRM." },
  radio: { name: "Radio", desc: "Attracts tribe candidates (max 5 waiting). Scales with CHA.", short: "RADIO" },
  almacen: { name: "Storage", desc: "+50 storage per level. No work posts.", short: "STORAGE" },
  mina: { name: "Mine", desc: "Extracts minerals. Scales with STR. Sell them at the market for gold.", short: "MINE" },
};

const ROOM_SHORT_ES: Record<RoomType, string> = {
  cocina: "COCINA", destileria: "ALQUIMIA", generador: "GENERADOR",
  granja: "GRANJA", forja: "FORJA", taller: "TALLER",
  dormitorio: "DORMITORIO", entrenamiento: "ENTRENA",
  biblioteca: "BIBLIOTECA", enfermeria: "ENFERM.",
  radio: "RADIO", almacen: "ALMACEN", mina: "MINA",
};

export function roomName(lang: Lang, type: RoomType): string {
  return lang === "en" ? ROOM_EN[type].name : ROOMS[type].name;
}
export function roomDesc(lang: Lang, type: RoomType): string {
  return lang === "en" ? ROOM_EN[type].desc : ROOMS[type].desc;
}
export function roomShort(lang: Lang, type: RoomType): string {
  return lang === "en" ? ROOM_EN[type].short : ROOM_SHORT_ES[type];
}

const RESOURCE_EN: Record<Resource, string> = {
  comida: "Food", agua: "Water", energia: "Energy", oro: "Gold", minerales: "Minerals",
};
export function resourceName(lang: Lang, r: Resource): string {
  return lang === "en" ? RESOURCE_EN[r] : RESOURCE_NAMES[r];
}

const STAT_EN: Record<Stat, { code: string; name: string }> = {
  FUE: { code: "STR", name: "Strength" },
  AGI: { code: "AGI", name: "Agility" },
  INT: { code: "INT", name: "Intelligence" },
  CAR: { code: "CHA", name: "Charisma" },
  SUE: { code: "LCK", name: "Luck" },
  EFI: { code: "EFF", name: "Efficiency" },
};
export function statCode(lang: Lang, stat: Stat): string {
  return lang === "en" ? STAT_EN[stat].code : stat;
}
export function statName(lang: Lang, stat: Stat): string {
  return lang === "en" ? STAT_EN[stat].name : STAT_NAMES[stat];
}

const SHOP_EN: Record<string, { name: string; desc: string }> = {
  caja_comida: { name: "Food Crate", desc: "+50 food instantly" },
  caja_agua: { name: "Water Crate", desc: "+50 water instantly" },
  pocion_salud: { name: "Health Potion", desc: "+50 health to an orc (from its card)" },
  hacha_hierro: { name: "Iron Axe", desc: "+2 STR to the orc carrying it" },
  amuleto_chaman: { name: "Shaman Amulet", desc: "+2 INT to the orc carrying it" },
  botas_rapidas: { name: "Swift Boots", desc: "+2 AGI to the orc wearing them" },
  collar_jefe: { name: "Chief's Collar", desc: "+2 CHA to the orc wearing it" },
  caja_sorpresa: { name: "Mystery Crate", desc: "Gear, potion, resources or gold… luck of the draw" },
};
export function shopName(lang: Lang, id: string): string {
  if (lang === "en") return SHOP_EN[id]?.name ?? id;
  return SHOP.find((i) => i.id === id)?.name ?? id;
}
export function shopDesc(lang: Lang, id: string): string {
  if (lang === "en") return SHOP_EN[id]?.desc ?? "";
  return SHOP.find((i) => i.id === id)?.desc ?? "";
}

const OBJECTIVE_EN: Record<string, string> = {
  granja: "Build a mushroom farm",
  pop8: "Reach 8 orcs",
  comida300: "Produce 300 food in total",
  forja: "Build a forge",
  mina: "Build a mine",
  minerales100: "Extract 100 minerals in total",
  sala3: "Upgrade a room to level 3",
  vender100: "Sell 100 units at the market",
  incidente1: "Win 1 incident",
  equipar1: "Equip an item on an orc",
  pop14: "Reach 14 orcs",
  agua1000: "Produce 1,000 water in total",
  radio: "Build the radio",
  pop20: "Reach 20 orcs",
  sala5: "Upgrade a room to level 5",
  incidente5: "Win 5 incidents",
  orco10: "Raise an orc to level 10",
};
export function objectiveText(lang: Lang, id: string): string {
  if (lang === "en") return OBJECTIVE_EN[id] ?? id;
  return OBJECTIVES.find((o) => o.id === id)?.text ?? id;
}

const INCIDENT_I18N: Record<IncidentType, Record<Lang, string>> = {
  incendio: { en: "FIRE!", es: "¡INCENDIO!" },
  aranas: { en: "CAVE SPIDERS!", es: "¡ARANAS DE CUEVA!" },
  rata: { en: "CAVE RAT!", es: "¡RATA DE CUEVA!" },
  goblin: { en: "GOBLIN RAIDER!", es: "¡GOBLIN SAQUEADOR!" },
  murcielago: { en: "GIANT BAT!", es: "¡MURCIELAGO GIGANTE!" },
  troll: { en: "CAVERN TROLL!", es: "¡TROLL DE LAS CAVERNAS!" },
  invasion: { en: "GOBLIN RAIDER!", es: "¡GOBLIN SAQUEADOR!" },
};
export function incidentName(lang: Lang, type: IncidentType): string {
  return INCIDENT_I18N[type][lang];
}
export function enemyName(lang: Lang, type: EnemyType): string {
  return INCIDENT_I18N[type][lang];
}

const MISSION_EN: Record<string, string> = {
  d_comida: "Produce 60 food today",
  d_agua: "Produce 60 water today",
  d_vender: "Sell 20 units at the market today",
  d_incidente: "Defeat 1 enemy today",
  d_construir: "Build 1 room today",
  d_mejorar: "Upgrade 1 room today",
  d_minerales: "Extract 30 minerals today",
  d_oro: "Produce 40 gold (forge/workshop) today",
  d_equipar: "Equip 1 item today",
  d_reclutar: "Accept 1 radio candidate today",
  w_comida: "Produce 600 food this week",
  w_agua: "Produce 600 water this week",
  w_vender: "Sell 200 units at the market this week",
  w_incidentes: "Defeat 5 enemies this week",
  w_construir: "Build 3 rooms this week",
  w_mejorar: "Upgrade 3 rooms this week",
  w_minerales: "Extract 300 minerals this week",
  w_oro: "Produce 400 gold (forge/workshop) this week",
  w_equipar: "Equip 3 items this week",
  w_reclutar: "Accept 2 radio candidates this week",
};
export function missionText(lang: Lang, id: string): string {
  if (lang === "en") return MISSION_EN[id] ?? id;
  return [...DAILY_MISSIONS, ...WEEKLY_MISSIONS].find((m) => m.id === id)?.text ?? id;
}

// ------------------------------------------- textos generados por el motor
// El motor produce toasts/registro/avisos en español (la lógica no se
// toca); aquí se traducen a inglés por patrones con nombres y cifras.

const ROOM_ES_TO_EN = new Map<string, string>(
  (Object.keys(ROOMS) as RoomType[]).map((type) => [ROOMS[type].name, ROOM_EN[type].name]),
);
const ITEM_ES_TO_EN = new Map<string, string>(
  SHOP.map((i) => [i.name, SHOP_EN[i.id]?.name ?? i.name]),
);
const RESOURCE_ES_TO_EN = new Map<string, string>([
  ["comida", "food"], ["agua", "water"], ["energía", "energy"],
  ["energia", "energy"], ["oro", "gold"], ["minerales", "minerals"],
]);
const OBJECTIVE_ES_TO_EN = new Map<string, string>(
  OBJECTIVES.map((o) => [o.text, OBJECTIVE_EN[o.id] ?? o.text]),
);
const STAT_ES_TO_EN: Record<string, string> = {
  FUE: "STR", AGI: "AGI", INT: "INT", CAR: "CHA", SUE: "LCK", EFI: "EFF",
};

const roomEn = (name: string) => ROOM_ES_TO_EN.get(name) ?? name;
const itemEn = (name: string) => ITEM_ES_TO_EN.get(name) ?? name;
const resEn = (name: string) => RESOURCE_ES_TO_EN.get(name.toLowerCase()) ?? name;

const EXACT_EN: Record<string, string> = {
  "La tribu excava su refugio. ¡A trabajar!": "The tribe digs its shelter. Get to work!",
  "La radio atrae orcos, pero no hay cupo. Construye dormitorios.":
    "The radio attracts orcs, but there is no capacity. Build dormitories.",
  "Esa celda ya está excavada.": "That cell is already dug out.",
  "No hay sala ahí.": "There is no room there.",
  "Nivel máximo alcanzado.": "Max level reached.",
  "Orco no encontrado.": "Orc not found.",
  "Excava una sala primero.": "Dig a room first.",
  "El almacén no tiene puestos.": "Storage has no work posts.",
  "Ítem no encontrado.": "Item not found.",
  "¡La caja traía 2 pociones de salud!": "The crate held 2 health potions!",
  "No se puede equipar eso.": "That cannot be equipped.",
  "No tienes ese ítem.": "You do not have that item.",
  "No tienes pociones. Compra en la tienda.": "You have no potions. Buy some at the shop.",
  "Objetivo no encontrado.": "Objective not found.",
  "Ya reclamado.": "Already claimed.",
  "Objetivo aún no cumplido.": "Objective not completed yet.",
  "Un candidato se cansó de esperar y se marchó.":
    "A candidate got tired of waiting and left.",
  "Ese candidato ya no está.": "That candidate is gone.",
  "El almacenamiento bajará y perderás los recursos que excedan el nuevo límite.":
    "Storage will drop and you will lose any resources above the new limit.",
  "Es tu única mina: la forja dejará de producir oro sin ella.":
    "It is your only mine: the forge will stop producing gold without it.",
  "Misión no encontrada.": "Mission not found.",
  "Esa sala no es de entrenamiento.": "That room is not for training.",
  "No se puede demoler: hay orcos bloqueados entrenando en esta sala.":
    "Cannot demolish: orcs are locked training in this room.",
  "Misión aún no cumplida.": "Mission not completed yet.",
  "No puedes desterrar al último orco de la tribu.": "You cannot banish the last orc of the tribe.",
  "Esa sala no está arruinada.": "That room is not ruined.",
  "La sala ya está a vida completa.": "The room is already at full health.",
  "Pasaron más de 3 horas: los orcos se fueron a dormir y dejaron de producir. Mándalos a trabajar de nuevo.":
    "More than 3 hours passed: the orcs went to sleep and stopped producing. Send them back to work.",
};

type Rule = [RegExp, (m: RegExpMatchArray) => string];
const RULES_EN: Rule[] = [
  [/^(.+) captó la señal de la radio y espera ser aceptado\.$/,
    (m) => `${m[1]} picked up the radio signal and is waiting to be accepted.`],
  [/^(.+) se une a la tribu\.$/, (m) => `${m[1]} joins the tribe.`],
  [/^(.+) fue desterrado y abandonó el refugio para siempre\.$/,
    (m) => `${m[1]} was banished and left the shelter forever.`],
  [/^(.+) fue desterrado\.$/, (m) => `${m[1]} was banished.`],
  [/^(.+) fue rechazado y se marchó\.$/, (m) => `${m[1]} was rejected and left.`],
  [/^(.+) rechazado\.$/, (m) => `${m[1]} rejected.`],
  [/^(.+) se cansó de esperar y se marchó\.$/,
    (m) => `${m[1]} got tired of waiting and left.`],
  [/^Sin cupo para (.+)\. Construye dormitorios; seguirá esperando\.$/,
    (m) => `No capacity for ${m[1]}. Build dormitories; they will keep waiting.`],
  [/^(.+) sube al nivel (\d+)\.$/, (m) => `${m[1]} reaches level ${m[2]}.`],
  [/^(.+) sube (FUE|AGI|INT|CAR|SUE) a (\d+)\.$/,
    (m) => `${m[1]} raises ${STAT_ES_TO_EN[m[2] ?? ""] ?? m[2]} to ${m[3]}.`],
  [/^(.+) entrena: \+(\d+) (FUE|AGI|EFI) \(ahora (\d+), -(\d+) oro\)\.$/,
    (m) => `${m[1]} trains: +${m[2]} ${STAT_ES_TO_EN[m[3] ?? ""] ?? m[3]} (now ${m[4]}, -${m[5]} gold).`],
  [/^(.+) estudia: \+(\d+) (INT|CAR|SUE) \(ahora (\d+), -(\d+) oro\)\.$/,
    (m) => `${m[1]} studies: +${m[2]} ${STAT_ES_TO_EN[m[3] ?? ""] ?? m[3]} (now ${m[4]}, -${m[5]} gold).`],
  [/^Sin oro para entrenar a (.+) \(cuesta (\d+) de oro\): no mejora esta hora\.$/,
    (m) => `No gold to train ${m[1]} (costs ${m[2]} gold): no upgrade this hour.`],
  [/^Sin oro para hacer estudiar a (.+) \(cuesta (\d+) de oro\): no mejora esta hora\.$/,
    (m) => `No gold for ${m[1]} to study (costs ${m[2]} gold): no upgrade this hour.`],
  [/^(.+) ya tiene (FUE|AGI|INT|CAR|SUE|EFI) al máximo \(20\): no se cobra\.$/,
    (m) => `${m[1]} already has ${STAT_ES_TO_EN[m[2] ?? ""] ?? m[2]} at max (20): not charged.`],
  [/^(.+) escucha la radio y se une a la tribu\.$/,
    (m) => `${m[1]} hears the radio and joins the tribe.`],
  [/^¡(.+)! en (.+)\. ¡Defiende la sala!$/,
    (m) => {
      const ENEMY_ES_TO_EN: Record<string, string> = {
        "Incendio": "Fire!", "Arañas de cueva": "Cave spiders!",
        "Rata de cueva": "Cave rat!", "Goblin saqueador": "Goblin raider!",
        "Murciélago gigante": "Giant bat!", "Troll de las cavernas": "Cavern troll!",
        "Invasión": "Invasion!",
      };
      const inc = ENEMY_ES_TO_EN[m[1] ?? ""] ?? `${m[1]}!`;
      const room = m[2] === "una sala" ? "a room" : roomEn(m[2] ?? "");
      return `${inc} in the ${room}. Defend the room!`;
    }],
  [/^Enemigo derrotado: (.+)\. Botín: \+(\d+) de oro\.$/,
    (m) => {
      const ENEMY_ES_TO_EN: Record<string, string> = {
        "Incendio": "Fire", "Arañas de cueva": "Cave spiders",
        "Rata de cueva": "Cave rat", "Goblin saqueador": "Goblin raider",
        "Murciélago gigante": "Giant bat", "Troll de las cavernas": "Cavern troll",
      };
      return `Enemy defeated: ${ENEMY_ES_TO_EN[m[1] ?? ""] ?? m[1]}. Loot: +${m[2]} gold.`;
    }],
  [/^Misión cumplida: (.+) \(\+(\d+) oro\)\.$/,
    (m) => {
      const def = [...DAILY_MISSIONS, ...WEEKLY_MISSIONS].find((x) => x.text === m[1]);
      return `Mission complete: ${def ? MISSION_EN[def.id] ?? m[1] : m[1]} (+${m[2]} gold).`;
    }],
  [/^\+(\d+) de oro por la misión\.$/, (m) => `+${m[1]} gold for the mission.`],
  [/^(.+) huye herido del incidente\.$/, (m) => `${m[1]} flees the incident wounded.`],
  [/^Incidente resuelto\. Botín: \+(\d+) de oro\.$/,
    (m) => `Incident resolved. Loot: +${m[1]} gold.`],
  [/^El incidente causó daños: -(\d+) comida, -(\d+) oro\.$/,
    (m) => `The incident caused damage: -${m[1]} food, -${m[2]} gold.`],
  [/^Construida: (.+) \(-\d+ oro\)\.$/,
    (m) => `Built: ${roomEn(m[1] ?? "")} (${m[0].match(/-\d+/)?.[0] ?? ""} gold).`],
  [/^(.+) mejorada a nivel (\d+)\.$/, (m) => `${roomEn(m[1] ?? "")} upgraded to level ${m[2]}.`],
  [/^(.+) demolida: \+(\d+) de oro \(75% de lo invertido\)(?:, (\d+) orcos? sin sala)?\.$/,
    (m) => `${roomEn(m[1] ?? "")} demolished: +${m[2]} gold (75% of what was invested)${m[3] ? `, ${m[3]} orc${m[3] === "1" ? "" : "s"} without a room` : ""}.`],
  [/^Caja sorpresa: ¡(.+)!$/, (m) => `Mystery crate: ${itemEn(m[1] ?? "")}!`],
  [/^Objetivo cumplido: (.+) \(\+(\d+) oro\)\.$/,
    (m) => `Objective complete: ${OBJECTIVE_ES_TO_EN.get(m[1] ?? "") ?? m[1]} (+${m[2]} gold).`],
  [/^Faltan (\d+) de oro\.$/, (m) => `You need ${m[1]} more gold.`],
  [/^\+(\d+) de oro por el objetivo\.$/, (m) => `+${m[1]} gold for the objective.`],
  [/^¡La caja traía \+(\d+) de (.+)!$/, (m) => `The crate held +${m[1]} ${resEn(m[2] ?? "")}!`],
  [/^¡La caja traía (\d+) de oro!$/, (m) => `The crate held ${m[1]} gold!`],
  [/^¡La caja traía (.+)!$/, (m) => `The crate held ${itemEn(m[1] ?? "")}!`],
  [/^Almacén de (.+) lleno\.$/, (m) => `${resEn(m[1] ?? "")} storage is full.`],
  [/^\+(\d+) de (.+)\.$/, (m) => `+${m[1]} ${resEn(m[2] ?? "")}.`],
  [/^(.+) guardado en el inventario\.$/, (m) => `${itemEn(m[1] ?? "")} stored in the inventory.`],
  [/^No tienes (.+) para vender\.$/, (m) => `You have no ${resEn(m[1] ?? "")} to sell.`],
  [/^Vendidas (\d+) u\. de (.+) por ([\d.]+) de oro\.$/,
    (m) => `Sold ${m[1]} u. of ${resEn(m[2] ?? "")} for ${m[3]} gold.`],
  [/^(.+) equipa (.+) \(\+2 (\w+)\)\.$/,
    (m) => `${m[1]} equips ${itemEn(m[2] ?? "")} (+2 ${STAT_ES_TO_EN[m[3] ?? ""] ?? m[3]}).`],
  [/^(.+) ya está a plena salud\.$/, (m) => `${m[1]} is already at full health.`],
  [/^(.+) recupera salud\.$/, (m) => `${m[1]} recovers health.`],
  [/^(.+) queda sin asignar\.$/, (m) => `${m[1]} is now unassigned.`],
  [/^(.+) está llena \((\d+) orcos\)\.$/, (m) => `${roomEn(m[1] ?? "")} is full (${m[2]} orcs).`],
  [/^(.+) trabaja en (.+)\.$/, (m) => `${m[1]} works in the ${roomEn(m[2] ?? "")}.`],
  [/^(.+) demolida\. \+(\d+) de oro\.$/, (m) => `${roomEn(m[1] ?? "")} demolished. +${m[2]} gold.`],
  [/^(.+) construida\.$/, (m) => `${roomEn(m[1] ?? "")} built.`],
  [/^(.+) quedó arruinada por el enemigo\. Reconstrúyela por (\d+) de oro desde su panel\.$/,
    (m) => `${roomEn(m[1] ?? "")} was ruined by the enemy. Rebuild it for ${m[2]} gold from its panel.`],
  [/^(.+) reconstruida \(-(\d+) oro\)\.$/,
    (m) => `${roomEn(m[1] ?? "")} rebuilt (-${m[2]} gold).`],
  [/^(.+) reconstruida\.$/, (m) => `${roomEn(m[1] ?? "")} rebuilt.`],
  [/^(.+) reparada \(-(\d+) oro\)\.$/,
    (m) => `${roomEn(m[1] ?? "")} repaired (-${m[2]} gold).`],
  [/^(.+) reparada\.$/, (m) => `${roomEn(m[1] ?? "")} repaired.`],
  [/^(.+) está arruinada: reconstrúyela primero\.$/,
    (m) => `${roomEn(m[1] ?? "")} is ruined: rebuild it first.`],
  [/^(.+) está arruinada: hay que reconstruirla\.$/,
    (m) => `${roomEn(m[1] ?? "")} is ruined: it must be rebuilt.`],
  [/^Excavar otra sala requiere nivel de usuario (\d+) \(tienes (\d+)\)\. Sube de nivel construyendo, mejorando, reclutando y reclamando objetivos\.$/,
    (m) => `Digging another room requires user level ${m[1]} (you are ${m[2]}). Level up by building, upgrading, recruiting and claiming objectives.`],
  [/^Faltan (\d+) de oro para reconstruir\.$/,
    (m) => `You need ${m[1]} more gold to rebuild.`],
  [/^Faltan (\d+) de oro para reparar\.$/,
    (m) => `You need ${m[1]} more gold to repair.`],
  [/^(.+) nivel (\d+)\.$/, (m) => `${roomEn(m[1] ?? "")} level ${m[2]}.`],
  [/^Es tu única fuente de (.+): la tribu se quedará sin producción de (.+)\.$/,
    (m) => `It is your only source of ${resEn(m[1] ?? "")}: the tribe will be left with no ${resEn(m[2] ?? "")} production.`],
  [/^El cupo bajará a (\d+) con (\d+) orcos: no podrás reclutar hasta construir dormitorios\.$/,
    (m) => `Capacity will drop to ${m[1]} with ${m[2]} orcs: you will not be able to recruit until you build dormitories.`],
  [/^(.+) empieza a entrenar \(-(\d+) oro\), bloqueado 1 hora\.$/,
    (m) => `${m[1]} starts training (-${m[2]} gold), locked for 1 hour.`],
  [/^(.+) empieza a estudiar \(-(\d+) oro\), bloqueado 1 hora\.$/,
    (m) => `${m[1]} starts studying (-${m[2]} gold), locked for 1 hour.`],
  [/^(.+) entrena 1 hora \(-(\d+) oro\)\. Queda bloqueado\.$/,
    (m) => `${m[1]} trains for 1 hour (-${m[2]} gold). Locked in.`],
  [/^(.+) estudia 1 hora \(-(\d+) oro\)\. Queda bloqueado\.$/,
    (m) => `${m[1]} studies for 1 hour (-${m[2]} gold). Locked in.`],
  [/^(.+) termina de entrenar: \+(\d+) (FUE|AGI|EFI) \(ahora (\d+)\)\.$/,
    (m) => `${m[1]} finishes training: +${m[2]} ${STAT_ES_TO_EN[m[3] ?? ""] ?? m[3]} (now ${m[4]}).`],
  [/^(.+) termina de estudiar: \+(\d+) (INT|CAR|SUE) \(ahora (\d+)\)\.$/,
    (m) => `${m[1]} finishes studying: +${m[2]} ${STAT_ES_TO_EN[m[3] ?? ""] ?? m[3]} (now ${m[4]}).`],
  [/^(.+) está bloqueado entrenando hasta que acabe la hora\.$/,
    (m) => `${m[1]} is locked in training until the hour ends.`],
  [/^Sin oro para entrenar a (.+): cuesta (\d+) de oro por adelantado\.$/,
    (m) => `No gold to train ${m[1]}: it costs ${m[2]} gold up front.`],
  [/^Sin oro para hacer estudiar a (.+): cuesta (\d+) de oro por adelantado\.$/,
    (m) => `No gold for ${m[1]} to study: it costs ${m[2]} gold up front.`],
  [/^(.+) ya tiene (FUE|AGI|INT|CAR|SUE|EFI) al máximo \(20\): se le devuelven los (\d+) de oro pagados\.$/,
    (m) => `${m[1]} already has ${STAT_ES_TO_EN[m[2] ?? ""] ?? m[2]} at max (20): the ${m[3]} gold paid is refunded.`],
  [/^(.+) ya tiene (FUE|AGI|INT|CAR|SUE|EFI) al máximo \(20\)\.$/,
    (m) => `${m[1]} already has ${STAT_ES_TO_EN[m[2] ?? ""] ?? m[2]} at max (20).`],
  [/^(.+) reubicada al estrechar el refugio\.$/,
    (m) => `${roomEn(m[1] ?? "")} relocated as the shelter narrowed.`],
  [/^(.+) no cabía en el refugio estrechado: \+(\d+) de oro \(100% de lo invertido\)\.$/,
    (m) => `${roomEn(m[1] ?? "")} did not fit in the narrowed shelter: +${m[2]} gold (100% of what was invested).`],
  [/^¡(.+)! viene hacia (.+)\. ¡Defiende la sala!$/,
    (m) => {
      const ENEMY_ES_TO_EN: Record<string, string> = {
        "Incendio": "Fire!", "Arañas de cueva": "Cave spiders!",
        "Rata de cueva": "Cave rat!", "Goblin saqueador": "Goblin raider!",
        "Murciélago gigante": "Giant bat!", "Troll de las cavernas": "Cavern troll!",
      };
      const inc = ENEMY_ES_TO_EN[m[1] ?? ""] ?? `${m[1]}!`;
      const room = m[2] === "una sala" ? "a room" : roomEn(m[2] ?? "");
      return `${inc} is coming toward the ${room}. Defend the room!`;
    }],
];

/** Traduce un texto del motor (toast, registro, aviso) al idioma dado. */
export function engineText(lang: Lang, text: string): string {
  if (lang === "es") return text;
  const exact = EXACT_EN[text];
  if (exact) return exact;
  for (const [re, fn] of RULES_EN) {
    const m = text.match(re);
    if (m) return fn(m);
  }
  return text;
}
