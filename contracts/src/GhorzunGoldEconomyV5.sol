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
    /// Oro ganado en juego minteable por jugador y día (misiones,
    /// enemigos, objetivos validados en servidor).
    uint256 public constant EARNED_MAX_DAILY_PER_PLAYER = 25 ether;
    /// Oro ganado minteable en total por día (toda la población).
    uint256 public constant EARNED_MAX_DAILY_GLOBAL = 1_000 ether;
    /// Derecho de migración 1:1 máximo por jugador y en total.
    uint256 public constant MIGRATION_CAP_PER_PLAYER = 10_000 ether;
    uint256 public constant MIGRATION_CAP_TOTAL = 1_000_000 ether;
    /// Venta/redención: comisión del pool y tope diario/jugador.
    uint256 public constant SELL_FEE_BPS = 100;
    uint256 public constant SELL_MAX_DAILY_PER_PLAYER = 240 ether;
    /// Referido: 5% del coste, de la parte de tesorería.
    uint256 public constant REFERRAL_BPS = 500;
    uint256 public constant CONFIG_TIMELOCK = 2 days;
    uint256 public constant WITHDRAW_TIMELOCK = 7 days;
    /// Cobertura mínima tras retirar liquidez (50% del pasivo).
    uint256 public constant MIN_COVERAGE_BPS = 5_000;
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
    bool private _entered;

    struct Package {
        uint256 gold;
        uint256 discountBps;
        bool active;
    }

    Package[] public packages;
    mapping(address => mapping(uint256 => uint256)) public smelteryMintedOn;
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
    SplitProposal public pendingSplit;
    WalletsProposal public pendingWallets;
    OperatorProposal public pendingOperator;
    WithdrawProposal public pendingWithdraw;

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
        require(pricingReserveEth_ > 0, "zero eth reserve");
        require(
            pricingReserveGold_ > MIN_PRICING_RESERVE_GOLD,
            "gold reserve too small"
        );
        gold = GhorzunGoldV5(gold_);
        owner = msg.sender;
        operator = msg.sender;
        treasuryWallet = treasury_;
        founderWallet = founder_;
        pricingReserveEth = pricingReserveEth_;
        pricingReserveGold = pricingReserveGold_;
        // Descuento de paquete grande restaurado (v0.161): el de
        // 110 paga como 100 y el de 240 como 200 al ancla.
        packages.push(Package({gold: 20 ether, discountBps: 0, active: true}));
        packages.push(Package({gold: 110 ether, discountBps: 909, active: true}));
        packages.push(Package({gold: 240 ether, discountBps: 1667, active: true}));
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
    function coverageBps() public view returns (uint256) {
        uint256 supply = gold.totalSupply();
        if (supply == 0) return BPS;
        uint256 liability = (supply * spotPriceWei()) / 1 ether;
        if (liability == 0) return BPS;
        return (address(this).balance * BPS) / liability;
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
        require(discountBps <= 3_000, "discount too high");
        require(
            pricingReserveGold - goldAmount >= MIN_PRICING_RESERVE_GOLD,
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
        uint256 gross = (pricingReserveEth * goldAmount)
            / (pricingReserveGold + goldAmount);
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
    function buyPackage(uint8 packageId, uint256 maxCostWei, address referrer)
        external
        payable
        nonReentrant
    {
        require(!paused, "paused");
        (, uint256 costWei, uint256 liquidityWei, uint256 treasuryWei, uint256 founderWei,) =
            quotePackage(packageId);
        require(costWei <= maxCostWei, "price moved");
        require(msg.value >= costWei, "underpaid");
        uint256 goldAmount = packages[packageId].gold;

        uint256 referralWei = 0;
        address validReferrer = address(0);
        if (referrer != address(0) && referrer != msg.sender) {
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
        require(goldAmount > 0, "zero gold");
        uint256 day = block.timestamp / 1 days;
        uint256 soldToday = soldOn[msg.sender][day] + goldAmount;
        require(soldToday <= SELL_MAX_DAILY_PER_PLAYER, "daily sell cap");
        uint256 ethOut = quoteSell(goldAmount);
        require(ethOut >= minEthOut, "price moved");
        require(ethOut > 0, "zero out");
        require(ethOut <= address(this).balance, "insufficient real liquidity");
        soldOn[msg.sender][day] = soldToday;
        pricingReserveGold += goldAmount;
        pricingReserveEth -= ethOut;
        totalGoldSold += goldAmount;
        totalGoldBurned += goldAmount;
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
        require(amount > 0, "zero amount");
        totalGoldBurned += amount;
        gold.burnFrom(player, amount, reason);
    }

    // ------------------------------------------------------------ mint juego
    /// Fundición: mint del operador con tope diario por jugador
    /// según nivel de sala (máximo duro 12/día en cadena). El
    /// servidor valida sala/nivel/orcos/insumos antes de pedirlo.
    function mintSmeltery(address player, uint256 amount, uint256 dailyCap)
        external
        nonReentrant
    {
        require(msg.sender == operator, "not operator");
        require(!paused, "paused");
        require(player != address(0), "zero player");
        require(amount > 0, "zero amount");
        require(dailyCap > 0 && dailyCap <= SMELTERY_MAX_DAILY, "bad cap");
        uint256 day = block.timestamp / 1 days;
        uint256 mintedToday = smelteryMintedOn[player][day] + amount;
        require(mintedToday <= dailyCap, "daily cap");
        smelteryMintedOn[player][day] = mintedToday;
        totalSmelteryGoldMinted += amount;
        gold.mint(player, amount, 1);
        emit SmelteryGoldMinted(player, amount, mintedToday, dailyCap);
    }

    /// Oro ganado en juego (misiones/enemigos/objetivos) validado
    /// en servidor: mint del operador con tope por jugador y
    /// global por día. Sin validación no entra como token.
    function mintEarned(address player, uint256 amount) external nonReentrant {
        require(msg.sender == operator, "not operator");
        require(!paused, "paused");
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
        emit EarnedGoldMinted(player, amount, mintedToday);
    }

    // ------------------------------------------------------------ migración
    /// Registra el derecho de migración 1:1 de un jugador UNA
    /// vez, acotado por jugador y en total. El importe viene del
    /// servidor (saldo verificado, capado también allí).
    function registerMigration(address player, uint256 amount) external {
        require(msg.sender == operator, "not operator");
        require(player != address(0), "zero player");
        require(!migrationRegistered[player], "already registered");
        require(amount <= MIGRATION_CAP_PER_PLAYER, "migration cap");
        require(
            totalMigrationRegistered + amount <= MIGRATION_CAP_TOTAL,
            "migration total cap"
        );
        migrationRegistered[player] = true;
        migrationEntitlement[player] = amount;
        totalMigrationRegistered += amount;
        emit MigrationRegistered(player, amount);
    }

    /// El jugador reclama su migración 1:1 (total o parcial):
    /// mintea solo hasta su derecho registrado, ni un wei más.
    function claimMigration(uint256 amount) external nonReentrant {
        require(amount > 0, "zero amount");
        uint256 claimed = migrationClaimed[msg.sender] + amount;
        require(claimed <= migrationEntitlement[msg.sender], "over entitlement");
        migrationClaimed[msg.sender] = claimed;
        totalMigrationGoldMinted += amount;
        gold.mint(msg.sender, amount, 2);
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
    /// 10% del balance real y cobertura resultante >= 50%.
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
        require(block.timestamp >= pendingWithdraw.eta, "timelock");
        uint256 amountWei = pendingWithdraw.amountWei;
        delete pendingWithdraw;
        require(amountWei <= address(this).balance / 10, "over 10% of balance");
        require(amountWei < pricingReserveEth, "would drain anchor");
        pricingReserveEth -= amountWei;
        // Cobertura tras retirar: el pasivo usa el spot nuevo.
        require(coverageAfterWithdraw(amountWei) >= MIN_COVERAGE_BPS, "coverage floor");
        _send(owner, amountWei);
        emit LiquidityWithdrawn(owner, amountWei);
    }

    /// Cobertura que quedaría tras retirar `amountWei` (el ancla
    /// ya bajó en execute; aquí se simula el balance restante).
    function coverageAfterWithdraw(uint256 amountWei) public view returns (uint256) {
        uint256 supply = gold.totalSupply();
        if (supply == 0) return BPS;
        uint256 liability = (supply * spotPriceWei()) / 1 ether;
        if (liability == 0) return BPS;
        uint256 remaining = address(this).balance > amountWei
            ? address(this).balance - amountWei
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
        require(pendingSplit.eta > 0, "no proposal");
        require(block.timestamp >= pendingSplit.eta, "timelock");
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
        pendingWallets = WalletsProposal({
            treasury: treasury_,
            founder: founder_,
            eta: block.timestamp + CONFIG_TIMELOCK
        });
        emit WalletsProposed(treasury_, founder_, pendingWallets.eta);
    }

    function executeWallets() external onlyOwner {
        require(pendingWallets.eta > 0, "no proposal");
        require(block.timestamp >= pendingWallets.eta, "timelock");
        treasuryWallet = pendingWallets.treasury;
        founderWallet = pendingWallets.founder;
        delete pendingWallets;
        emit WalletsUpdated(treasuryWallet, founderWallet);
    }

    function proposeOperator(address operator_) external onlyOwner {
        require(operator_ != address(0), "zero operator");
        pendingOperator = OperatorProposal({
            operator: operator_,
            eta: block.timestamp + CONFIG_TIMELOCK
        });
        emit OperatorProposed(operator_, pendingOperator.eta);
    }

    function executeOperator() external onlyOwner {
        require(pendingOperator.eta > 0, "no proposal");
        require(block.timestamp >= pendingOperator.eta, "timelock");
        emit OperatorUpdated(operator, pendingOperator.operator);
        operator = pendingOperator.operator;
        delete pendingOperator;
    }

    // ------------------------------------------------------------ paquetes/dueño
    function addPackage(uint256 goldAmount, uint256 discountBps)
        external
        onlyOwner
    {
        require(packages.length < MAX_PACKAGES, "too many packages");
        require(goldAmount > 0 && goldAmount <= 10_000 ether, "bad gold");
        require(discountBps <= 3_000, "discount too high");
        packages.push(Package({gold: goldAmount, discountBps: discountBps, active: true}));
        emit PackageAdded(uint8(packages.length - 1), goldAmount, discountBps);
    }

    function setPackage(
        uint8 packageId,
        uint256 goldAmount,
        uint256 discountBps,
        bool active
    ) external onlyOwner {
        require(goldAmount > 0 && goldAmount <= 10_000 ether, "bad gold");
        require(discountBps <= 3_000, "discount too high");
        Package storage pkg = _package(packageId);
        pkg.gold = goldAmount;
        pkg.discountBps = discountBps;
        pkg.active = active;
        emit PackageUpdated(packageId, goldAmount, discountBps, active);
    }

    /// Pausa compras y mints del operador. Vender, quemar y
    /// reclamar migración siguen abiertos (salida del jugador).
    function setPaused(bool paused_) external onlyOwner {
        paused = paused_;
        emit PausedChanged(paused_);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        require(newOwner != address(0), "zero owner");
        pendingOwner = newOwner;
        emit OwnershipTransferStarted(owner, newOwner);
    }

    function acceptOwnership() external {
        require(msg.sender == pendingOwner, "not pending owner");
        emit OwnershipTransferred(owner, pendingOwner);
        owner = pendingOwner;
        pendingOwner = address(0);
    }

    function _send(address to, uint256 amountWei) internal {
        (bool ok,) = payable(to).call{value: amountWei}("");
        require(ok, "send failed");
    }

    receive() external payable {}
}
