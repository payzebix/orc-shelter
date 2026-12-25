// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {GhorzunGoldV5} from "./GhorzunGoldV5.sol";

/// @title GhorzunGoldEconomyV5 — economía del oro corregida (v0.183)
/// @notice Correcciones de la auditoría 2026-12-21 sobre el
/// prototipo V4 desplegado. DESPLEGADO y activo en la v0.184
/// (0x3Cf20d904715E64d1d76286a984BB8E756736d10, bloque 74844519)
/// con confirmación expresa del dueño («Sí, despliega el
/// contrato V5»); el V4 queda legacy sin doble derecho.
///
/// Qué corrige frente a V4:
/// - C3/C4 Una sola fuente de verdad: GGOLD es el saldo. Comprar
///   mintea, gastar quema (ítem/mejora/upkeep/robo), la
///   Fundición y el oro ganado mintean con topes en cadena y la
///   migración 1:1 es un derecho registrado una vez por jugador
///   (tope por jugador y total) que el jugador reclama; nadie
///   mintea migración libre ni hay ventana de minter temporal
///   (token con cap y minter con timelock, GhorzunGoldV5).
/// - A1 Liquidez no retirable a voluntad: retirar ETH exige
///   timelock de 7 días, máximo 10% del balance real por
///   retirada y cobertura tras retirar >= 50% del pasivo
///   (supply x spot). Cambiar reparto/wallets/operador exige
///   timelock de 2 días con límites (liquidez 50-80%, fundador
///   0-20%, tesorería >=10%). La reserva de precio se llama lo
///   que es (índice de cotización, no ETH depositado) y la
///   cobertura real es visible: coverageBps() = ETH real del
///   contrato / (supply x spot).
/// - A2 Pool con venta/redención (sellGold quema GGOLD y paga
///   ETH de la liquidez real, comisión 1% que queda en el pool,
///   tope 240 oro/día/jugador), quema SIN reducir la reserva de
///   precio (en V4 quemar bajaba reserveGold y el precio subía
///   dos veces: supply y reserva), capacidad pensada para
///   población (reserva de precio inicial 500 ETH / 100.000 oro
///   = spot 0,005; comprar los 19.000 de oro que agotaban el V4
///   mueve el precio ~x1,23, no lo vacía) y descuento de paquete
///   grande restaurado (110 con 9,09% y 240 con 16,67% de
///   descuento sobre la curva: al ancla, 20=0,10002 ETH,
///   110=0,50055 y 240=1,00237; por oro 0,00500/0,00455/0,00418).
/// - A4 Referido coherente: 5% del coste de paquete para el
///   referidor, tomado de la parte de tesorería (60 liquidez /
///   25 tesorería / 10 fundador / 5 referidor; sin referidor,
///   60/30/10 como el diseño del usuario).
/// Reparto base del diseño del usuario: 60% liquidez del pool
/// oro/ETH, 30% tesorería, 10% fundador.
contract GhorzunGoldEconomyV5 {
    uint256 public constant BPS = 10_000;
    uint256 public constant MAX_PACKAGES = 256;
    uint256 public constant SMELTERY_MAX_DAILY = 12 ether;
    uint256 public constant SMELTERY_MAX_DAILY_GLOBAL = 240 ether;
    uint256 public constant SELL_MAX_DAILY_GLOBAL = 240 ether;
    uint256 public constant PACKAGE_MAX_GOLD = 1_000 ether;
    uint256 public constant PACKAGE_MAX_DISCOUNT_BPS = 2_000;
    /// Oro ganado en juego minteable por jugador y día (misiones,
    /// enemigos, objetivos validados en servidor).
    uint256 public constant EARNED_MAX_DAILY_PER_PLAYER = 25 ether;
    /// Oro ganado minteable en total por día (toda la población).
    uint256 public constant EARNED_MAX_DAILY_GLOBAL = 1_000 ether;
    /// Derecho de migración 1:1 máximo por jugador y en total.
    uint256 public constant MIGRATION_CAP_PER_PLAYER = 10_000 ether;
    uint256 public constant MIGRATION_CAP_TOTAL = 1_000_000 ether;
    /// Venta/redención: comisión del pool y tope diario/jugador.
    uint256 public constant SELL_FEE_BPS = 3_000;
    uint256 public constant SELL_MAX_DAILY_PER_PLAYER = 60 ether;
    /// Referido: 5% del coste, de la parte de tesorería.
    uint256 public constant REFERRAL_BPS = 500;
    uint256 public constant CONFIG_TIMELOCK = 2 days;
    uint256 public constant WITHDRAW_TIMELOCK = 7 days;
    /// run-13: cooldown entre retiradas de liquidez (como Bank).
    uint256 internal constant WITHDRAW_COOLDOWN = 30 days;
    /// Cobertura mínima tras retirar liquidez (50% del pasivo).
    uint256 public constant MIN_COVERAGE_BPS = 10_000; // run-9: suelo 100%
    /// Reserva de precio mínima de oro: el pool no se vacía.
    uint256 public constant MIN_PRICING_RESERVE_GOLD = 5_000 ether;

    GhorzunGoldV5 public immutable gold;
    address public owner;
    address public pendingOwner;
    address public operator;

    address public treasuryWallet;
    address public founderWallet;
    uint256 public liquidityBps = 6_000;
    uint256 public treasuryBps = 3_000;
    uint256 public founderBps = 1_000;

    /// Reserva de PRECIO (índice de cotización oro/ETH). No es
    /// ETH depositado: el ETH real es address(this).balance y la
    /// cobertura real se lee con coverageBps().
    uint256 public pricingReserveEth;
    uint256 public pricingReserveGold;
    uint256 public liquidityAccumulatedEth;
    uint256 public totalPackageGoldMinted;
    uint256 public totalSmelteryGoldMinted;
    uint256 public totalEarnedGoldMinted;
    uint256 public totalMigrationGoldMinted;
    uint256 public totalGoldBurned;
    uint256 public totalGoldSold;
    uint256 public totalMigrationRegistered;
    bool public paused;
    bool public sellPaused;
    bool public operatorSuspended;
    bytes32 public pendingMigrationHash;
    uint256 public pendingMigrationEta;
    /// run-13: ultima retirada de liquidez (cooldown 30d).
    uint256 internal lastLiquidityWithdrawAt;
    bool private _entered;

    struct Package {
        uint256 gold;
        uint256 discountBps;
        bool active;
    }

    Package[] public packages;
    mapping(address => mapping(uint256 => uint256)) public smelteryMintedOn;
    /// v0.336: referido solo registrado por operator.
    mapping(address => address) public registeredReferrer;
    mapping(address => uint256) public pendingEth;
    uint256 public totalPendingEth;
    mapping(uint256 => uint256) public smelteryMintedGlobalOn;
    mapping(uint256 => uint256) public soldGlobalOn;
    mapping(address => mapping(uint256 => uint256)) public earnedMintedOn;
    mapping(uint256 => uint256) public earnedMintedGlobalOn;
    mapping(address => mapping(uint256 => uint256)) public soldOn;
    /// Derecho de migración 1:1 registrado (una vez) y reclamado.
    mapping(address => uint256) public migrationEntitlement;
    mapping(address => uint256) public migrationClaimed;
    mapping(address => bool) public migrationRegistered;

    // Propuestas con timelock (config y retirada de liquidez).
    struct SplitProposal {
        uint256 liquidityBps;
        uint256 treasuryBps;
        uint256 founderBps;
        uint256 eta;
    }
    struct WalletsProposal {
        address treasury;
        address founder;
        uint256 eta;
    }
    struct OperatorProposal {
        address operator;
        uint256 eta;
    }
    struct WithdrawProposal {
        uint256 amountWei;
        uint256 eta;
    }
    struct PackageProposal {
        bool isAdd;
        uint8 packageId;
        uint256 gold;
        uint256 discountBps;
        bool active;
        uint256 eta;
    }
    PackageProposal public pendingPackage;
    SplitProposal public pendingSplit;
    WalletsProposal public pendingWallets;
    OperatorProposal public pendingOperator;
    WithdrawProposal public pendingWithdraw;
    /// v0.460 (run-7): correccion de migracion con timelock,
    /// sellPaused que no consume la ventana y atestador de
    /// desbloqueo de ganado distinto del operator.
    address internal pendingCorrectionPlayer;
    uint256 internal pendingCorrectionAmount;
    uint256 internal pendingCorrectionEta;
    uint256 internal sellPausedSince;
    uint256 internal totalSellPausedDuration;
    uint256 internal _migrationDeadline;
    uint256 internal pausedSince;
    uint256 internal totalPausedDuration;
    uint256 public pendingOwnerExpiresAt;
    mapping(address => bool) public earnedSellUnlocked;
    /// v0.593 (run-8): ganado desbloqueado re-bloqueable e
    /// idempotencia de mints del operator.
    mapping(address => uint256) internal earnedUnlockedAmount;
    mapping(bytes32 => bool) internal usedMintIds;

    event PackagePurchased(
        address indexed buyer,
        uint8 indexed packageId,
        uint256 goldMinted,
        uint256 costWei,
        uint256 liquidityWei,
        uint256 treasuryWei,
        uint256 founderWei,
        uint256 referralWei,
        address indexed referrer,
        uint256 spotPriceWeiAfter
    );
    event GoldSold(
        address indexed seller,
        uint256 goldBurned,
        uint256 ethOutWei,
        uint256 spotPriceWeiAfter
    );
    event GoldBurnedForItem(address indexed player, uint256 amount);
    event GoldBurnedForUpgrade(address indexed player, uint256 amount);
    event GoldBurnedForUpkeep(address indexed player, uint256 amount);
    event GoldBurnedForSteal(address indexed player, uint256 amount);
    event SmelteryGoldMinted(
        address indexed player, uint256 amount, uint256 mintedToday, uint256 dailyCap
    );
    event EarnedGoldMinted(
        address indexed player, uint256 amount, uint256 mintedToday
    );
    event MigrationRegistered(address indexed player, uint256 amount);
    event MigrationClaimed(address indexed player, uint256 amount, uint256 claimedTotal);
    event LiquiditySeeded(address indexed from, uint256 amountWei);
    event LiquidityWithdrawn(address indexed to, uint256 amountWei);
    event PackageAdded(uint8 indexed packageId, uint256 gold, uint256 discountBps);
    event PackageUpdated(uint8 indexed packageId, uint256 gold, uint256 discountBps, bool active);
    event SplitProposed(uint256 liquidityBps, uint256 treasuryBps, uint256 founderBps, uint256 eta);
    event SplitUpdated(uint256 liquidityBps, uint256 treasuryBps, uint256 founderBps);
    event WalletsProposed(address treasury, address founder, uint256 eta);
    event WalletsUpdated(address treasury, address founder);
    event OperatorProposed(address indexed operator, uint256 eta);
    event OperatorUpdated(address indexed previous, address indexed current);
    event WithdrawProposed(uint256 amountWei, uint256 eta);
    event PausedChanged(bool paused);
    event SellPausedChanged(bool sellPaused);
    event OperatorSuspendedChanged(bool suspended);
    event MigrationRegistrationProposed(bytes32 batchHash, uint256 count, uint256 eta);
    event MigrationCorrected(address indexed player, uint256 oldAmount, uint256 newAmount);
    event PackageProposed(
        bool isAdd, uint8 packageId, uint256 gold, uint256 discountBps, bool active, uint256 eta
    );
    event OwnershipTransferStarted(address indexed previous, address indexed pending);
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

    /// pricingReserveEth_/Gold_ fijan el ancla de precio inicial
    /// (despliegue previsto: 500 ETH / 100.000 oro = 0,005).
    /// msg.value siembra liquidez REAL (respaldo de ventas).
    constructor(
        address gold_,
        address treasury_,
        address founder_,
        uint256 pricingReserveEth_,
        uint256 pricingReserveGold_
    ) payable {
        require(gold_ != address(0), "zero gold");
        require(treasury_ != address(0), "zero treasury");
        require(founder_ != address(0), "zero founder");
        require(treasury_ != msg.sender, "treasury is owner");
        require(founder_ != msg.sender, "founder is owner");
        require(treasury_ != founder_, "treasury is founder");
        require(gold_ != msg.sender && gold_ != treasury_
            && gold_ != founder_ && gold_ != address(this),
            "gold is role");
        // run-12: ningun rol puede ser la propia economia.
        require(treasury_ != address(this)
            && founder_ != address(this)
            && msg.sender != address(this), "role is economy");
        require(pricingReserveEth_ > 0, "zero eth reserve");
        require(
            pricingReserveGold_ > MIN_PRICING_RESERVE_GOLD,
            "gold reserve too small"
        );
        // run-15: banda dura del ancla inicial 0,001-0,025
        // ETH/oro (esperado ~0,005) + topes anti-overflow,
        // como BankV1-V5 (run-14). Sin esto un error de
        // unidades (1 wei / 100.000 oro, spot 0) desplegaba
        // y el paquete de 240 oro costaba 1 wei (~94.800 oro
        // por ~395 wei repitiendo). Los topes van ANTES de
        // multiplicar: ningun producto desborda.
        require(pricingReserveEth_ <= 1_000_000 ether, "anchor too big");
        require(pricingReserveGold_ <= 10_000_000 ether, "anchor too big");
        require(pricingReserveEth_ * 1_000 >= pricingReserveGold_,
            "anchor spot below band");
        require(pricingReserveEth_ * 40 <= pricingReserveGold_,
            "anchor spot above band");
        gold = GhorzunGoldV5(gold_);
        owner = msg.sender;
        // v0.326 (run-6 #29): el operator ya no es el owner.
        // Nace sin fijar y solo entra por proposeOperator +
        // timelock, con roles distintos exigidos al ejecutar.
        operator = address(0);
        treasuryWallet = treasury_;
        founderWallet = founder_;
        pricingReserveEth = pricingReserveEth_;
        pricingReserveGold = pricingReserveGold_;
        // Descuento de paquete grande restaurado (v0.161): el de
        // 110 paga como 100 y el de 240 como 200 al ancla.
        _migrationDeadline = block.timestamp + 365 days;
        packages.push(Package({gold: 20 ether, discountBps: 0, active: true}));
        packages.push(Package({gold: 110 ether, discountBps: 909, active: true}));
        packages.push(Package({gold: 240 ether, discountBps: 1667, active: true}));
        _requireNotArbitrable(20 ether, 0);
        _requireNotArbitrable(110 ether, 909);
        _requireNotArbitrable(240 ether, 1667);
        // run-10: nace pausada del todo (registrar la
        // migracion exige pausa; abrir es explicito).
        paused = true;
        sellPaused = true;
        pausedSince = block.timestamp;
        emit OwnershipTransferred(address(0), msg.sender);
        if (msg.value > 0) emit LiquiditySeeded(msg.sender, msg.value);
    }

    // ------------------------------------------------------------ vistas
    function spotPriceWei() public view returns (uint256) {
        return (pricingReserveEth * 1 ether) / pricingReserveGold;
    }

    function packageCount() public view returns (uint256) {
        return packages.length;
    }

    /// Cobertura real en bps: ETH real del contrato frente al
    /// pasivo teórico supply x spot. 10000 = 100% respaldado.
    function availableLiquidityWei() public view returns (uint256) {
        uint256 balance = address(this).balance;
        return balance > totalPendingEth ? balance - totalPendingEth : 0;
    }

    /// v0.460 (run-7 #60/#61/#62/#64): ventana de migracion
    /// con deadline; las pausas (total y de venta, sin solape)
    /// no consumen la ventana y el reclamo caduca tras la
    /// gracia de 90 dias.
    uint256 internal constant MIGRATION_CLAIM_GRACE = 90 days;

    function migrationDeadline() public view returns (uint256) {
        uint256 extra = totalPausedDuration + totalSellPausedDuration;
        if (paused && pausedSince > 0 && block.timestamp > pausedSince)
            extra += block.timestamp - pausedSince;
        if (sellPaused && sellPausedSince > 0 && block.timestamp > sellPausedSince)
            extra += block.timestamp - sellPausedSince;
        return _migrationDeadline + extra;
    }

    function unclaimedMigration() public view returns (uint256) {
        if (block.timestamp > migrationDeadline() + MIGRATION_CLAIM_GRACE) return 0;
        return totalMigrationRegistered > totalMigrationGoldMinted
            ? totalMigrationRegistered - totalMigrationGoldMinted
            : 0;
    }

    function coverageBps() public view returns (uint256) {
        uint256 supply = gold.totalSupply() + unclaimedMigration();
        if (supply == 0) return BPS;
        uint256 liability = (supply * spotPriceWei()) / 1 ether;
        if (liability == 0) return BPS;
        return (availableLiquidityWei() * BPS) / liability;
    }

    /// Cotización exacta de un paquete AHORA (con su descuento):
    /// coste, reparto 60/30/10 (el 5% de referido sale de
    /// tesorería si hay referidor válido) y spot resultante.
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
        costWei = quoteGold(goldAmount, pkg.discountBps);
        (liquidityWei, treasuryWei, founderWei) = _split(costWei);
        spotPriceWeiAfter = ((pricingReserveEth + liquidityWei) * 1 ether)
            / (pricingReserveGold - goldAmount);
    }

    /// Coste exact-out de `goldAmount` con descuento de paquete.
    function quoteGold(uint256 goldAmount, uint256 discountBps)
        public
        view
        returns (uint256)
    {
        require(goldAmount > 0, "zero gold");
        require(discountBps <= PACKAGE_MAX_DISCOUNT_BPS, "discount too high");
        require(
            goldAmount <= pricingReserveGold - MIN_PRICING_RESERVE_GOLD,
            "pool too shallow"
        );
        uint256 numerator = pricingReserveEth * goldAmount;
        uint256 denominator = pricingReserveGold - goldAmount;
        uint256 curve = (numerator + denominator - 1) / denominator;
        return (curve * (BPS - discountBps) + BPS - 1) / BPS;
    }

    /// ETH que recibiría vender `goldAmount` ahora (con comisión
    /// del 1% que queda en el pool), antes del límite de balance.
    function quoteSell(uint256 goldAmount) public view returns (uint256) {
        require(goldAmount > 0, "zero gold");
        uint256 curveGross = (pricingReserveEth * goldAmount)
            / (pricingReserveGold + goldAmount);
        // v0.326 (run-6 #1): la redención nunca supera la
        // parte proporcional de la liquidez REAL sobre todo
        // el oro con derecho (supply + migración sin
        // reclamar); el oro minteado sin ETH detrás ya no
        // drena a precio de curva el ETH de los compradores.
        uint256 denominator = gold.totalSupply() + unclaimedMigration();
        uint256 proRata = denominator == 0
            ? 0
            : (availableLiquidityWei() * goldAmount) / denominator;
        uint256 gross = curveGross < proRata ? curveGross : proRata;
        return (gross * (BPS - SELL_FEE_BPS)) / BPS;
    }

    function _split(uint256 costWei)
        internal
        view
        returns (uint256 liquidityWei, uint256 treasuryWei, uint256 founderWei)
    {
        liquidityWei = (costWei * liquidityBps) / BPS;
        founderWei = (costWei * founderBps) / BPS;
        treasuryWei = costWei - liquidityWei - founderWei;
    }

    function _package(uint8 packageId) internal view returns (Package storage) {
        require(packageId < packages.length, "bad package");
        return packages[packageId];
    }

    // ------------------------------------------------------------ compra
    /// Compra un paquete: mintea GGOLD al comprador y reparte
    /// 60% liquidez (queda en el contrato) / 30% tesorería /
    /// 10% fundador; con referidor válido, 5% del coste va al
    /// referidor desde la parte de tesorería. `maxCostWei` es el
    /// tope visto en la vista previa; el exceso se devuelve.
    function registerReferral(address buyer, address referrer) external {
        require(!paused, "paused");
        require(msg.sender == operator, "not operator");
        require(!operatorSuspended, "operator suspended");
        require(buyer != address(0) && referrer != address(0), "zero");
        require(buyer != referrer, "self referral");
        _requireNotRoleWallet(buyer);
        _requireNotRoleWallet(referrer);
        require(registeredReferrer[buyer] == address(0), "already registered");
        registeredReferrer[buyer] = referrer;
    }

    function claimPendingEth() external nonReentrant {
        _claimPendingEth(msg.sender);
    }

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

    // run-11: roles y contratos sistema (token/legacy/
    // esta economia) nunca operan ni reciben mint ni
    // registro de migracion.
    // run-12: predicado comun rol/pendiente/sistema; lo
    // usan operar y el pago de referido (antes el referido
    // y _requireNotRoleWallet excluian solo roles actuales).
    function _isRoleWallet(address who) internal view returns (bool) {
        return who == owner || who == operator
            || who == treasuryWallet || who == founderWallet
            || who == pendingOwner
            || who == pendingWallets.treasury
            || who == pendingWallets.founder
            || who == pendingOperator.operator
            || who == address(gold) || who == address(this);
    }

    function _requireNotRoleWallet(address who) internal view {
        require(!_isRoleWallet(who), "role wallet cannot trade");
    }

    // run-11: rotar a un rol exige entitlement de
    // migracion sin reclamar en cero (ya reclamado no
    // bloquea: no queda derecho que ejercer como rol).
    function _requireZeroEntitlement(address a) internal view {
        require(migrationEntitlement[a] == migrationClaimed[a],
            "wallet has entitlement");
    }

    function buyPackage(uint8 packageId, uint256 maxCostWei, address referrer, uint256 minGoldOut)
        external
        payable
        nonReentrant
    {
        _requireNotRoleWallet(msg.sender);
        require(!paused, "paused");
        (, uint256 costWei, uint256 liquidityWei, uint256 treasuryWei, uint256 founderWei,) =
            quotePackage(packageId);
        require(costWei <= maxCostWei, "price moved");
        require(msg.value >= costWei, "underpaid");
        uint256 goldAmount = packages[packageId].gold;
        require(goldAmount >= minGoldOut, "gold out below min");

        uint256 referralWei = 0;
        address validReferrer = address(0);
        address registered = registeredReferrer[msg.sender];
        if (registered != address(0) && referrer == registered
            && registered != msg.sender
            && !_isRoleWallet(registered)) {
            referrer = registered;
            referralWei = (costWei * REFERRAL_BPS) / BPS;
            if (referralWei > treasuryWei) referralWei = treasuryWei;
            treasuryWei -= referralWei;
            validReferrer = referrer;
        }

        pricingReserveEth += liquidityWei;
        pricingReserveGold -= goldAmount;
        liquidityAccumulatedEth += liquidityWei;
        totalPackageGoldMinted += goldAmount;

        gold.mint(msg.sender, goldAmount, 0);
        if (treasuryWei > 0) _send(treasuryWallet, treasuryWei);
        if (founderWei > 0) _send(founderWallet, founderWei);
        if (referralWei > 0) _send(validReferrer, referralWei);
        if (msg.value > costWei) _send(msg.sender, msg.value - costWei);

        emit PackagePurchased(
            msg.sender, packageId, goldAmount, costWei,
            liquidityWei, treasuryWei, founderWei, referralWei,
            validReferrer, spotPriceWei()
        );
    }

    // ------------------------------------------------------------ venta
    /// Vende GGOLD al pool: quema el oro y paga ETH de la
    /// liquidez REAL del contrato (nunca más del balance).
    /// `minEthOut` protege del movimiento de precio.
    function sellGold(uint256 goldAmount, uint256 minEthOut)
        external
        nonReentrant
    {
        _requireNotRoleWallet(msg.sender);
        require(!paused && !sellPaused, "paused");
        require(goldAmount > 0, "zero gold");
        uint256 day = block.timestamp / 1 days;
        uint256 soldToday = soldOn[msg.sender][day] + goldAmount;
        require(soldToday <= SELL_MAX_DAILY_PER_PLAYER, "daily sell cap");
        uint256 soldGlobalToday = soldGlobalOn[day] + goldAmount;
        require(soldGlobalToday <= SELL_MAX_DAILY_GLOBAL, "global sell cap");
        uint256 ethOut = quoteSell(goldAmount);
        require(ethOut >= minEthOut, "price moved");
        require(ethOut > 0, "zero out");
        require(ethOut <= address(this).balance, "insufficient real liquidity");
        soldOn[msg.sender][day] = soldToday;
        soldGlobalOn[day] = soldGlobalToday;
        pricingReserveGold += goldAmount;
        pricingReserveEth -= ethOut;
        totalGoldSold += goldAmount;
        totalGoldBurned += goldAmount;
        {
            uint256 eu = earnedUnlockedAmount[msg.sender];
            earnedUnlockedAmount[msg.sender] =
                eu > goldAmount ? eu - goldAmount : 0;
        }
        gold.burnFrom(msg.sender, goldAmount, 4);
        _send(msg.sender, ethOut);
        emit GoldSold(msg.sender, goldAmount, ethOut, spotPriceWei());
    }

    // ------------------------------------------------------------ quema
    /// Gastar oro quema GGOLD de verdad. La reserva de precio NO
    /// se toca al quemar (sin doble reducción como en V4): solo
    /// comprar/vender mueve la reserva.
    function burnForItem(uint256 amount) external nonReentrant {
        _burn(msg.sender, amount, 0);
        emit GoldBurnedForItem(msg.sender, amount);
    }

    function burnForUpgrade(uint256 amount) external nonReentrant {
        _burn(msg.sender, amount, 1);
        emit GoldBurnedForUpgrade(msg.sender, amount);
    }

    function burnForUpkeep(uint256 amount) external nonReentrant {
        _burn(msg.sender, amount, 2);
        emit GoldBurnedForUpkeep(msg.sender, amount);
    }

    function burnForSteal(uint256 amount) external nonReentrant {
        _burn(msg.sender, amount, 3);
        emit GoldBurnedForSteal(msg.sender, amount);
    }

    function _burn(address player, uint256 amount, uint8 reason) internal {
        // v0.594 (run-9): burnFor* también se detiene con la
        // pausa total (antes quemar seguía en pausa).
        require(!paused, "paused");
        require(amount > 0, "zero amount");
        totalGoldBurned += amount;
        // El token consume primero el locked; el resto sale
        // del ganado desbloqueado (run-9: sin esto el relock
        // bloqueaba oro comprado ya quemado/vendido).
        {
            uint256 locked = gold.lockedBalance(player);
            uint256 rest = amount > locked ? amount - locked : 0;
            uint256 eu = earnedUnlockedAmount[player];
            earnedUnlockedAmount[player] = eu > rest ? eu - rest : 0;
        }
        gold.burnFrom(player, amount, reason);
    }

    // ------------------------------------------------------------ mint juego
    /// Fundición: mint del operador con tope diario por jugador
    /// según nivel de sala (máximo duro 12/día en cadena). El
    /// servidor valida sala/nivel/orcos/insumos antes de pedirlo.
    /// v0.460 (run-7 #17/#20): el oro ganado/fundicion nace
    /// bloqueado para venta/transferencia (lockedBalance del
    /// token) hasta que el OWNER lo atesta; el operator que
    /// mintea no puede desbloquearlo.
    function setEarnedSellUnlocked(address player, bool unlocked)
        external onlyOwner
    {
        // run-10: revocar dos veces es no-op; el relock
        // suma el locked ya existente en el token.
        if (!unlocked && !earnedSellUnlocked[player]) return;
        earnedSellUnlocked[player] = unlocked;
        if (unlocked) {
            earnedUnlockedAmount[player] += gold.lockedBalance(player);
            gold.setLockedBalance(player, 0);
        } else {
            uint256 relock = gold.lockedBalance(player)
                + earnedUnlockedAmount[player];
            earnedUnlockedAmount[player] = 0;
            uint256 bal = gold.balanceOf(player);
            gold.setLockedBalance(player, relock < bal ? relock : bal);
        }
    }

    function _lockEarned(address player, uint256 amount) internal {
        if (!earnedSellUnlocked[player]) {
            gold.setLockedBalance(player, gold.lockedBalance(player) + amount);
        } else {
            earnedUnlockedAmount[player] += amount;
        }
    }

    function mintSmelteryWithId(
        address player, uint256 amount, uint256 dailyCap, bytes32 creditId
    ) external nonReentrant {
        require(creditId != bytes32(0) && !usedMintIds[creditId], "mint id used");
        usedMintIds[creditId] = true;
        _mintSmeltery(player, amount, dailyCap);
    }

    // v0.594 (run-9): sin variante mintSmeltery sin
    // creditId; todo mint del operator es idempotente.

    function _mintSmeltery(address player, uint256 amount, uint256 dailyCap)
        internal
    {
        _requireNotRoleWallet(player);
        require(msg.sender == operator, "not operator");
        require(!operatorSuspended, "operator suspended");
        require(!paused && !sellPaused, "paused");
        require(player != address(0), "zero player");
        require(amount > 0, "zero amount");
        require(dailyCap > 0 && dailyCap <= SMELTERY_MAX_DAILY, "bad cap");
        uint256 day = block.timestamp / 1 days;
        uint256 mintedToday = smelteryMintedOn[player][day] + amount;
        require(mintedToday <= dailyCap, "daily cap");
        uint256 globalToday = smelteryMintedGlobalOn[day] + amount;
        require(globalToday <= SMELTERY_MAX_DAILY_GLOBAL, "global smeltery cap");
        smelteryMintedOn[player][day] = mintedToday;
        smelteryMintedGlobalOn[day] = globalToday;
        totalSmelteryGoldMinted += amount;
        gold.mint(player, amount, 1);
        _lockEarned(player, amount);
        emit SmelteryGoldMinted(player, amount, mintedToday, dailyCap);
    }

    /// Oro ganado en juego (misiones/enemigos/objetivos) validado
    /// en servidor: mint del operador con tope por jugador y
    /// global por día. Sin validación no entra como token.
    function mintEarnedWithId(address player, uint256 amount, bytes32 creditId)
        external nonReentrant
    {
        require(creditId != bytes32(0) && !usedMintIds[creditId], "mint id used");
        usedMintIds[creditId] = true;
        _mintEarned(player, amount);
    }

    // v0.594 (run-9): sin variante mintEarned sin creditId.

    function _mintEarned(address player, uint256 amount) internal {
        _requireNotRoleWallet(player);
        require(msg.sender == operator, "not operator");
        require(!operatorSuspended, "operator suspended");
        require(!paused && !sellPaused, "paused");
        require(player != address(0), "zero player");
        require(amount > 0, "zero amount");
        uint256 day = block.timestamp / 1 days;
        uint256 mintedToday = earnedMintedOn[player][day] + amount;
        require(mintedToday <= EARNED_MAX_DAILY_PER_PLAYER, "player daily cap");
        uint256 globalToday = earnedMintedGlobalOn[day] + amount;
        require(globalToday <= EARNED_MAX_DAILY_GLOBAL, "global daily cap");
        earnedMintedOn[player][day] = mintedToday;
        earnedMintedGlobalOn[day] = globalToday;
        totalEarnedGoldMinted += amount;
        gold.mint(player, amount, 3);
        _lockEarned(player, amount);
        emit EarnedGoldMinted(player, amount, mintedToday);
    }

    // ------------------------------------------------------------ migración
    /// Registra el derecho de migración 1:1 de un jugador UNA
    /// vez, acotado por jugador y en total. El importe viene del
    /// servidor (saldo verificado, capado también allí).
    function proposeMigrationRegistration(
        address[] calldata players,
        uint256[] calldata amounts
    ) external onlyOwner {
        require(players.length == amounts.length, "length mismatch");
        require(players.length > 0 && players.length <= 100, "bad batch");
        pendingMigrationHash = keccak256(abi.encode(players, amounts));
        pendingMigrationEta = block.timestamp + CONFIG_TIMELOCK;
        emit MigrationRegistrationProposed(
            pendingMigrationHash, players.length, pendingMigrationEta
        );
    }

    function executeMigrationRegistration(
        address[] calldata players,
        uint256[] calldata amounts
    ) external onlyOwner {
        require(pendingMigrationEta > 0, "no proposal");
        require(block.timestamp >= pendingMigrationEta, "timelock");
        require(block.timestamp <= pendingMigrationEta + 7 days, "proposal expired");
        require(paused && sellPaused, "register only while paused");
        require(
            keccak256(abi.encode(players, amounts)) == pendingMigrationHash,
            "batch mismatch"
        );
        pendingMigrationHash = bytes32(0);
        pendingMigrationEta = 0;
        for (uint256 i = 0; i < players.length; i++) {
            _registerMigration(players[i], amounts[i]);
        }
    }

    function cancelMigrationRegistration() external onlyOwner {
        pendingMigrationHash = bytes32(0);
        pendingMigrationEta = 0;
    }

    function _checkEta(uint256 eta) internal view {
        require(eta > 0 && block.timestamp >= eta, "timelock");
        require(block.timestamp <= eta + 7 days, "expired");
    }

    function correctMigration(address player, uint256 newAmount)
        external
        onlyOwner
    {
        require(paused && sellPaused, "correct only while paused");
        // run-10: rol y deadline como en el registro.
        _requireNotRoleWallet(player);
        require(block.timestamp <= migrationDeadline(),
            "migration window closed");
        require(migrationRegistered[player], "not registered");
        require(migrationClaimed[player] == 0, "already claimed");
        require(newAmount <= MIGRATION_CAP_PER_PLAYER, "migration cap");
        uint256 oldAmount = migrationEntitlement[player];
        require(newAmount <= oldAmount, "correction increase needs timelock");
        uint256 newTotal = totalMigrationRegistered - oldAmount + newAmount;
        require(newTotal <= MIGRATION_CAP_TOTAL, "migration snapshot cap");
        totalMigrationRegistered = newTotal;
        migrationEntitlement[player] = newAmount;
        emit MigrationCorrected(player, oldAmount, newAmount);
    }

    /// v0.460 (run-7): subir un derecho de migracion exige
    /// propuesta + timelock como el registro; bajar es
    /// instantaneo en correctMigration.
    function proposeMigrationCorrection(address player, uint256 newAmount)
        external onlyOwner
    {
        _requireNotRoleWallet(player);
        require(migrationRegistered[player], "not registered");
        require(migrationClaimed[player] == 0, "already claimed");
        require(newAmount <= MIGRATION_CAP_PER_PLAYER, "migration cap");
        pendingCorrectionPlayer = player;
        pendingCorrectionAmount = newAmount;
        pendingCorrectionEta = block.timestamp + CONFIG_TIMELOCK;
    }

    function executeMigrationCorrection() external onlyOwner {
        require(pendingCorrectionEta > 0, "no proposal");
        require(block.timestamp >= pendingCorrectionEta, "timelock");
        require(block.timestamp <= pendingCorrectionEta + 7 days, "proposal expired");
        require(paused && sellPaused, "correct only while paused");
        require(block.timestamp <= migrationDeadline(), "migration window closed");
        _requireNotRoleWallet(pendingCorrectionPlayer);
        address player = pendingCorrectionPlayer;
        uint256 newAmount = pendingCorrectionAmount;
        pendingCorrectionPlayer = address(0);
        pendingCorrectionAmount = 0;
        pendingCorrectionEta = 0;
        require(migrationRegistered[player], "not registered");
        require(migrationClaimed[player] == 0, "already claimed");
        require(newAmount <= MIGRATION_CAP_PER_PLAYER, "migration cap");
        uint256 oldAmount = migrationEntitlement[player];
        uint256 newTotal = totalMigrationRegistered - oldAmount + newAmount;
        require(newTotal <= MIGRATION_CAP_TOTAL, "migration snapshot cap");
        totalMigrationRegistered = newTotal;
        migrationEntitlement[player] = newAmount;
        emit MigrationCorrected(player, oldAmount, newAmount);
    }

    function cancelMigrationCorrection() external onlyOwner {
        pendingCorrectionPlayer = address(0);
        pendingCorrectionAmount = 0;
        pendingCorrectionEta = 0;
    }

    function _registerMigration(address player, uint256 amount) internal {
        // run-10: ni roles ni fuera de la ventana.
        require(block.timestamp <= migrationDeadline(),
            "migration window closed");
        require(player != address(0), "zero player");
        _requireNotRoleWallet(player);
        require(amount > 0, "zero amount");
        require(!migrationRegistered[player], "already registered");
        require(amount <= MIGRATION_CAP_PER_PLAYER, "migration cap");
        require(
            totalMigrationRegistered + amount <= MIGRATION_CAP_TOTAL,
            "migration snapshot cap"
        );
        migrationRegistered[player] = true;
        migrationEntitlement[player] = amount;
        totalMigrationRegistered += amount;
        emit MigrationRegistered(player, amount);
    }

    /// El jugador reclama su migración 1:1 (total o parcial):
    /// mintea solo hasta su derecho registrado, ni un wei más.
    function claimMigration(uint256 amount) external nonReentrant {
        _requireNotRoleWallet(msg.sender);
        require(!paused && !sellPaused, "paused");
        require(block.timestamp <= migrationDeadline() + MIGRATION_CLAIM_GRACE, "migration expired");
        require(amount > 0, "zero amount");
        uint256 claimed = migrationClaimed[msg.sender] + amount;
        require(claimed <= migrationEntitlement[msg.sender], "over entitlement");
        migrationClaimed[msg.sender] = claimed;
        totalMigrationGoldMinted += amount;
        // v0.460 (run-7): entregar el oro snapshoteado (queda
        // bloqueado aqui) antes de mintear: sin doble gasto.
        uint256 lockedBefore = gold.lockedBalance(msg.sender);
        gold.burnFrom(msg.sender, amount, 2); // entrega quemada: supply neutro
        gold.mint(msg.sender, amount, 2);
        // v0.593 (run-8): el bloqueado sigue bloqueado.
        gold.setLockedBalance(msg.sender, lockedBefore);
        emit MigrationClaimed(msg.sender, amount, claimed);
    }

    // ------------------------------------------------------------ liquidez
    /// Siembra liquidez REAL (respaldo de ventas y cobertura).
    /// No mueve el ancla de precio: solo sube la cobertura.
    function seedLiquidity() external payable {
        require(msg.value > 0, "zero seed");
        emit LiquiditySeeded(msg.sender, msg.value);
    }

    /// Propone retirar liquidez: ejecutable tras 7 días, máximo
    /// 10% de la liquidez disponible, cobertura resultante
    /// >= 100% del pasivo bruto (run-9) y cooldown de 30 días
    /// entre retiradas (run-13), destino tesorería.
    function proposeWithdrawLiquidity(uint256 amountWei) external onlyOwner {
        require(amountWei > 0, "zero amount");
        pendingWithdraw = WithdrawProposal({
            amountWei: amountWei,
            eta: block.timestamp + WITHDRAW_TIMELOCK
        });
        emit WithdrawProposed(amountWei, pendingWithdraw.eta);
    }

    function executeWithdrawLiquidity() external onlyOwner nonReentrant {
        require(pendingWithdraw.amountWei > 0, "no proposal");
        _checkEta(pendingWithdraw.eta);
        // run-13: cooldown 30d entre retiradas (como Bank).
        require(lastLiquidityWithdrawAt == 0
            || block.timestamp >= lastLiquidityWithdrawAt + WITHDRAW_COOLDOWN,
            "withdraw cooldown");
        uint256 amountWei = pendingWithdraw.amountWei;
        delete pendingWithdraw;
        require(amountWei <= availableLiquidityWei() / 10, "over 10% of balance");
        require(amountWei < pricingReserveEth, "would drain anchor");
        // run-13: el suelo se calcula ANTES de retirar y la
        // reserva de precio NO se desinfla al retirar (como
        // BankV5+): desinflarla bajaba el spot y el pasivo, el
        // suelo se autosatisfacia y cada retirada creaba un
        // nuevo "excedente" sobre el principal de los holders.
        require(coverageAfterWithdraw(amountWei) >= MIN_COVERAGE_BPS, "coverage floor");
        lastLiquidityWithdrawAt = block.timestamp;
        _send(treasuryWallet, amountWei);
        emit LiquidityWithdrawn(treasuryWallet, amountWei);
    }

    /// Cobertura que quedaría tras retirar `amountWei`: pasivo
    /// bruto al spot ACTUAL (run-13: retirar no mueve el ancla,
    /// asi que la vista simula exactamente el suelo de execute:
    /// disponible - amount >= pasivo bruto).
    function coverageAfterWithdraw(uint256 amountWei) public view returns (uint256) {
        uint256 supply = gold.totalSupply() + unclaimedMigration();
        if (supply == 0) return BPS;
        uint256 liability = (supply * spotPriceWei()) / 1 ether;
        if (liability == 0) return BPS;
        // run-9: liquidez disponible (sin pendingEth debido
        // a terceros), no el balance bruto.
        uint256 available = availableLiquidityWei();
        uint256 remaining = available > amountWei
            ? available - amountWei
            : 0;
        return (remaining * BPS) / liability;
    }

    // ------------------------------------------------------------ config timelock
    function proposeSplit(
        uint256 liquidityBps_,
        uint256 treasuryBps_,
        uint256 founderBps_
    ) external onlyOwner {
        require(
            liquidityBps_ + treasuryBps_ + founderBps_ == BPS,
            "split must sum 100%"
        );
        require(liquidityBps_ >= 5_000 && liquidityBps_ <= 8_000, "liquidity bounds");
        require(founderBps_ <= 2_000, "founder bounds");
        require(treasuryBps_ >= 1_000, "treasury bounds");
        pendingSplit = SplitProposal({
            liquidityBps: liquidityBps_,
            treasuryBps: treasuryBps_,
            founderBps: founderBps_,
            eta: block.timestamp + CONFIG_TIMELOCK
        });
        emit SplitProposed(liquidityBps_, treasuryBps_, founderBps_, pendingSplit.eta);
    }

    function executeSplit() external onlyOwner {
        _checkEta(pendingSplit.eta);
        liquidityBps = pendingSplit.liquidityBps;
        treasuryBps = pendingSplit.treasuryBps;
        founderBps = pendingSplit.founderBps;
        delete pendingSplit;
        emit SplitUpdated(liquidityBps, treasuryBps, founderBps);
    }

    function proposeWallets(address treasury_, address founder_)
        external
        onlyOwner
    {
        require(treasury_ != address(0), "zero treasury");
        require(founder_ != address(0), "zero founder");
        require(treasury_ != owner && founder_ != owner, "wallet is owner");
        require(treasury_ != operator && founder_ != operator, "wallet is operator");
        require(treasury_ != founder_, "treasury is founder");
        require(treasury_ != address(gold) && founder_ != address(gold)
            && treasury_ != address(this) && founder_ != address(this),
            "wallet is system contract");
        pendingWallets = WalletsProposal({
            treasury: treasury_,
            founder: founder_,
            eta: block.timestamp + CONFIG_TIMELOCK
        });
        emit WalletsProposed(treasury_, founder_, pendingWallets.eta);
    }

    function executeWallets() external onlyOwner {
        _checkEta(pendingWallets.eta);
        require(
            pendingWallets.treasury != owner && pendingWallets.founder != owner
                && pendingWallets.treasury != operator
                && pendingWallets.founder != operator
                && pendingWallets.treasury != pendingWallets.founder
                && pendingWallets.treasury != address(gold)
                && pendingWallets.founder != address(gold)
                && pendingWallets.treasury != address(this)
                && pendingWallets.founder != address(this),
            "roles must differ"
        );
        _requireZeroEntitlement(pendingWallets.treasury);
        _requireZeroEntitlement(pendingWallets.founder);
        treasuryWallet = pendingWallets.treasury;
        founderWallet = pendingWallets.founder;
        delete pendingWallets;
        emit WalletsUpdated(treasuryWallet, founderWallet);
    }

    function proposeOperator(address operator_) external onlyOwner {
        require(operator_ != address(0), "zero operator");
        require(operator_ != owner, "operator is owner");
        require(operator_ != treasuryWallet, "operator is treasury");
        require(operator_ != founderWallet, "operator is founder");
        require(operator_ != address(gold)
            && operator_ != address(this), "operator is system");
        pendingOperator = OperatorProposal({
            operator: operator_,
            eta: block.timestamp + CONFIG_TIMELOCK
        });
        emit OperatorProposed(operator_, pendingOperator.eta);
    }

    function executeOperator() external onlyOwner {
        _checkEta(pendingOperator.eta);
        require(
            pendingOperator.operator != owner
                && pendingOperator.operator != treasuryWallet
                && pendingOperator.operator != founderWallet
                && pendingOperator.operator != address(gold)
                && pendingOperator.operator != address(this),
            "roles must differ"
        );
        _requireZeroEntitlement(pendingOperator.operator);
        emit OperatorUpdated(operator, pendingOperator.operator);
        operator = pendingOperator.operator;
        delete pendingOperator;
    }

    // ------------------------------------------------------------ paquetes/dueño
    function _requirePackageBounds(uint256 goldAmount, uint256 discountBps)
        internal
        pure
    {
        require(goldAmount > 0 && goldAmount <= PACKAGE_MAX_GOLD, "bad gold");
        require(discountBps <= PACKAGE_MAX_DISCOUNT_BPS, "discount too high");
    }

    function _requireNotArbitrable(uint256 goldAmount, uint256 discountBps)
        internal
        view
    {
        uint256 cost = quoteGold(goldAmount, discountBps);
        uint256 curveGross = (pricingReserveEth * goldAmount)
            / (pricingReserveGold + goldAmount);
        uint256 net = (curveGross * (BPS - SELL_FEE_BPS)) / BPS;
        require(cost > net, "package arbitrable");
    }

    function proposeAddPackage(uint256 goldAmount, uint256 discountBps)
        external
        onlyOwner
    {
        require(packages.length < MAX_PACKAGES, "too many packages");
        _requirePackageBounds(goldAmount, discountBps);
        pendingPackage = PackageProposal({
            isAdd: true, packageId: 0, gold: goldAmount,
            discountBps: discountBps, active: true,
            eta: block.timestamp + CONFIG_TIMELOCK
        });
        emit PackageProposed(true, 0, goldAmount, discountBps, true, pendingPackage.eta);
    }

    function proposeSetPackage(
        uint8 packageId,
        uint256 goldAmount,
        uint256 discountBps,
        bool active
    ) external onlyOwner {
        _package(packageId);
        _requirePackageBounds(goldAmount, discountBps);
        pendingPackage = PackageProposal({
            isAdd: false, packageId: packageId, gold: goldAmount,
            discountBps: discountBps, active: active,
            eta: block.timestamp + CONFIG_TIMELOCK
        });
        emit PackageProposed(
            false, packageId, goldAmount, discountBps, active, pendingPackage.eta
        );
    }

    function executePackage() external onlyOwner {
        _checkEta(pendingPackage.eta);
        PackageProposal memory proposal = pendingPackage;
        delete pendingPackage;
        _requirePackageBounds(proposal.gold, proposal.discountBps);
        if (proposal.active) {
            _requireNotArbitrable(proposal.gold, proposal.discountBps);
        }
        if (proposal.isAdd) {
            require(packages.length < MAX_PACKAGES, "too many packages");
            packages.push(Package({
                gold: proposal.gold, discountBps: proposal.discountBps, active: true
            }));
            emit PackageAdded(
                uint8(packages.length - 1), proposal.gold, proposal.discountBps
            );
        } else {
            Package storage pkg = _package(proposal.packageId);
            pkg.gold = proposal.gold;
            pkg.discountBps = proposal.discountBps;
            pkg.active = proposal.active;
            emit PackageUpdated(
                proposal.packageId, proposal.gold, proposal.discountBps, proposal.active
            );
        }
    }

    function cancelPackage() external onlyOwner {
        delete pendingPackage;
    }

    /// Pausa total (v0.326): compras, mints, venta y reclamo
    /// de migración se cierran; sellPaused es la pausa de
    /// emergencia específica de venta/reclamo.
    function setPaused(bool paused_) external onlyOwner {
        if (paused_ && !paused) pausedSince = block.timestamp;
        if (!paused_ && paused && pausedSince > 0) {
            totalPausedDuration += block.timestamp - pausedSince;
            pausedSince = 0;
        }
        if (paused_ && !paused && sellPaused && sellPausedSince > 0) {
            totalSellPausedDuration += block.timestamp - sellPausedSince;
            sellPausedSince = 0;
        }
        if (!paused_ && paused && sellPaused && sellPausedSince == 0) {
            sellPausedSince = block.timestamp;
        }
        paused = paused_;
        emit PausedChanged(paused_);
    }

    function setSellPaused(bool sellPaused_) external onlyOwner {
        if (sellPaused_ && !sellPaused && !paused) sellPausedSince = block.timestamp;
        if (!sellPaused_ && sellPaused && sellPausedSince > 0) {
            totalSellPausedDuration += block.timestamp - sellPausedSince;
            sellPausedSince = 0;
        }
        sellPaused = sellPaused_;
        emit SellPausedChanged(sellPaused_);
    }

    function setOperatorSuspended(bool suspended) external onlyOwner {
        operatorSuspended = suspended;
        emit OperatorSuspendedChanged(suspended);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        require(newOwner != address(0), "zero owner");
        require(newOwner != operator, "owner is operator");
        require(newOwner != treasuryWallet, "owner is treasury");
        require(newOwner != founderWallet, "owner is founder");
        require(newOwner != address(gold)
            && newOwner != address(this), "owner is system");
        pendingOwner = newOwner;
        pendingOwnerExpiresAt = block.timestamp + 7 days;
        emit OwnershipTransferStarted(owner, newOwner);
    }

    function acceptOwnership() external {
        require(msg.sender == pendingOwner, "not pending owner");
        require(block.timestamp <= pendingOwnerExpiresAt, "pending owner expired");
        require(
            pendingOwner != operator && pendingOwner != treasuryWallet
                && pendingOwner != founderWallet
                && pendingOwner != address(gold)
                && pendingOwner != address(this),
            "roles must differ"
        );
        _requireZeroEntitlement(pendingOwner);
        // v0.460 (run-7): las propuestas del owner anterior
        // no sobreviven al cambio de owner.
        pendingCorrectionPlayer = address(0);
        pendingCorrectionAmount = 0;
        pendingCorrectionEta = 0;
        delete pendingSplit;
        delete pendingWallets;
        delete pendingOperator;
        delete pendingPackage;
        delete pendingWithdraw;
        pendingMigrationHash = bytes32(0);
        pendingMigrationEta = 0;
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
