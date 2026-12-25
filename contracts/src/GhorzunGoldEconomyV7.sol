// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {GhorzunGoldV5} from "./GhorzunGoldV5.sol";

/// @title GhorzunGoldEconomyV7 — auditoría Cloudflare 2026-12-22
/// (v0.220, altos y medios)
/// @notice CREADO, COMPILADO Y PROBADO, SIN DESPLEGAR NI FIRMAR.
/// Activación (requiere confirmación expresa del dueño con
/// vista previa): desplegar sobre el token GGOLD nuevo
/// (0x41D6a14D05D0673734c64859335bD8095Bc0f5e3) con el token
/// legacy V5 (0x9E5174FDc5b06df3a0e0d3d451F5a643dBE1BC4D) como
/// legacyGold, sembrar/migrar liquidez, proponerla como minter
/// (timelock de 7 días del token) y ejecutar el cambio. Hasta
/// entonces la ruta insegura de los contratos desplegados
/// V6/V5 queda cerrada en cliente y servidor (v0.220); este
/// contrato NO está activo y no debe afirmarse lo contrario.
///
/// Qué corrige frente a V6 desplegada:
/// - claimMigration EXIGE entregar el legacy: transferFrom del
///   token viejo a esta economía, bloqueado para siempre (sin
///   función de retirada). Reclamar y vender el legacy a la
///   vez (doble gasto A2/A5) revierte sin allowance/saldo.
/// - reduceMigrationEntitlement atómico (operator u owner):
///   gastar el derecho en juego lo reduce EN CADENA, nunca por
///   debajo de lo ya reclamado (A3).
/// - registerMigration solo owner, con ventana (deadline) y
///   cap total de snapshot fijado en el constructor: el
///   operator ya no puede registrar 1M sin respaldo.
/// - claimMigration respeta pausa (paused/sellPaused).
/// - Venta global 240/día entre TODAS las wallets (antes
///   2400: las alts multiplicaban la salida agregada).
/// - Wash de roles cerrado: owner/operator/tesorería/fundador
///   no pueden comprar ni vender, y el bruto de venta se capa
///   al 50% de la curva (además de la parte proporcional y la
///   comisión del 30%): el ciclo comprar→vender no drena.
contract GhorzunGoldEconomyV7 {
    uint256 public constant BPS = 10_000;
    uint256 public constant MAX_PACKAGES = 256;
    uint256 public constant SMELTERY_MAX_DAILY = 12 ether;
    /// Fundición: tope global diario entre TODOS los jugadores.
    uint256 public constant SMELTERY_MAX_DAILY_GLOBAL = 240 ether;
    /// Oro ganado: topes por jugador y global por día (acordes
    /// al ingreso real de misiones/enemigos, v0.206).
    uint256 public constant EARNED_MAX_DAILY_PER_PLAYER = 15 ether;
    uint256 public constant EARNED_MAX_DAILY_GLOBAL = 500 ether;
    uint256 public constant MIGRATION_CAP_PER_PLAYER = 10_000 ether;
    uint256 public constant MIGRATION_CAP_TOTAL = 1_000_000 ether;
    /// Retiro: comisión del 30% a tesorería; jugador 70%.
    uint256 public constant WITHDRAW_FEE_BPS = 3_000;
    uint256 public constant SELL_MAX_DAILY_PER_PLAYER = 60 ether;
    /// Retiro: tope global diario entre todas las wallets.
    /// v0.220: igual que el tope por wallet; las alts ya no
    /// multiplican la salida agregada diaria.
    uint256 public constant SELL_MAX_DAILY_GLOBAL = 240 ether;
    uint256 public constant REFERRAL_BPS = 500;
    uint256 public constant CONFIG_TIMELOCK = 2 days;
    uint256 public constant WITHDRAW_TIMELOCK = 7 days;
    /// run-13: cooldown entre retiradas de liquidez (como Bank).
    uint256 internal constant WITHDRAW_COOLDOWN = 30 days;
    /// Paquetes: límites duros (descuento siempre por debajo de
    /// la comisión de retiro: ningún paquete nace arbitrable).
    uint256 public constant PACKAGE_MAX_GOLD = 1_000 ether;
    uint256 public constant PACKAGE_MAX_DISCOUNT_BPS = 2_000;
    uint256 public constant MIN_PRICING_RESERVE_GOLD = 5_000 ether;

    // run-10 EIP-170: sistema en storage SIN setter
    // (fijo tras constructor, como immutable).
    GhorzunGoldV5 public gold;
    /// Token legacy que se bloquea al reclamar migración.
    GhorzunGoldV5 public legacyGold;
    /// Ventana y cap de snapshot de migración (constructor).
    uint256 public immutable migrationSnapshotCap;
    uint256 public totalLegacyLocked;
    address public owner;
    address public pendingOwner;
    address public operator;

    address public treasuryWallet;
    address public founderWallet;
    uint256 public liquidityBps = 6_000;
    uint256 public treasuryBps = 3_000;
    uint256 public founderBps = 1_000;

    /// Reserva de PRECIO (índice de cotización oro/ETH), no ETH
    /// depositado: el ETH real es address(this).balance.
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
    uint256 public totalWithdrawFeesWei;
    bool public paused;
    bool public sellPaused;
    bool public operatorSuspended;
    bytes32 public pendingMigrationHash;
    uint256 public pendingMigrationEta;
    mapping(bytes32 => bool) public usedReductionIds;
    mapping(address => mapping(uint256 => uint256)) public migrationReducedOn;
    mapping(uint256 => uint256) public migrationReducedGlobalOn;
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
    mapping(address => mapping(uint256 => uint256)) public earnedMintedOn;
    mapping(uint256 => uint256) public earnedMintedGlobalOn;
    mapping(address => mapping(uint256 => uint256)) public soldOn;
    mapping(uint256 => uint256) public soldGlobalOn;
    mapping(address => uint256) public migrationEntitlement;
    mapping(address => uint256) public migrationClaimed;
    mapping(address => bool) public migrationRegistered;
    mapping(address => uint256) public legacyLocked;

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
    PackageProposal public pendingPackage;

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
    /// Retiro con desglose completo para el historial: bruto
    /// (cotización acotada por respaldo), comisión 30% a
    /// tesorería y neto que recibe el jugador.
    event GoldSold(
        address indexed seller,
        uint256 goldBurned,
        uint256 grossWei,
        uint256 feeWei,
        uint256 netWei,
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
    event MigrationEntitlementReduced(
        address indexed player, uint256 amount, uint256 entitlementAfter
    );
    event LegacyLocked(address indexed player, uint256 amount, uint256 lockedTotal);
    event LiquiditySeeded(address indexed from, uint256 amountWei);
    event LiquidityWithdrawn(address indexed to, uint256 amountWei);
    event PackageProposed(
        bool isAdd, uint8 packageId, uint256 gold, uint256 discountBps, bool active, uint256 eta
    );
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

    /// owner = msg.sender; operator, tesorería y fundador deben
    /// ser direcciones distintas entre sí y del owner (separación
    /// de claves: ninguna clave sola controla todo).
    /// msg.value siembra liquidez REAL (respaldo de retiros).
    constructor(
        address gold_,
        address legacyGold_,
        address treasury_,
        address founder_,
        address operator_,
        uint256 pricingReserveEth_,
        uint256 pricingReserveGold_,
        uint256 migrationSnapshotCap_,
        uint256 migrationWindowSeconds_
    ) payable {
        require(gold_ != address(0), "zero gold");
        require(legacyGold_ != address(0), "zero legacy");
        require(legacyGold_ != gold_, "legacy is gold");
        require(
            migrationSnapshotCap_ <= MIGRATION_CAP_TOTAL,
            "snapshot cap too high"
        );
        require(migrationWindowSeconds_ > 0, "zero migration window");
        require(
            migrationWindowSeconds_ <= 365 days, "migration window too long"
        );
        require(gold_ != msg.sender && gold_ != operator_
            && gold_ != treasury_ && gold_ != founder_
            && gold_ != address(this), "gold is role");
        require(legacyGold_ != msg.sender && legacyGold_ != operator_
            && legacyGold_ != treasury_ && legacyGold_ != founder_
            && legacyGold_ != address(this), "legacy is role");
        _requireDistinctRoles(msg.sender, operator_, treasury_, founder_);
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
        legacyGold = GhorzunGoldV5(legacyGold_);
        migrationSnapshotCap = migrationSnapshotCap_;
        _migrationDeadline = block.timestamp + migrationWindowSeconds_;
        owner = msg.sender;
        operator = operator_;
        treasuryWallet = treasury_;
        founderWallet = founder_;
        pricingReserveEth = pricingReserveEth_;
        pricingReserveGold = pricingReserveGold_;
        packages.push(Package({gold: 20 ether, discountBps: 0, active: true}));
        packages.push(Package({gold: 110 ether, discountBps: 909, active: true}));
        packages.push(Package({gold: 240 ether, discountBps: 1667, active: true}));
        // run-11: nace pausada del todo, como V5/Banks;
        // abrir es explicito tras registrar la migracion.
        paused = true;
        sellPaused = true;
        pausedSince = block.timestamp;
        emit OwnershipTransferred(address(0), msg.sender);
        if (msg.value > 0) emit LiquiditySeeded(msg.sender, msg.value);
    }

    function _requireDistinctRoles(
        address owner_,
        address operator_,
        address treasury_,
        address founder_
    ) internal view {
        // run-10: ningun rol puede ser un contrato sistema
        // (token/legacy/esta economia) al rotar.
        require(owner_ != address(gold) && operator_ != address(gold)
            && treasury_ != address(gold) && founder_ != address(gold)
            && owner_ != address(legacyGold)
            && operator_ != address(legacyGold)
            && treasury_ != address(legacyGold)
            && founder_ != address(legacyGold)
            && owner_ != address(this) && operator_ != address(this)
            && treasury_ != address(this) && founder_ != address(this),
            "role is system contract");
        require(owner_ != address(0), "zero owner");
        require(operator_ != address(0), "zero operator");
        require(treasury_ != address(0), "zero treasury");
        require(founder_ != address(0), "zero founder");
        require(operator_ != owner_, "operator is owner");
        require(treasury_ != owner_, "treasury is owner");
        require(founder_ != owner_, "founder is owner");
        require(treasury_ != operator_, "treasury is operator");
        require(founder_ != operator_, "founder is operator");
        require(treasury_ != founder_, "treasury is founder");
    }

    // ------------------------------------------------------------ vistas
    function spotPriceWei() public view returns (uint256) {
        return (pricingReserveEth * 1 ether) / pricingReserveGold;
    }

    function packageCount() public view returns (uint256) {
        return packages.length;
    }

    /// Pasivo neto redimible teórico: supply x spot x 70% (lo
    /// que los jugadores recibirían si todo el oro se retirara
    /// a la cotización actual, antes del tope proporcional).
    /// Migración registrada sin reclamar (v0.326, run-6):
    /// pasivo igual que el supply ya minteado.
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

    function redeemableLiabilityWei() public view returns (uint256) {
        uint256 supply = gold.totalSupply() + unclaimedMigration();
        uint256 gross = (supply * spotPriceWei()) / 1 ether;
        return (gross * (BPS - WITHDRAW_FEE_BPS)) / BPS;
    }

    /// Cobertura real en bps frente al pasivo NETO redimible.
    /// 10000 = la liquidez real cubre todo el neto teórico; por
    /// el tope proporcional el pago real nunca supera el
    /// balance aunque la cobertura teórica baje del 100%.
    function coverageBps() public view returns (uint256) {
        uint256 liability = redeemableLiabilityWei();
        if (liability == 0) return BPS;
        return (availableLiquidityWei() * BPS) / liability;
    }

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

    /// Cotización de retiro con desglose: bruto acotado por la
    /// parte proporcional de la liquidez real, comisión del 30%
    /// a tesorería y neto del jugador (70%).
    function quoteSellDetailed(uint256 goldAmount)
        public
        view
        returns (uint256 grossWei, uint256 feeWei, uint256 netWei)
    {
        require(goldAmount > 0, "zero gold");
        uint256 curveGross = (pricingReserveEth * goldAmount)
            / (pricingReserveGold + goldAmount);
        uint256 supply = gold.totalSupply() + unclaimedMigration();
        uint256 proRata = supply == 0
            ? 0
            : (availableLiquidityWei() * goldAmount) / supply;
        // v0.220 wash: bruto máximo 50% de la curva, además de
        // la parte proporcional de liquidez real.
        uint256 curveCap = curveGross / 2;
        grossWei = curveCap < proRata ? curveCap : proRata;
        feeWei = (grossWei * WITHDRAW_FEE_BPS) / BPS;
        netWei = grossWei - feeWei;
    }

    /// Neto que recibiría retirar `goldAmount` ahora.
    function quoteSell(uint256 goldAmount) public view returns (uint256) {
        (,, uint256 netWei) = quoteSellDetailed(goldAmount);
        return netWei;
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
    /// Compra un paquete: mintea GGOLD y reparte 60% liquidez /
    /// 30% tesorería / 10% fundador; con referidor válido (nunca
    /// uno mismo ni un rol del sistema), 5% del coste sale de
    /// tesorería. `maxCostWei` es el tope visto en la vista
    /// previa; el exceso se devuelve.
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

    function buyPackage(uint8 packageId, uint256 maxCostWei, address referrer, uint256 minGoldOut)
        external
        payable
        nonReentrant
    {
        require(!paused, "paused");
        _requireNotRoleWallet(msg.sender);
        (, uint256 costWei, uint256 liquidityWei, uint256 treasuryWei, uint256 founderWei,) =
            quotePackage(packageId);
        require(costWei <= maxCostWei, "price moved");
        require(msg.value >= costWei, "underpaid");
        uint256 goldAmount = packages[packageId].gold;
        require(goldAmount >= minGoldOut, "gold out below min");

        uint256 referralWei = 0;
        address validReferrer = address(0);
        if (
            registeredReferrer[msg.sender] != address(0)
                && referrer == registeredReferrer[msg.sender]
                && referrer != msg.sender
                && !_isRoleWallet(referrer)
        ) {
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

    // ------------------------------------------------------------ retiro
    /// Retira GGOLD al pool: quema el oro, cobra el 30% de
    /// comisión a tesorería y paga el 70% neto al jugador, todo
    /// de la liquidez REAL y nunca por encima de su parte
    /// proporcional. Topes diarios por wallet y global.
    /// `minNetOut` protege del movimiento de precio.
    function sellGold(uint256 goldAmount, uint256 minNetOut)
        external
        nonReentrant
    {
        require(!paused, "paused");
        require(!sellPaused, "sell paused");
        _requireNotRoleWallet(msg.sender);
        require(goldAmount > 0, "zero gold");
        uint256 day = block.timestamp / 1 days;
        uint256 soldToday = soldOn[msg.sender][day] + goldAmount;
        require(soldToday <= SELL_MAX_DAILY_PER_PLAYER, "daily sell cap");
        uint256 soldGlobalToday = soldGlobalOn[day] + goldAmount;
        require(soldGlobalToday <= SELL_MAX_DAILY_GLOBAL, "global sell cap");
        (uint256 grossWei, uint256 feeWei, uint256 netWei) =
            quoteSellDetailed(goldAmount);
        require(netWei >= minNetOut, "price moved");
        require(netWei > 0, "zero out");
        require(grossWei <= address(this).balance, "insufficient real liquidity");
        soldOn[msg.sender][day] = soldToday;
        soldGlobalOn[day] = soldGlobalToday;
        pricingReserveGold += goldAmount;
        pricingReserveEth -= grossWei;
        totalGoldSold += goldAmount;
        totalGoldBurned += goldAmount;
        totalWithdrawFeesWei += feeWei;
        {
            uint256 eu = earnedUnlockedAmount[msg.sender];
            earnedUnlockedAmount[msg.sender] =
                eu > goldAmount ? eu - goldAmount : 0;
        }
        gold.burnFrom(msg.sender, goldAmount, 4);
        if (feeWei > 0) _send(treasuryWallet, feeWei);
        _send(msg.sender, netWei);
        emit GoldSold(msg.sender, goldAmount, grossWei, feeWei, netWei, spotPriceWei());
    }

    // ------------------------------------------------------------ quema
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
    /// Fundición: mint del operator con tope diario por jugador
    /// (máximo duro 12/día) Y tope global diario entre todos.
    /// El servidor valida contra estado verificable antes de
    /// pedirlo; sin esa validación no se automatiza.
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

    /// Oro ganado validado en servidor: topes por jugador y
    /// global por día, acordes al ingreso real.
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
            || who == address(gold) || who == address(legacyGold)
            || who == address(this);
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

    /// Registro de migración: SOLO owner, dentro de la ventana
    /// y hasta el cap de snapshot del constructor (v0.220).
    /// Registro de migración con timelock (v0.326, run-6):
    /// sin registro instantáneo del operator ni del owner;
    /// lote comprometido por hash, 2 días y ejecución solo
    /// en pausa total.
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

    /// Corrección pre-reclamo en pausa total (v0.326): un
    /// registro erróneo ya no bloquea la migración legítima.
    function _checkEta(uint256 eta) internal view {
        require(eta > 0 && block.timestamp >= eta, "timelock");
        require(block.timestamp <= eta + 7 days, "expired");
    }

    function correctMigration(address player, uint256 newAmount)
        external
        onlyOwner
    {
        require(paused && sellPaused, "correct only while paused");
        _requireNotRoleWallet(player);
        require(block.timestamp <= migrationDeadline(), "migration window closed");
        require(migrationRegistered[player], "not registered");
        require(migrationClaimed[player] == 0, "already claimed");
        require(newAmount <= MIGRATION_CAP_PER_PLAYER, "migration cap");
        uint256 oldAmount = migrationEntitlement[player];
        require(newAmount <= oldAmount, "correction increase needs timelock");
        uint256 newTotal = totalMigrationRegistered - oldAmount + newAmount;
        require(newTotal <= migrationSnapshotCap, "migration snapshot cap");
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
        require(newTotal <= migrationSnapshotCap, "migration snapshot cap");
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
        require(block.timestamp <= migrationDeadline(), "migration window closed");
        require(player != address(0), "zero player");
        _requireNotRoleWallet(player);
        require(amount > 0, "zero amount");
        require(!migrationRegistered[player], "already registered");
        require(amount <= MIGRATION_CAP_PER_PLAYER, "migration cap");
        require(
            totalMigrationRegistered + amount <= migrationSnapshotCap,
            "migration snapshot cap"
        );
        migrationRegistered[player] = true;
        migrationEntitlement[player] = amount;
        totalMigrationRegistered += amount;
        emit MigrationRegistered(player, amount);
    }

    /// Reduce el derecho sin reclamar (gasto en juego neteado
    /// por el servidor): atómico en cadena y nunca por debajo
    /// de lo ya reclamado (v0.220, A3).
    uint256 public constant MIGRATION_REDUCE_MAX_PER_CALL = 25 ether;
    uint256 public constant MIGRATION_REDUCE_MAX_DAILY = 50 ether;
    uint256 public constant MIGRATION_REDUCE_MAX_DAILY_GLOBAL = 500 ether;

    function reduceMigrationEntitlement(
        address player,
        uint256 amount,
        bytes32 reductionId
    ) external returns (uint256 reduced) {
        require(
            msg.sender == owner
                || (msg.sender == operator && !operatorSuspended),
            "not operator or owner"
        );
        require(!paused && !sellPaused, "paused");
        require(block.timestamp <= migrationDeadline(), "migration window closed");
        require(amount > 0, "zero amount");
        require(amount <= MIGRATION_REDUCE_MAX_PER_CALL, "reduce cap");
        require(reductionId != bytes32(0), "zero reduction id");
        require(!usedReductionIds[reductionId], "reduction already used");
        usedReductionIds[reductionId] = true;
        uint256 day = block.timestamp / 1 days;
        require(
            migrationReducedOn[player][day] + amount
                <= MIGRATION_REDUCE_MAX_DAILY,
            "daily reduce cap"
        );
        uint256 unclaimed = migrationEntitlement[player]
            > migrationClaimed[player]
            ? migrationEntitlement[player] - migrationClaimed[player]
            : 0;
        reduced = amount < unclaimed ? amount : unclaimed;
        require(reduced > 0, "nothing to reduce");
        require(
            migrationReducedGlobalOn[day] + reduced
                <= MIGRATION_REDUCE_MAX_DAILY_GLOBAL,
            "global daily reduce cap"
        );
        migrationReducedGlobalOn[day] += reduced;
        migrationReducedOn[player][day] += reduced;
        migrationEntitlement[player] -= reduced;
        totalMigrationRegistered -= reduced;
        emit MigrationEntitlementReduced(
            player, reduced, migrationEntitlement[player]
        );
    }

    /// Reclamar migración EXIGE entregar el legacy equivalente:
    /// transferFrom a esta economía, bloqueado para siempre
    /// (sin función de retirada del legacy). Sin legacy o sin
    /// allowance revierte y no mintea nada (v0.220, A2/A5).
    function claimMigration(uint256 amount) external nonReentrant {
        _requireNotRoleWallet(msg.sender);
        require(!paused && !sellPaused, "paused");
        require(block.timestamp <= migrationDeadline() + MIGRATION_CLAIM_GRACE, "migration expired");
        require(amount > 0, "zero amount");
        uint256 claimed = migrationClaimed[msg.sender] + amount;
        require(claimed <= migrationEntitlement[msg.sender], "over entitlement");
        migrationClaimed[msg.sender] = claimed;
        legacyLocked[msg.sender] += amount;
        totalLegacyLocked += amount;
        totalMigrationGoldMinted += amount;
        require(
            legacyGold.transferFrom(msg.sender, address(this), amount),
            "legacy transfer failed"
        );
        gold.mint(msg.sender, amount, 2);
        emit LegacyLocked(msg.sender, amount, legacyLocked[msg.sender]);
        emit MigrationClaimed(msg.sender, amount, claimed);
    }

    // ------------------------------------------------------------ liquidez
    function seedLiquidity() external payable {
        require(msg.value > 0, "zero seed");
        emit LiquiditySeeded(msg.sender, msg.value);
    }

    /// Propone retirar liquidez: ejecutable tras 7 días, máximo
    /// 10% del balance real, solo el excedente sobre el 100%
    /// del pasivo neto redimible, cooldown de 30 días entre
    /// retiradas (run-13) y destino tesorería.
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
        // Suelo calculado ANTES de retirar, al spot actual.
        uint256 remaining = availableLiquidityWei() - amountWei;
        require(
            remaining >= redeemableLiabilityWei(),
            "coverage floor 100% net"
        );
        // run-13: la reserva de precio NO se desinfla al
        // retirar (como BankV5+): desinflarla bajaba el spot y
        // el pasivo neto, y sin cooldown la extraccion repetida
        // degradaba la redencion de los holders (ratchet).
        lastLiquidityWithdrawAt = block.timestamp;
        _send(treasuryWallet, amountWei);
        emit LiquidityWithdrawn(treasuryWallet, amountWei);
    }

    function cancelWithdrawLiquidity() external onlyOwner {
        delete pendingWithdraw;
    }

    // ------------------------------------------------------------ config timelock
    /// El reparto solo puede endurecerse a favor de la liquidez:
    /// liquidez 60-90%, fundador 0-10%, resto tesorería.
    function proposeSplit(
        uint256 liquidityBps_,
        uint256 treasuryBps_,
        uint256 founderBps_
    ) external onlyOwner {
        require(
            liquidityBps_ + treasuryBps_ + founderBps_ == BPS,
            "split must sum 100%"
        );
        require(liquidityBps_ >= 6_000 && liquidityBps_ <= 9_000, "liquidity bounds");
        require(founderBps_ <= 1_000, "founder bounds");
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
        _requireDistinctRoles(owner, operator, treasury_, founder_);
        pendingWallets = WalletsProposal({
            treasury: treasury_,
            founder: founder_,
            eta: block.timestamp + CONFIG_TIMELOCK
        });
        emit WalletsProposed(treasury_, founder_, pendingWallets.eta);
    }

    function executeWallets() external onlyOwner {
        _checkEta(pendingWallets.eta);
        _requireDistinctRoles(
            owner, operator, pendingWallets.treasury, pendingWallets.founder
        );
        _requireZeroEntitlement(pendingWallets.treasury);
        _requireZeroEntitlement(pendingWallets.founder);
        treasuryWallet = pendingWallets.treasury;
        founderWallet = pendingWallets.founder;
        delete pendingWallets;
        emit WalletsUpdated(treasuryWallet, founderWallet);
    }

    function proposeOperator(address operator_) external onlyOwner {
        _requireDistinctRoles(owner, operator_, treasuryWallet, founderWallet);
        pendingOperator = OperatorProposal({
            operator: operator_,
            eta: block.timestamp + CONFIG_TIMELOCK
        });
        emit OperatorProposed(operator_, pendingOperator.eta);
    }

    function executeOperator() external onlyOwner {
        _checkEta(pendingOperator.eta);
        _requireDistinctRoles(
            owner, pendingOperator.operator, treasuryWallet, founderWallet
        );
        _requireZeroEntitlement(pendingOperator.operator);
        emit OperatorUpdated(operator, pendingOperator.operator);
        operator = pendingOperator.operator;
        delete pendingOperator;
    }

    // ------------------------------------------------------------ paquetes timelock
    /// Crear o cambiar un paquete exige propuesta + timelock de
    /// 2 días (antes: una sola tx del owner podía crear un
    /// paquete trampa y vaciar el pool). Límites duros y chequeo
    /// anti-arbitraje al ejecutar.
    function proposeAddPackage(uint256 goldAmount, uint256 discountBps)
        external
        onlyOwner
    {
        require(packages.length < MAX_PACKAGES, "too many packages");
        _requirePackageBounds(goldAmount, discountBps);
        pendingPackage = PackageProposal({
            isAdd: true,
            packageId: 0,
            gold: goldAmount,
            discountBps: discountBps,
            active: true,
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
            isAdd: false,
            packageId: packageId,
            gold: goldAmount,
            discountBps: discountBps,
            active: active,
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
        if (proposal.active) _requireNotArbitrable(proposal.gold, proposal.discountBps);
        if (proposal.isAdd) {
            require(packages.length < MAX_PACKAGES, "too many packages");
            packages.push(Package({
                gold: proposal.gold,
                discountBps: proposal.discountBps,
                active: true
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

    function _requirePackageBounds(uint256 goldAmount, uint256 discountBps)
        internal
        pure
    {
        require(goldAmount > 0 && goldAmount <= PACKAGE_MAX_GOLD, "bad gold");
        require(discountBps <= PACKAGE_MAX_DISCOUNT_BPS, "discount too high");
    }

    /// Un paquete activo nunca puede nacer arbitrable: su coste
    /// debe superar el neto de retirar ese oro al instante a la
    /// cotización de curva (sin contar el tope proporcional,
    /// que solo reduce el pago).
    function _requireNotArbitrable(uint256 goldAmount, uint256 discountBps)
        internal
        view
    {
        uint256 cost = quoteGold(goldAmount, discountBps);
        uint256 curveGross = (pricingReserveEth * goldAmount)
            / (pricingReserveGold + goldAmount);
        uint256 net = (curveGross * (BPS - WITHDRAW_FEE_BPS)) / BPS;
        require(cost > net, "package arbitrable");
    }

    // ------------------------------------------------------------ pausa/dueño
    /// Pausa compras y mints del operator. Quemar y reclamar
    /// migración siguen abiertos.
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

    /// Pausa de emergencia del retiro (p. ej. exploit nuevo).
    /// Separada de la pausa de compras para no bloquear la
    /// salida del jugador sin motivo.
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
        _requireDistinctRoles(newOwner, operator, treasuryWallet, founderWallet);
        pendingOwner = newOwner;
        pendingOwnerExpiresAt = block.timestamp + 7 days;
        emit OwnershipTransferStarted(owner, newOwner);
    }

    function acceptOwnership() external {
        require(msg.sender == pendingOwner, "not pending owner");
        require(block.timestamp <= pendingOwnerExpiresAt, "pending owner expired");
        _requireDistinctRoles(pendingOwner, operator, treasuryWallet, founderWallet);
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
