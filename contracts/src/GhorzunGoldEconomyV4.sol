// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {GhorzunGold} from "./GhorzunGold.sol";

/// @title GhorzunGoldEconomyV4 — economía del oro con pool oro/ETH
/// @notice Prototipo en Base Sepolia (chainId 84532), SIN dinero
/// real ni mainnet. Diseño del usuario 2026-12-21: «si el precio
/// fluctúa mejor según compra de paquetes, ítems mejorar va a
/// liquidez el 60% tesorería 30%, 10% para fundador y cada compra
/// de paquete se hace mint y cada compra de ítems se quema oro y
/// la fundidora hace mint y cada mejora quema oro», con el pool
/// de liquidez oro/ETH (ETH de Base Sepolia).
///
/// Cómo funciona:
/// - Pool virtual oro/ETH estilo AMM, transparente: reservas
///   virtuales iniciales 100 ETH / 20.000 oro => precio inicial
///   0,005 ETH por oro (el precio base actual del juego). Precio
///   spot = reserveEth / reserveGold. Cotización exacta de un
///   paquete de G oro (exact-out): coste = reserveEth * G /
///   (reserveGold - G). La tienda muestra la cotización exacta
///   antes de firmar (quotePackage) y el comprador fija un
///   máximo (maxCostWei) para que un movimiento de precio entre
///   la vista previa y la firma nunca le cobre de más.
/// - Comprar un paquete MINTEA el oro (token GhorzunGold) al
///   comprador y reparte el pago en la misma transacción:
///   60% liquidez del pool oro/ETH, 30% tesorería, 10% fundador
///   (reparto y wallets configurables por el dueño; fundador por
///   defecto 0xF7cEA54A46E59bDDBDEC4E915a0F2ED0082a2924, tesorería
///   0x86b015FC8c706eb937Aa10Dc54ed2AcB79AfEE77). La parte de
///   liquidez se suma a reserveEth (y, si la wallet de liquidez
///   es este contrato —el defecto—, el ETH queda dentro como
///   reserva del pool; si el dueño pone otra wallet, se le envía
///   y la reserva contable se sigue llevando aquí). El oro del
///   paquete sale de la reserva virtual (reserveGold -= G), así
///   que cada compra sube el precio.
/// - Comprar ítems en la tienda del juego y construir/mejorar
///   salas QUEMA el oro gastado (burnForItem / burnForUpgrade,
///   con allowance del jugador): supply baja y reserveGold baja
///   en la misma cantidad, el oro se vuelve más escaso y el
///   precio sube.
/// - La Fundición MINTEA el oro que produce (mintSmeltery, solo
///   el operador del juego) con el tope diario por jugador de la
///   sala (máximo duro 12/día, el tope de nivel 5) enforced en
///   cadena por día UTC: más oferta, reserveGold sube y el
///   precio baja un poco.
/// - Paquetes configurables por el dueño (añadir/editar/
///   desactivar; el precio ya no es fijo: lo da la curva).
///   Sin límite diario de compra de paquetes, como desde v0.158.
///   El reparto 60/30/10 suma 100%: ya no hay 5% de referidos en
///   cadena en este prototipo (el 5% del oro generado en el juego
///   sigue fuera de cadena, como hasta ahora).
/// @dev DESPLEGADO en Base Sepolia (v0.173, confirmación
/// expresa del dueño): 0xae37105d3462C615C2139A35638f0A3593357568
/// (bloque 74836212), token GGOLD
/// 0x381B1f12566ce3C429Ca3369f16991A0b0a9EA7E (bloque 74836185),
/// setMinter bloque 74836217. La tienda cotiza/compra por la
/// curva, gastar quema y la Fundición mintea con tope; el saldo
/// actual de cada jugador se registra una sola vez como derecho
/// de migración 1:1 que mintea el operador/dueño (este contrato
/// no tiene mint de migración).
contract GhorzunGoldEconomyV4 {
    uint256 public constant BPS_DENOMINATOR = 10_000;
    uint256 public constant MAX_PACKAGES = 256;
    /// Tope diario duro de la Fundición (nivel 5: 12 oro/día).
    uint256 public constant SMELTERY_MAX_DAILY = 12 ether;
    /// Reserva virtual mínima de oro: el pool nunca se vacía.
    uint256 public constant MIN_RESERVE_GOLD = 1_000 ether;

    GhorzunGold public immutable gold;
    address public owner;
    /// Operador del juego autorizado a mintear lo de la Fundición.
    address public operator;

    address public liquidityWallet;
    address public treasuryWallet;
    address public founderWallet;
    uint256 public liquidityBps = 6_000;
    uint256 public treasuryBps = 3_000;
    uint256 public founderBps = 1_000;

    /// Reservas virtuales del pool oro/ETH (ver cabecera).
    uint256 public reserveEth;
    uint256 public reserveGold;
    /// Liquidez ETH acumulada por compras (histórico, 60%).
    uint256 public liquidityAccumulatedEth;
    uint256 public totalPackageGoldMinted;
    uint256 public totalSmelteryGoldMinted;
    uint256 public totalGoldBurned;
    bool public paused;
    bool private _entered;

    struct Package {
        uint256 gold;
        bool active;
    }

    Package[] public packages;
    /// Oro de Fundición minteado por jugador y día UTC.
    mapping(address => mapping(uint256 => uint256)) public smelteryMintedOn;
    mapping(uint256 => uint256) public smelteryMintedGlobalOn;
    mapping(bytes32 => bool) public usedSmelteryCreditIds;
    mapping(address => uint256) public pendingEth;
    uint256 public totalPendingEth;
    uint256 public constant SMELTERY_MAX_DAILY_GLOBAL = 240 ether;
    uint256 public constant CONFIG_TIMELOCK = 2 days;
    struct PendingConfig { bytes32 hash; uint256 eta; }
    PendingConfig public pendingConfig;
    /// v0.460 (run-7 #15/#59): retirada timelock + cooldown.
    uint256 public constant WITHDRAW_TIMELOCK = 7 days;
    uint256 public constant WITHDRAW_COOLDOWN = 30 days;
    uint256 public constant PACKAGE_MAX_GOLD = 1_200 ether;
    uint256 public pendingWithdrawAmount;
    uint256 public pendingWithdrawEta;
    uint256 public lastLiquidityWithdrawAt;
    address public pendingOwner;
    uint256 public pendingOwnerEta;

    event PackagePurchased(
        address indexed buyer,
        uint8 indexed packageId,
        uint256 goldMinted,
        uint256 costWei,
        uint256 liquidityWei,
        uint256 treasuryWei,
        uint256 founderWei,
        uint256 spotPriceWeiAfter
    );
    event GoldBurnedForItem(address indexed player, uint256 amount, uint256 spotPriceWeiAfter);
    event GoldBurnedForUpgrade(address indexed player, uint256 amount, uint256 spotPriceWeiAfter);
    event SmelteryGoldMinted(
        address indexed player, uint256 amount, uint256 mintedToday, uint256 dailyCap
    );
    event PackageAdded(uint8 indexed packageId, uint256 gold);
    event PackageUpdated(uint8 indexed packageId, uint256 gold, bool active);
    event SplitUpdated(uint256 liquidityBps, uint256 treasuryBps, uint256 founderBps);
    event WalletsUpdated(address liquidity, address treasury, address founder);
    event OperatorUpdated(address indexed previous, address indexed current);
    event ReservesSeeded(uint256 reserveEth, uint256 reserveGold);
    event LiquiditySeeded(address indexed from, uint256 amountWei);
    event LiquidityWithdrawn(address indexed to, uint256 amountWei);
    event PausedChanged(bool paused);
    event OwnershipTransferred(address indexed previous, address indexed current);

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner");
        _;
    }

    modifier nonReentrant() {
        require(!_entered, "reentrant");
        _entered = true;
        _;
        _entered = false;
    }

    /// run-10: wallets de rol y contratos sistema no
    /// compran ni reciben mint de Fundicion (wash/mint a rol).
    function _requireNotRoleWallet(address who) internal view {
        // run-12: pendingOwner tambien es rol a efectos de
        // operar (unico pendiente almacenado en V4).
        require(who != owner && who != operator
            && who != treasuryWallet && who != founderWallet
            && who != pendingOwner && who != liquidityWallet
            && who != address(gold) && who != address(this),
            "role wallet cannot trade");
    }

    /// run-10: un rol rotado nunca es el token ni esta
    /// economia. liquidityWallet si puede ser address(this)
    /// (el pool), pero nunca el token ni otro rol.
    function _requireNotSystem(address who) internal view {
        require(who != address(gold) && who != address(this),
            "role is system contract");
    }

    /// treasury_ y founder_ reciben su parte de cada compra;
    /// la liquidez queda en este contrato (pool) por defecto.
    constructor(address gold_, address treasury_, address founder_, address operator_)
        payable
    {
        require(gold_ != address(0), "zero gold");
        require(treasury_ != address(0), "zero treasury");
        require(founder_ != address(0), "zero founder");
        require(operator_ != address(0), "zero operator");
        // Roles distintos: ninguna clave sola controla todo.
        // run-10: el token tampoco puede ser ningun rol.
        require(treasury_ != msg.sender && founder_ != msg.sender
            && operator_ != msg.sender, "role is owner");
        require(treasury_ != founder_ && treasury_ != operator_
            && founder_ != operator_, "roles not distinct");
        require(gold_ != msg.sender && gold_ != treasury_
            && gold_ != founder_ && gold_ != operator_
            && gold_ != address(this), "gold is role");
        // run-12: ningun rol puede ser la propia economia.
        require(treasury_ != address(this)
            && founder_ != address(this)
            && operator_ != address(this)
            && msg.sender != address(this), "role is economy");
        gold = GhorzunGold(gold_);
        owner = msg.sender;
        operator = operator_;
        liquidityWallet = address(this);
        treasuryWallet = treasury_;
        founderWallet = founder_;
        // Pool virtual inicial: 100 ETH / 20.000 oro = 0,005 ETH/oro.
        reserveEth = 100 ether;
        reserveGold = 20_000 ether;
        packages.push(Package({gold: 20 ether, active: true}));
        packages.push(Package({gold: 110 ether, active: true}));
        packages.push(Package({gold: 240 ether, active: true}));
        // run-10: nace pausada; el owner siembra (msg.value
        // en el despliegue), fija minter y abre explicitamente.
        paused = true;
        emit OwnershipTransferred(address(0), msg.sender);
        emit ReservesSeeded(reserveEth, reserveGold);
        if (msg.value > 0) emit LiquiditySeeded(msg.sender, msg.value);
    }

    // ------------------------------------------------------------ vistas
    /// Precio spot en wei por 1 oro (1e18 unidades del token).
    function spotPriceWei() public view returns (uint256) {
        return (reserveEth * 1 ether) / reserveGold;
    }

    function packageCount() public view returns (uint256) {
        return packages.length;
    }

    /// Cotización exacta de un paquete AHORA: coste en wei, el
    /// reparto 60/30/10 de ese coste y el precio spot resultante.
    function quotePackage(uint8 packageId)
        public
        view
        returns (
            uint256 goldAmount,
            uint256 costWei,
            uint256 liquidityWei,
            uint256 treasuryWei,
            uint256 founderWei,
            uint256 spotPriceWeiAfter
        )
    {
        Package storage pkg = _package(packageId);
        require(pkg.active, "package inactive");
        goldAmount = pkg.gold;
        costWei = quoteGold(goldAmount);
        (liquidityWei, treasuryWei, founderWei) = _split(costWei);
        spotPriceWeiAfter =
            ((reserveEth + liquidityWei) * 1 ether) / (reserveGold - goldAmount);
    }

    /// Coste exacto (exact-out AMM) de comprar `goldAmount` de oro.
    function quoteGold(uint256 goldAmount) public view returns (uint256) {
        require(goldAmount > 0, "zero gold");
        require(goldAmount <= reserveGold - MIN_RESERVE_GOLD, "pool too shallow");
        // Redondeo hacia arriba: la cotización es el coste exacto.
        uint256 numerator = reserveEth * goldAmount;
        uint256 denominator = reserveGold - goldAmount;
        return (numerator + denominator - 1) / denominator;
    }

    function _split(uint256 costWei)
        internal
        view
        returns (uint256 liquidityWei, uint256 treasuryWei, uint256 founderWei)
    {
        liquidityWei = (costWei * liquidityBps) / BPS_DENOMINATOR;
        founderWei = (costWei * founderBps) / BPS_DENOMINATOR;
        // Tesorería se lleva el resto: el reparto suma exacto.
        treasuryWei = costWei - liquidityWei - founderWei;
    }

    function _package(uint8 packageId) internal view returns (Package storage) {
        require(packageId < packages.length, "bad package");
        return packages[packageId];
    }

    // ------------------------------------------------------------ compra
    /// Compra un paquete: mintea el oro al comprador y reparte el
    /// pago 60% liquidez / 30% tesorería / 10% fundador.
    /// `maxCostWei` es el tope que el comprador vio en la vista
    /// previa: si el precio se movió por encima, revierte y no
    /// se cobra nada. El exceso sobre el coste se devuelve.
    function buyPackage(uint8 packageId, uint256 maxCostWei, uint256 minGoldOut)
        external
        payable
        nonReentrant
    {
        require(!paused, "paused");
        _requireNotRoleWallet(msg.sender);
        require(packages[packageId].gold >= minGoldOut, "package changed");
        (, uint256 costWei, uint256 liquidityWei, uint256 treasuryWei, uint256 founderWei,) =
            quotePackage(packageId);
        require(costWei <= maxCostWei, "price moved");
        require(msg.value >= costWei, "underpaid");
        uint256 goldAmount = packages[packageId].gold;

        reserveEth += liquidityWei;
        reserveGold -= goldAmount;
        liquidityAccumulatedEth += liquidityWei;
        totalPackageGoldMinted += goldAmount;

        gold.mint(msg.sender, goldAmount, 0);
        if (liquidityWallet != address(this) && liquidityWei > 0) {
            _send(liquidityWallet, liquidityWei);
        }
        if (treasuryWei > 0) _send(treasuryWallet, treasuryWei);
        if (founderWei > 0) _send(founderWallet, founderWei);
        if (msg.value > costWei) _send(msg.sender, msg.value - costWei);

        emit PackagePurchased(
            msg.sender, packageId, goldAmount, costWei,
            liquidityWei, treasuryWei, founderWei, spotPriceWei()
        );
    }

    // ------------------------------------------------------------ quema
    /// Comprar un ítem en la tienda del juego quema el oro.
    function burnForItem(uint256 amount) external nonReentrant {
        _burn(msg.sender, amount, 0);
        emit GoldBurnedForItem(msg.sender, amount, spotPriceWei());
    }

    /// Construir/mejorar una sala (incluida la Fundición) quema oro.
    function burnForUpgrade(uint256 amount) external nonReentrant {
        _burn(msg.sender, amount, 1);
        emit GoldBurnedForUpgrade(msg.sender, amount, spotPriceWei());
    }

    function _burn(address player, uint256 amount, uint8 reason) internal {
        require(!paused, "paused");
        require(amount > 0, "zero amount");
        gold.burnFrom(player, amount, reason);
        totalGoldBurned += amount;
        // Escasez: la reserva virtual baja y el precio sube,
        // sin bajar nunca del minimo del pool. run-10: el
        // clamp se calcula ANTES de restar (amount puede
        // superar reserveGold y la resta revertia underflow).
        uint256 maxCut = reserveGold > MIN_RESERVE_GOLD
            ? reserveGold - MIN_RESERVE_GOLD : 0;
        reserveGold -= amount < maxCut ? amount : maxCut;
    }

    // ------------------------------------------------------------ fundición
    /// La Fundición mintea el oro producido, con el tope diario
    /// del nivel de la sala enforced en cadena (día UTC, máximo
    /// duro 12). Solo el operador del juego.
    function mintSmeltery(address player, uint256 amount, uint256 dailyCap, bytes32 creditId)
        external
        nonReentrant
    {
        require(msg.sender == operator, "not operator");
        require(!paused, "paused");
        require(player != address(0), "zero player");
        _requireNotRoleWallet(player);
        require(amount > 0, "zero amount");
        require(dailyCap > 0 && dailyCap <= SMELTERY_MAX_DAILY, "bad cap");
        uint256 day = block.timestamp / 1 days;
        require(creditId != bytes32(0), "zero credit id");
        require(!usedSmelteryCreditIds[creditId], "credit already used");
        usedSmelteryCreditIds[creditId] = true;
        uint256 mintedToday = smelteryMintedOn[player][day] + amount;
        require(mintedToday <= dailyCap, "daily cap");
        uint256 mintedGlobal = smelteryMintedGlobalOn[day] + amount;
        require(mintedGlobal <= SMELTERY_MAX_DAILY_GLOBAL, "global cap");
        smelteryMintedOn[player][day] = mintedToday;
        smelteryMintedGlobalOn[day] = mintedGlobal;
        totalSmelteryGoldMinted += amount;
        reserveGold += amount;
        gold.mint(player, amount, 1);
        emit SmelteryGoldMinted(player, amount, mintedToday, dailyCap);
    }

    // ------------------------------------------------------------ dueño
    function _requirePackageBounds(uint256 goldAmount) internal pure {
        require(goldAmount > 0 && goldAmount <= PACKAGE_MAX_GOLD, "package bounds");
    }

    function proposeAddPackage(uint256 goldAmount) external onlyOwner {
        _requirePackageBounds(goldAmount);
        require(packages.length < MAX_PACKAGES, "too many packages");
        _proposeConfig(keccak256(abi.encode("addPackage", goldAmount)));
    }

    function executeAddPackage(uint256 goldAmount) external onlyOwner {
        _consumeConfig(keccak256(abi.encode("addPackage", goldAmount)));
        _requirePackageBounds(goldAmount);
        require(packages.length < MAX_PACKAGES, "too many packages");
        packages.push(Package({gold: goldAmount, active: true}));
        emit PackageAdded(uint8(packages.length - 1), goldAmount);
    }

    function proposeSetPackage(uint8 packageId, uint256 goldAmount, bool active)
        external onlyOwner
    {
        _requirePackageBounds(goldAmount);
        _package(packageId);
        _proposeConfig(keccak256(abi.encode("setPackage", packageId, goldAmount, active)));
    }

    function executeSetPackage(uint8 packageId, uint256 goldAmount, bool active)
        external onlyOwner
    {
        _consumeConfig(keccak256(abi.encode("setPackage", packageId, goldAmount, active)));
        _requirePackageBounds(goldAmount);
        Package storage pkg = _package(packageId);
        pkg.gold = goldAmount;
        pkg.active = active;
        emit PackageUpdated(packageId, goldAmount, active);
    }

    /// Reparto configurable; debe sumar 100% (10000 bps).
    function _proposeConfig(bytes32 hash) internal {
        pendingConfig = PendingConfig({
            hash: hash, eta: block.timestamp + CONFIG_TIMELOCK});
    }
    function _consumeConfig(bytes32 hash) internal {
        require(pendingConfig.hash == hash, "no such proposal");
        require(block.timestamp >= pendingConfig.eta, "timelock");
        require(block.timestamp <= pendingConfig.eta + 7 days, "expired");
        delete pendingConfig;
    }
    function proposeSplit(uint256 l, uint256 tr, uint256 f) external onlyOwner {
        require(l + tr + f == BPS_DENOMINATOR, "split must sum 100%");
        require(l >= 5_000 && tr <= 4_000 && f <= 2_000, "split bounds");
        _proposeConfig(keccak256(abi.encode("split", l, tr, f)));
    }
    function executeSplit(uint256 l, uint256 tr, uint256 f) external onlyOwner {
        _consumeConfig(keccak256(abi.encode("split", l, tr, f)));
        liquidityBps = l; treasuryBps = tr; founderBps = f;
        emit SplitUpdated(l, tr, f);
    }

    function proposeWallets(address liquidity_, address treasury_, address founder_)
        external onlyOwner
    {
        require(liquidity_ != address(0), "zero liquidity");
        require(treasury_ != address(0), "zero treasury");
        require(founder_ != address(0), "zero founder");
        require(treasury_ != founder_ && treasury_ != owner
            && founder_ != owner && treasury_ != operator
            && founder_ != operator, "roles not distinct");
        require(liquidity_ != address(gold)
            && liquidity_ != owner && liquidity_ != operator
            && liquidity_ != treasury_ && liquidity_ != founder_,
            "roles not distinct");
        _requireNotSystem(treasury_);
        _requireNotSystem(founder_);
        _proposeConfig(keccak256(abi.encode(
            "wallets", liquidity_, treasury_, founder_)));
    }
    function executeWallets(address liquidity_, address treasury_, address founder_)
        external onlyOwner
    {
        _consumeConfig(keccak256(abi.encode(
            "wallets", liquidity_, treasury_, founder_)));
        require(liquidity_ != address(0) && treasury_ != address(0)
            && founder_ != address(0), "zero wallet");
        require(treasury_ != founder_ && treasury_ != owner
            && founder_ != owner && treasury_ != operator
            && founder_ != operator, "roles not distinct");
        require(liquidity_ != address(gold)
            && liquidity_ != owner && liquidity_ != operator
            && liquidity_ != treasury_ && liquidity_ != founder_,
            "roles not distinct");
        _requireNotSystem(treasury_);
        _requireNotSystem(founder_);
        liquidityWallet = liquidity_;
        treasuryWallet = treasury_;
        founderWallet = founder_;
        emit WalletsUpdated(liquidity_, treasury_, founder_);
    }

    function proposeOperator(address operator_) external onlyOwner {
        require(operator_ != address(0), "zero operator");
        require(operator_ != owner && operator_ != treasuryWallet
            && operator_ != founderWallet
            && operator_ != liquidityWallet, "roles not distinct");
        _requireNotSystem(operator_);
        _proposeConfig(keccak256(abi.encode("operator", operator_)));
    }
    function executeOperator(address operator_) external onlyOwner {
        _consumeConfig(keccak256(abi.encode("operator", operator_)));
        require(operator_ != address(0) && operator_ != owner
            && operator_ != treasuryWallet
            && operator_ != founderWallet
            && operator_ != liquidityWallet, "roles not distinct");
        _requireNotSystem(operator_);
        emit OperatorUpdated(operator, operator_);
        operator = operator_;
    }
    function claimPendingEth() external nonReentrant {
        _claimPendingEth(msg.sender);
    }

    /// v0.593 (run-8): retirar a otra wallet si la propia
    /// rechaza ETH.
    function claimPendingEthTo(address to) external nonReentrant {
        require(to != address(0), "zero to");
        _claimPendingEth(to);
    }

    function _claimPendingEth(address to) internal {
        uint256 amount = pendingEth[msg.sender];
        require(amount > 0, "nothing pending");
        pendingEth[msg.sender] = 0;
        totalPendingEth -= amount;
        (bool ok,) = payable(to).call{value: amount}("");
        require(ok, "send failed");
    }

    // run-14: seedReserves ELIMINADA. Era instantanea, sin
    // cotas ni timelock: el owner podia re-anclar a
    // 1 wei / 100.000 oro antes de la primera compra y el
    // paquete de 240 oro costaba 1 wei (~98.000 oro por
    // ~0,4 ETH en compras repetidas). Ningun script/flujo la
    // usaba (solo un test): el ancla queda fija en el
    // constructor (100 ETH / 20.000 oro = 0,005 ETH/oro) y
    // solo la mueve la curva (compras/quemas/fundicion).

    /// Retirar ETH de liquidez acumulado en el contrato (solo si
    /// la liquidez se quedó aquí). run-13: no baja reserveEth.
    function proposeWithdrawLiquidity(uint256 amountWei) external onlyOwner {
        require(amountWei > 0, "zero amount");
        pendingWithdrawAmount = amountWei;
        pendingWithdrawEta = block.timestamp + WITHDRAW_TIMELOCK;
    }

    function cancelWithdrawLiquidity() external onlyOwner {
        pendingWithdrawAmount = 0;
        pendingWithdrawEta = 0;
    }

    /// v0.460 (run-7 #15): timelock 7d, max 10% del disponible
    /// (balance menos pendingEth ajeno), suelo de cobertura
    /// 70% del pasivo teorico, destino tesoreria, cooldown.
    function executeWithdrawLiquidity() external onlyOwner nonReentrant {
        require(pendingWithdrawAmount > 0, "no proposal");
        require(block.timestamp >= pendingWithdrawEta, "timelock");
        require(block.timestamp <= pendingWithdrawEta + 7 days, "expired");
        require(lastLiquidityWithdrawAt == 0
            || block.timestamp >= lastLiquidityWithdrawAt + WITHDRAW_COOLDOWN,
            "cooldown");
        uint256 amountWei = pendingWithdrawAmount;
        pendingWithdrawAmount = 0;
        pendingWithdrawEta = 0;
        uint256 available = address(this).balance > totalPendingEth
            ? address(this).balance - totalPendingEth : 0;
        require(amountWei <= available / 10, "over 10% available");
        require(amountWei < reserveEth, "would drain pool");
        uint256 liability = (gold.totalSupply() * spotPriceWei() / 1 ether) * 7_000 / BPS_DENOMINATOR;
        require(available - amountWei >= liability, "coverage floor");
        // run-13: reserveEth no se desinfla al retirar (como
        // BankV5+); el suelo de pasivo neto calculado antes
        // manda y el spot no baja para crear nuevo excedente.
        lastLiquidityWithdrawAt = block.timestamp;
        _send(treasuryWallet, amountWei);
        emit LiquidityWithdrawn(treasuryWallet, amountWei);
    }

    function setPaused(bool paused_) external onlyOwner {
        paused = paused_;
        emit PausedChanged(paused_);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        require(newOwner != address(0), "zero owner");
        require(newOwner != operator && newOwner != treasuryWallet
            && newOwner != founderWallet
            && newOwner != liquidityWallet, "roles not distinct");
        _requireNotSystem(newOwner);
        pendingOwner = newOwner;
        pendingOwnerEta = block.timestamp + 7 days;
    }

    function acceptOwnership() external {
        require(msg.sender == pendingOwner, "not pending owner");
        require(block.timestamp <= pendingOwnerEta, "pending owner expired");
        // run-10: distinctness se revalida al aceptar (los
        // roles pudieron rotar tras la propuesta).
        require(pendingOwner != operator
            && pendingOwner != treasuryWallet
            && pendingOwner != founderWallet
            && pendingOwner != liquidityWallet, "roles not distinct");
        _requireNotSystem(pendingOwner);
        delete pendingConfig;
        pendingWithdrawAmount = 0;
        pendingWithdrawEta = 0;
        pendingOwnerEta = 0;
        emit OwnershipTransferred(owner, pendingOwner);
        owner = pendingOwner;
        pendingOwner = address(0);
    }

    function _send(address to, uint256 amountWei) internal {
        (bool ok,) = payable(to).call{value: amountWei}("");
        if (!ok) {
            pendingEth[to] += amountWei;
            totalPendingEth += amountWei;
        }
    }

    receive() external payable {}
}
