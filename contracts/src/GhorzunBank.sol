// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {GhorzunGoldV5} from "./GhorzunGoldV5.sol";

/// @title GhorzunBank — contrato Banco de Ghorzun (v0.223)
/// @notice CREADO, COMPILADO Y PROBADO, SIN DESPLEGAR NI FIRMAR.
/// Activación (requiere confirmación expresa del dueño con
/// vista previa, actualización grande 0.232): desplegar en
/// Base Sepolia con el GGOLD actual
/// (0x034E33c0b7C9f453fF6ca4Bf3d0D30099b47e7dF) como
/// walletGoldToken, sembrar liquidez real, pausar compra/venta
/// de la economía V7, registrar el snapshot de oro en juego de
/// cada jugador (registerMigration / registerMigrationBatch) y
/// solo entonces conectar cliente/servidor. Hasta ese momento
/// el Banco del juego sigue sobre la V7 y este contrato NO está
/// activo: no debe afirmarse lo contrario.
///
/// Diseño aprobado por el usuario (2026-12-22, «Sí, haz el
/// contrato Banco así»): UN SOLO saldo de oro en cadena,
/// custodiado por este contrato (`goldBalance`), sin doble
/// libro oro-en-juego / GGOLD-en-wallet. El contrato es quien
/// mueve el oro de los usuarios dentro del juego:
///
/// - Comprar (`buyPackage`): pagas ETH por paquete
///   (20/110/240 con descuento 0/909/1667 bps, misma curva
///   flotante que la V7), reparto 60% liquidez / 30%
///   tesorería / 10% fundador (5% al referidor desde
///   tesorería) y el oro se acredita a tu saldo en el Banco.
/// - Vender (`sellGold`): desde tu saldo, recibes ETH menos
///   el 30% a tesorería (70% neto), topes 240/día por jugador
///   Y 240/día global, bruto capado a la parte proporcional
///   de la liquidez real y al 50% de la curva (anti-wash V7).
/// - Gastar (`spendGold`): tienda (hasta 5 ítems por firma),
///   mejoras (incl. nivel 5) y servicios premium debitan tu
///   saldo con una firma; el gasto quema (sale de circulación,
///   totalGoldSupply baja) y emite evento con categoría.
/// - Ganar: Fundición (`creditSmeltery`, claim desde 1 oro,
///   topes 12/día jugador y 240 global) y oro ganado de
///   misiones/enemigos (`creditEarned`, 15/día jugador y 500
///   global) acreditan al MISMO saldo vendible, solo operator
///   (el servidor valida antes) y con creditId idempotente:
///   repetir un crédito revierte, nunca acredita dos veces.
/// - Consumo (`debitConsumption`): upkeep de salas nv5 y robo
///   del goblin no pueden firmar cada minuto; el operator los
///   debita en lote validado por el servidor, con debitId
///   idempotente y topes diarios duros en cadena.
/// - Historial: cada movimiento emite evento indexado por
///   jugador (compra, venta, gasto, consumo, ganancia,
///   fundición, migración); la pestaña Historial lee 10 por
///   página desde los eventos, sin servidor.
/// - Migración sin doble gasto: el oro EN JUEGO del snapshot
///   se registra una vez por el owner (ventana + cap de
///   snapshot) y se reclama una vez (`claimMigration`); el
///   GGOLD EN WALLET se entrega al Banco
///   (`migrateWalletGold`, transferFrom y bloqueado para
///   siempre, sin función de retirada) y se acredita 1:1.
///   Reclamar/migrar y además vender el GGOLD viejo es
///   imposible: o el token queda bloqueado aquí o no hay
///   crédito. Gastar el derecho antes de reclamar lo reduce
///   en cadena (`reduceMigrationEntitlement`, atómico).
/// - Roles separados owner/tesorería/fundador/operator (las
///   wallets de rol no pueden comprar, vender ni gastar),
///   timelocks de configuración/paquetes (2 días) y de
///   retirada de liquidez (7 días, máx. 10% y cobertura
///   neta >= 100%), paquetes con límites duros y chequeo
///   anti-arbitraje al activarlos, cap de supply total y
///   pausas separadas de compra y venta. Sin proxy.
contract GhorzunBank {
    uint256 internal constant BPS = 10_000;
    uint256 internal constant MAX_PACKAGES = 256;
    /// Cap del oro total en saldos del Banco (como el token).
    uint256 public constant MAX_GOLD_SUPPLY = 10_000_000 ether;
    uint256 public constant SMELTERY_CLAIM_MIN = 1 ether;
    uint256 public constant SMELTERY_MAX_DAILY = 12 ether;
    uint256 public constant SMELTERY_MAX_DAILY_GLOBAL = 240 ether;
    uint256 public constant EARNED_MAX_DAILY_PER_PLAYER = 15 ether;
    uint256 public constant EARNED_MAX_DAILY_GLOBAL = 500 ether;
    /// Consumo automático (upkeep nv5 máx. ~23,76/día si las 4
    /// salas consumen 24 h + robo máx. 3/incidente): tope duro
    /// diario por jugador y global para el débito del operator.
    uint256 public constant CONSUMPTION_MAX_DAILY_PER_PLAYER = 30 ether;
    uint256 public constant CONSUMPTION_MAX_DAILY_GLOBAL = 5_000 ether;
    uint256 public constant MIGRATION_CAP_PER_PLAYER = 10_000 ether;
    uint256 public constant MIGRATION_CAP_TOTAL = 1_000_000 ether;
    uint256 public constant MIGRATION_BATCH_MAX = 100;
    uint256 public constant MIGRATION_REDUCE_MAX_PER_CALL = 25 ether;
    uint256 public constant MIGRATION_REDUCE_MAX_DAILY = 50 ether;
    uint256 public constant MIGRATION_REDUCE_MAX_DAILY_GLOBAL = 500 ether;
    /// Vender: comisión del 30% a tesorería; jugador 70%.
    uint256 public constant WITHDRAW_FEE_BPS = 3_000;
    uint256 public constant SELL_MAX_DAILY_PER_PLAYER = 60 ether;
    uint256 public constant SELL_MAX_DAILY_GLOBAL = 240 ether;
    uint256 public constant REFERRAL_BPS = 500;
    uint256 public constant CONFIG_TIMELOCK = 2 days;
    uint256 public constant WITHDRAW_TIMELOCK = 7 days;
    uint256 public constant PACKAGE_MAX_GOLD = 1_000 ether;
    uint256 public constant PACKAGE_MAX_DISCOUNT_BPS = 2_000;
    uint256 public constant MIN_PRICING_RESERVE_GOLD = 5_000 ether;
    /// Tienda: hasta 5 ítems por firma (una sola transacción).
    uint8 internal constant MAX_ITEMS_PER_SPEND = 5;

    // Categorías de gasto/consumo (historial).
    uint8 internal constant SPEND_ITEM = 0;
    uint8 internal constant SPEND_UPGRADE = 1;
    uint8 internal constant SPEND_PREMIUM = 2;
    uint8 internal constant CONSUME_UPKEEP = 3;
    uint8 internal constant CONSUME_STEAL = 4;

    /// GGOLD actual en wallet: se entrega y bloquea al migrar.
    // run-10 EIP-170: sistema en storage SIN setter
    // (fijo tras constructor, como immutable).
    GhorzunGoldV5 public walletGoldToken;
    uint256 public immutable migrationDeadline;
    uint256 public immutable migrationSnapshotCap;
    address public owner;
    address public pendingOwner;
    uint256 public pendingOwnerExpiresAt;
    mapping(address => uint256) public pendingEth;
    uint256 public totalPendingEth;
    uint256 public lastLiquidityWithdrawAt;
    address public operator;
    address public treasuryWallet;
    address public founderWallet;
    uint256 public liquidityBps = 6_000;
    uint256 public treasuryBps = 3_000;
    uint256 public founderBps = 1_000;

    /// EL saldo único de oro de cada jugador, en cadena.
    mapping(address => uint256) public goldBalance;
    /// v0.336 (bajos 93/94): oro ganado bloqueado para vender
    /// hasta desbloqueo nivel 15 atestado por operator; el
    /// comprado/migrado se vende a cualquier nivel. Gastar sí
    /// puede usar el bloqueado (se consume primero).
    mapping(address => uint256) public earnedLockedBalance;
    mapping(address => bool) public earnedSellUnlocked;
    /// v0.336 (bajos 90/99/100/102): referido solo si el par
    /// comprador/referidor lo registró el operator; un alt
    /// pasado en buyPackage no cobra.
    mapping(address => address) public registeredReferrer;
    /// v0.336 (bajos 92/95): la pausa no consume la ventana
    /// de migración; el deadline efectivo se extiende.
    uint256 public pausedSince;
    uint256 public totalPausedDuration;
    /// Suma de todos los saldos (supply del Banco).
    uint256 public totalGoldSupply;

    /// Reserva de PRECIO (índice de cotización oro/ETH), no ETH
    /// depositado: el ETH real es address(this).balance.
    uint256 public pricingReserveEth;
    uint256 public pricingReserveGold;
    uint256 public liquidityAccumulatedEth;
    uint256 public totalGoldBought;
    uint256 public totalGoldSold;
    uint256 public totalGoldSpent;
    uint256 public totalGoldConsumed;
    uint256 public totalSmelteryCredited;
    uint256 public totalEarnedCredited;
    uint256 public totalMigrationRegistered;
    uint256 public totalMigrationClaimed;
    uint256 public totalWalletGoldMigrated;
    uint256 public totalWithdrawFeesWei;
    bool public paused;
    bool public sellPaused;
    /// v0.326 (run-6): suspensión instantánea del operator y
    /// registro de migración con timelock, como en BankV2.
    bool public operatorSuspended;
    bytes32 public pendingMigrationHash;
    uint256 public pendingMigrationEta;
    mapping(bytes32 => bool) public usedReductionIds;
    mapping(address => mapping(uint256 => uint256)) public migrationReducedOn;
    mapping(uint256 => uint256) public migrationReducedGlobalOn;
    bool private _entered;

    struct Package {
        uint256 gold;
        uint256 discountBps;
        bool active;
    }

    Package[] public packages;
    mapping(address => mapping(uint256 => uint256)) public smelteryCreditedOn;
    mapping(uint256 => uint256) public smelteryCreditedGlobalOn;
    mapping(address => mapping(uint256 => uint256)) public earnedCreditedOn;
    mapping(uint256 => uint256) public earnedCreditedGlobalOn;
    mapping(address => mapping(uint256 => uint256)) public consumedOn;
    mapping(uint256 => uint256) public consumedGlobalOn;
    mapping(address => mapping(uint256 => uint256)) public soldOn;
    mapping(uint256 => uint256) public soldGlobalOn;
    mapping(address => uint256) public migrationEntitlement;
    mapping(address => uint256) public migrationClaimed;
    mapping(address => bool) public migrationRegistered;
    mapping(address => uint256) public walletGoldLocked;
    /// v0.593 (run-8): topes de referido y gasto (como V2+).
    uint256 public constant REFERRAL_MAX_DAILY_PER_REFERRER = 0.1 ether;
    uint256 public constant REFERRAL_MAX_DAILY_GLOBAL = 0.5 ether;
    uint256 public constant SPEND_MAX_PER_CALL = 1_000 ether;
    uint256 public constant SPEND_MAX_DAILY_PER_PLAYER = 2_000 ether;
    mapping(address => mapping(uint256 => uint256)) public referralPaidOn;
    mapping(uint256 => uint256) public referralPaidGlobalOn;
    mapping(address => mapping(uint256 => uint256)) public spentOn;
    /// v0.593 (run-8): total descontado del derecho por
    /// migración desde wallet (presupuesto único).
    mapping(address => uint256) internal migrationWalletNetted;
    /// v0.593 (run-8): oro ganado desbloqueado; revocar el
    /// desbloqueo lo vuelve a bloquear.
    mapping(address => uint256) internal earnedUnlockedAmount;
    /// Idempotencia de créditos/débitos del operator: un id
    /// usado nunca vuelve a mover oro (doble gasto cerrado).
    mapping(bytes32 => bool) public usedCreditIds;
    /// v0.594 (run-9): namespace de gasto separado del de
    /// crédito (mapping propio: sin colisión fabricable).
    mapping(bytes32 => bool) internal usedSpendIds;
    mapping(bytes32 => bool) public usedDebitIds;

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
    address public sellUnlockAttestor;
    /// v0.593 (run-8): cambio de atestador con timelock.
    address internal pendingAttestor;
    uint256 internal pendingAttestorEta;
    event SellUnlockAttestorProposed(address indexed attestor, uint256 eta);
    event SellUnlockAttestorUpdated(address indexed attestor);
    PackageProposal public pendingPackage;

    /// Compra: misma firma que PackagePurchased de la V7 para
    /// que el Historial la lea igual (oro acreditado al saldo).
    event PackagePurchased(
        address indexed buyer,
        uint8 indexed packageId,
        uint256 goldCredited,
        uint256 costWei,
        uint256 liquidityWei,
        uint256 treasuryWei,
        uint256 founderWei,
        uint256 referralWei,
        address indexed referrer,
        uint256 spotPriceWeiAfter
    );
    /// Venta con desglose completo (bruto acotado por respaldo,
    /// comisión 30% a tesorería, neto 70% al jugador). Misma
    /// firma que GoldSold de la V6/V7.
    event GoldSold(
        address indexed seller,
        uint256 goldDebited,
        uint256 grossWei,
        uint256 feeWei,
        uint256 netWei,
        uint256 spotPriceWeiAfter
    );
    /// Gasto firmado por el jugador: categoría 0 ítem (hasta
    /// 5 por firma), 1 mejora/nivel 5, 2 servicio premium.
    /// refId = intención del servidor (recuperación de entrega).
    event GoldSpent(
        address indexed player,
        uint256 amount,
        uint8 category,
        uint8 itemCount,
        bytes32 refId,
        uint256 balanceAfter
    );
    /// Consumo automático debitado por el operator validado:
    /// categoría 3 upkeep nv5, 4 robo. debitId idempotente.
    event GoldConsumed(
        address indexed player,
        uint256 amount,
        uint8 category,
        bytes32 debitId,
        uint256 balanceAfter
    );
    event SmelteryGoldCredited(
        address indexed player,
        uint256 amount,
        uint256 creditedToday,
        uint256 dailyCap,
        bytes32 creditId
    );
    event EarnedGoldCredited(
        address indexed player,
        uint256 amount,
        uint256 creditedToday,
        bytes32 creditId
    );
    event MigrationRegistered(address indexed player, uint256 amount);
    event MigrationClaimed(address indexed player, uint256 amount, uint256 claimedTotal);
    event MigrationEntitlementReduced(
        address indexed player, uint256 amount, uint256 entitlementAfter
    );
    event WalletGoldMigrated(
        address indexed player, uint256 amount, uint256 lockedTotal
    );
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
    event OwnershipTransferStarted(address indexed previous, address indexed pending);
    event OwnershipTransferred(address indexed previous, address indexed current);
    event OperatorSuspendedChanged(bool suspended);
    event MigrationRegistrationProposed(bytes32 batchHash, uint256 count, uint256 eta);
    event MigrationCorrected(address indexed player, uint256 oldAmount, uint256 newAmount);

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner");
        _;
    }
    modifier onlyOperatorActive() {
        require(msg.sender == operator, "not operator");
        require(!operatorSuspended, "operator suspended");
        _;
    }

    modifier nonReentrant() {
        require(!_entered, "reentrant");
        _entered = true;
        _;
        _entered = false;
    }

    /// owner = msg.sender; operator, tesorería y fundador deben
    /// ser direcciones distintas entre sí y del owner.
    /// msg.value siembra liquidez REAL (respaldo de ventas).
    constructor(
        address walletGoldToken_,
        address treasury_,
        address founder_,
        address operator_,
        uint256 pricingReserveEth_,
        uint256 pricingReserveGold_,
        uint256 migrationSnapshotCap_,
        uint256 migrationWindowSeconds_
    ) payable {
        require(
            migrationSnapshotCap_ <= MIGRATION_CAP_TOTAL,
            "snapshot cap too high"
        );
        require(migrationWindowSeconds_ > 0, "zero migration window");
        require(
            migrationWindowSeconds_ <= 365 days, "migration window too long"
        );
        // v0.594 (run-9): desigualdades cruzadas token/
        // walletGold/USDC/feed/roles, todas distintas y
        // no cero (antes token==rol o usdc==feed pasaba).
        {
            // run-12: address(this) en el array: ningun rol
            // ni sistema puede ser el propio banco.
            address[6] memory a = [walletGoldToken_, msg.sender, operator_, treasury_, founder_, address(this)];
            for (uint256 i = 0; i < 6; i++) {
                if (a[i] == address(0)) revert("roles must be distinct");
                for (uint256 j = i + 1; j < 6; j++)
                    if (a[i] == a[j]) revert("roles must be distinct");
            }
        }
        require(pricingReserveEth_ > 0, "zero eth reserve");
        require(
            pricingReserveGold_ > MIN_PRICING_RESERVE_GOLD,
            "gold reserve too small"
        );
        // run-14: banda dura del ancla inicial 0,001-0,025
        // ETH/oro (esperado ~0,005) + topes anti-overflow.
        // Sin esto un error de unidades (1 wei / 100.000 oro,
        // spot 0) desplegaba y pasaba los post-checks, y el
        // paquete de 240 oro costaba 1-2 wei. Los topes van
        // ANTES de multiplicar: ningun producto desborda.
        require(pricingReserveEth_ <= 1_000_000 ether, "anchor too big");
        require(pricingReserveGold_ <= 10_000_000 ether, "anchor too big");
        require(pricingReserveEth_ * 1_000 >= pricingReserveGold_,
            "anchor spot below band");
        require(pricingReserveEth_ * 40 <= pricingReserveGold_,
            "anchor spot above band");
        walletGoldToken = GhorzunGoldV5(walletGoldToken_);
        migrationSnapshotCap = migrationSnapshotCap_;
        migrationDeadline = block.timestamp + migrationWindowSeconds_;
        owner = msg.sender;
        operator = operator_;
        treasuryWallet = treasury_;
        founderWallet = founder_;
        pricingReserveEth = pricingReserveEth_;
        pricingReserveGold = pricingReserveGold_;
        packages.push(Package({gold: 20 ether, discountBps: 0, active: true}));
        packages.push(Package({gold: 110 ether, discountBps: 909, active: true}));
        packages.push(Package({gold: 240 ether, discountBps: 1667, active: true}));
        // v0.326 (run-6 #18): nace pausado del todo hasta que
        // el owner siembre, registre el snapshot con timelock
        // y abra explícitamente.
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
        // run-10/11: ningun rol ni el atestador (actual o
        // pendiente) puede ser sistema ni coincidir con otro.
        address[6] memory roles = [owner_, operator_, treasury_,
            founder_, sellUnlockAttestor, pendingAttestor];
        address[2] memory sys = [address(walletGoldToken), address(this)];
        for (uint256 i = 0; i < 6; i++) {
            if (i < 4 && roles[i] == address(0)) revert("roles must be distinct");
            for (uint256 j = 0; j < 2; j++)
                if (roles[i] == sys[j]) revert("roles must be distinct");
            for (uint256 j = i + 1; j < 6; j++)
                if (roles[i] != address(0) && roles[i] == roles[j])
                    revert("roles must be distinct");
        }
    }

    // run-11: roles, atestador, pendientes de rol y
    // contratos sistema nunca operan ni reciben credito,
    // migracion ni rescate (wash/mint a rol o a sistema).
    // run-12: predicado comun rol/pendiente/atestador/
    // sistema; lo usan operar y el pago de referido (antes
    // el referido solo excluia roles actuales).
    function _isRoleWallet(address who) internal view returns (bool) {
        address[11] memory bad = [owner, operator, treasuryWallet, founderWallet, sellUnlockAttestor, pendingAttestor, pendingOwner, pendingWallets.treasury, pendingWallets.founder, pendingOperator.operator, address(walletGoldToken)];
        for (uint256 i = 0; i < 11; i++)
            if (who == bad[i]) return true;
        return who == address(0) || who == address(this);
    }

    function _requireNotRoleWallet(address who) internal view {
        require(!_isRoleWallet(who),
            "role wallet cannot trade");
    }

    // ------------------------------------------------------------ saldo
    /// El único saldo de oro del jugador (para la UI: un solo
    /// número visible en Comprar / Vender / Historial).
    function goldBalanceOf(address player) public view returns (uint256) {
        return goldBalance[player];
    }

    function sellableGoldOf(address player) public view returns (uint256) {
        uint256 locked = earnedLockedBalance[player];
        uint256 bal = goldBalance[player];
        return bal > locked ? bal - locked : 0;
    }

    function effectiveMigrationDeadline() public view returns (uint256) {
        uint256 extra = totalPausedDuration + totalSellPausedDuration;
        if (paused && pausedSince > 0 && block.timestamp > pausedSince)
            extra += block.timestamp - pausedSince;
        if (sellPaused && sellPausedSince > 0 && block.timestamp > sellPausedSince)
            extra += block.timestamp - sellPausedSince;
        return migrationDeadline + extra;
    }

    /// Operator atesta nivel >=15 (verificado en servidor):
    /// desbloquea la venta del oro ganado presente y futuro.
    /// v0.593 (run-8): proponer atestador; rige tras el
    /// timelock de config y con evento (antes instantáneo).
    function setSellUnlockAttestor(address attestor) external onlyOwner {
        require(attestor != address(0), "zero attestor");
        _requireNotRoleWallet(attestor);
        pendingAttestor = attestor;
        pendingAttestorEta = block.timestamp + CONFIG_TIMELOCK;
    }

    function executeSellUnlockAttestor() external onlyOwner {
        _checkEta(pendingAttestorEta);
        _requireZeroWallet(pendingAttestor);
        sellUnlockAttestor = pendingAttestor;
        pendingAttestor = address(0);
        _requireDistinctRoles(owner, operator, treasuryWallet, founderWallet);
        pendingAttestorEta = 0;
        emit SellUnlockAttestorUpdated(sellUnlockAttestor);
    }

    function setEarnedSellUnlocked(address player, bool unlocked)
        external
    {
        // v0.460 (run-7 #12): atesta una clave distinta del
        // operator que acredita; sin atestador fijado, nadie.
        require(sellUnlockAttestor != address(0) && msg.sender == sellUnlockAttestor && player != msg.sender, "not attestor");
        // run-10: revocar dos veces es no-op (antes la
        // segunda dejaba locked=0 y desbloqueaba todo);
        // el relock suma el locked ya existente.
        if (!unlocked && !earnedSellUnlocked[player]) return;
        earnedSellUnlocked[player] = unlocked;
        if (unlocked) {
            earnedUnlockedAmount[player] += earnedLockedBalance[player];
            earnedLockedBalance[player] = 0;
        } else {
            uint256 relock = earnedLockedBalance[player]
                + earnedUnlockedAmount[player];
            earnedUnlockedAmount[player] = 0;
            earnedLockedBalance[player] = relock < goldBalance[player]
                ? relock : goldBalance[player];
        }
    }

    /// Registra el par referido una sola vez (operator, tras
    /// validar el código en servidor). No se puede cambiar.
    function registerReferral(address buyer, address referrer)
        external onlyOperatorActive
    {
        require(!paused, "paused");
        require(buyer != address(0) && referrer != address(0), "zero");
        require(buyer != referrer, "self referral");
        _requireNotRoleWallet(buyer);
        _requireNotRoleWallet(referrer);
        require(registeredReferrer[buyer] == address(0), "already registered");
        registeredReferrer[buyer] = referrer;
    }

    function _creditEarned(address player, uint256 amount) internal {
        _credit(player, amount);
        if (!earnedSellUnlocked[player])
            earnedLockedBalance[player] += amount;
            else earnedUnlockedAmount[player] += amount;
    }

    function _debitSellable(address player, uint256 amount) internal {
        require(sellableGoldOf(player) >= amount, "earned gold locked");
        // v0.594 (run-9): lo vendido sale primero del
        // ganado desbloqueado; sin esto el relock
        // bloqueaba oro comprado ya vendido.
        {
            uint256 eu = earnedUnlockedAmount[player];
            earnedUnlockedAmount[player] =
                eu > amount ? eu - amount : 0;
        }
        goldBalance[player] -= amount;
        totalGoldSupply -= amount;
    }

    function _credit(address player, uint256 amount) internal {
        require(player != address(0), "zero player");
        _requireNotRoleWallet(player);
        require(amount > 0, "zero amount");
        require(totalGoldSupply + amount <= MAX_GOLD_SUPPLY, "supply cap");
        goldBalance[player] += amount;
        totalGoldSupply += amount;
    }

    function _debit(address player, uint256 amount) internal {
        require(amount > 0, "zero amount");
        require(goldBalance[player] >= amount, "insufficient gold");
        uint256 locked = earnedLockedBalance[player];
        earnedLockedBalance[player] =
            locked > amount ? locked - amount : 0;
        {
            uint256 rest = amount > locked ? amount - locked : 0;
            uint256 eu = earnedUnlockedAmount[player];
            earnedUnlockedAmount[player] = eu > rest ? eu - rest : 0;
        }
        goldBalance[player] -= amount;
        totalGoldSupply -= amount;
    }

    // ------------------------------------------------------------ vistas
    function spotPriceWei() public view returns (uint256) {
        return (pricingReserveEth * 1 ether) / pricingReserveGold;
    }

    function packageCount() public view returns (uint256) {
        return packages.length;
    }

    /// Migración registrada sin reclamar (v0.326, run-6
    /// #19/#20): pasivo igual que el supply reclamado.
    function unclaimedMigration() public view returns (uint256) {
        if (block.timestamp > effectiveMigrationDeadline() + 90 days) return 0;
        return totalMigrationRegistered > totalMigrationClaimed
            ? totalMigrationRegistered - totalMigrationClaimed
            : 0;
    }

    /// Pasivo neto redimible: (supply + sin reclamar) x spot x 70%.
    function redeemableLiabilityWei() public view returns (uint256) {
        uint256 gross = ((totalGoldSupply + unclaimedMigration())
            * spotPriceWei()) / 1 ether;
        return (gross * (BPS - WITHDRAW_FEE_BPS)) / BPS;
    }

    /// Cobertura real en bps frente al pasivo NETO redimible.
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

    /// Cotización de venta con desglose: bruto acotado por la
    /// parte proporcional de la liquidez real (balance x oro /
    /// supply total) y al 50% de la curva, comisión 30% a
    /// tesorería y neto del jugador (70%).
    function quoteSellDetailed(uint256 goldAmount)
        public
        view
        returns (uint256 grossWei, uint256 feeWei, uint256 netWei)
    {
        require(goldAmount > 0, "zero gold");
        uint256 curveGross = (pricingReserveEth * goldAmount)
            / (pricingReserveGold + goldAmount);
        uint256 denominator = totalGoldSupply + unclaimedMigration();
        uint256 proRata = denominator == 0
            ? 0
            : (availableLiquidityWei() * goldAmount) / denominator;
        uint256 curveCap = curveGross / 2;
        grossWei = curveCap < proRata ? curveCap : proRata;
        feeWei = (grossWei * WITHDRAW_FEE_BPS) / BPS;
        netWei = grossWei - feeWei;
    }

    function quoteSell(uint256 goldAmount) public view returns (uint256) {
        (,, uint256 netWei) = quoteSellDetailed(goldAmount);
        return netWei;
    }

    function migrationRemaining(address player) public view returns (uint256) {
        uint256 entitlement = migrationEntitlement[player];
        uint256 claimed = migrationClaimed[player];
        return entitlement > claimed ? entitlement - claimed : 0;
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

    // ------------------------------------------------------------ comprar
    /// Compra un paquete con ETH: el oro se acredita a tu saldo
    /// en el Banco y el pago se reparte 60% liquidez (queda en
    /// el contrato) / 30% tesorería / 10% fundador; con
    /// referidor válido, 5% del coste sale de tesorería.
    /// `maxCostWei` es el tope de la vista previa; el exceso se
    /// devuelve. Sin approve ni token en wallet.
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
        require(goldAmount >= minGoldOut, "package changed");

        uint256 referralWei = 0;
        address validReferrer = address(0);
        // Solo el referidor registrado por operator cobra;
        // el parámetro solo confirma, nunca elige un alt.
        address registered = registeredReferrer[msg.sender];
        if (
            registered != address(0) && referrer == registered
                && registered != msg.sender
                && !_isRoleWallet(registered)
        ) {
            referrer = registered;
            referralWei = (costWei * REFERRAL_BPS) / BPS;
            if (referralWei > treasuryWei) referralWei = treasuryWei;
            uint256 refDay = block.timestamp / 1 days;
            uint256 refLeft = REFERRAL_MAX_DAILY_PER_REFERRER
                > referralPaidOn[referrer][refDay]
                ? REFERRAL_MAX_DAILY_PER_REFERRER - referralPaidOn[referrer][refDay]
                : 0;
            uint256 refGlobalLeft = REFERRAL_MAX_DAILY_GLOBAL
                > referralPaidGlobalOn[refDay]
                ? REFERRAL_MAX_DAILY_GLOBAL - referralPaidGlobalOn[refDay]
                : 0;
            if (referralWei > refLeft) referralWei = refLeft;
            if (referralWei > refGlobalLeft) referralWei = refGlobalLeft;
            referralPaidOn[referrer][refDay] += referralWei;
            referralPaidGlobalOn[refDay] += referralWei;
            treasuryWei -= referralWei;
            validReferrer = referrer;
        }

        pricingReserveEth += liquidityWei;
        pricingReserveGold -= goldAmount;
        liquidityAccumulatedEth += liquidityWei;
        totalGoldBought += goldAmount;
        _credit(msg.sender, goldAmount);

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

    // ------------------------------------------------------------ vender
    /// Vende oro de tu saldo: se debita (quema), cobra el 30%
    /// de comisión a tesorería y te paga el 70% neto en ETH,
    /// todo de la liquidez REAL y nunca por encima de tu parte
    /// proporcional. Topes 240/día jugador y global.
    /// `minNetOut` protege del movimiento de precio.
    function sellGold(uint256 goldAmount, uint256 minNetOut)
        external
        nonReentrant
    {
        require(!paused && !sellPaused, "sell paused");
        _requireNotRoleWallet(msg.sender);
        require(goldAmount > 0, "zero gold");
        require(sellableGoldOf(msg.sender) >= goldAmount, "earned gold locked");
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
        require(grossWei < pricingReserveEth, "would drain anchor");
        soldOn[msg.sender][day] = soldToday;
        soldGlobalOn[day] = soldGlobalToday;
        pricingReserveGold += goldAmount;
        pricingReserveEth -= grossWei;
        totalGoldSold += goldAmount;
        totalWithdrawFeesWei += feeWei;
        _debitSellable(msg.sender, goldAmount);
        if (feeWei > 0) _send(treasuryWallet, feeWei);
        _send(msg.sender, netWei);
        emit GoldSold(msg.sender, goldAmount, grossWei, feeWei, netWei, spotPriceWei());
    }

    // ------------------------------------------------------------ gastar
    /// Gasta oro de tu saldo con una firma (popup de
    /// confirmación en el cliente con coste exacto y saldo
    /// resultante): tienda hasta 5 ítems por firma, mejoras
    /// (incl. subir a nivel 5) y servicios premium. El gasto
    /// quema: el oro sale de circulación. Sin approve.
    function spendGold(
        uint256 amount,
        uint8 category,
        uint8 itemCount,
        bytes32 refId
    ) external nonReentrant {
        require(!paused, "paused");
        _requireNotRoleWallet(msg.sender);
        require(amount > 0 && amount <= SPEND_MAX_PER_CALL, "spend cap");
        require(refId != bytes32(0), "zero ref");
        bytes32 spendKey = keccak256(
            abi.encodePacked("spend", msg.sender, refId));
        require(!usedSpendIds[spendKey], "spend already used");
        usedSpendIds[spendKey] = true;
        uint256 spendDay = block.timestamp / 1 days;
        require(spentOn[msg.sender][spendDay] + amount
            <= SPEND_MAX_DAILY_PER_PLAYER, "daily spend cap");
        spentOn[msg.sender][spendDay] += amount;
        require(
            category == SPEND_ITEM || category == SPEND_UPGRADE
                || category == SPEND_PREMIUM,
            "bad spend category"
        );
        if (category == SPEND_ITEM) {
            require(
                itemCount >= 1 && itemCount <= MAX_ITEMS_PER_SPEND,
                "bad item count"
            );
        } else {
            require(itemCount <= 1, "bad item count");
        }
        _debit(msg.sender, amount);
        totalGoldSpent += amount;
        emit GoldSpent(
            msg.sender, amount, category, itemCount, refId,
            goldBalance[msg.sender]
        );
    }

    // ------------------------------------------------------------ ganar
    /// Fundición: el operator acredita lo reclamado (desde 1
    /// oro) tras validar el servidor sala/nivel/orcos/tiempo,
    /// con tope diario por jugador (máx. duro 12) y global
    /// 240. creditId idempotente: repetir revierte.
    function creditSmeltery(
        address player,
        uint256 amount,
        uint256 dailyCap,
        bytes32 creditId
    ) external nonReentrant {
        require(msg.sender == operator, "not operator");
        require(!operatorSuspended, "operator suspended");
        require(!paused && !sellPaused, "paused");
        require(amount >= SMELTERY_CLAIM_MIN, "below claim min");
        require(dailyCap > 0 && dailyCap <= SMELTERY_MAX_DAILY, "bad cap");
        _useCreditId(creditId);
        uint256 day = block.timestamp / 1 days;
        uint256 creditedToday = smelteryCreditedOn[player][day] + amount;
        require(creditedToday <= dailyCap, "daily cap");
        uint256 globalToday = smelteryCreditedGlobalOn[day] + amount;
        require(globalToday <= SMELTERY_MAX_DAILY_GLOBAL, "global smeltery cap");
        smelteryCreditedOn[player][day] = creditedToday;
        smelteryCreditedGlobalOn[day] = globalToday;
        totalSmelteryCredited += amount;
        _creditEarned(player, amount);
        emit SmelteryGoldCredited(
            player, amount, creditedToday, dailyCap, creditId
        );
    }

    /// Oro ganado (misiones/enemigos/objetivos) validado por el
    /// servidor: acredita al mismo saldo vendible con topes
    /// 15/día jugador y 500 global. creditId idempotente.
    function creditEarned(address player, uint256 amount, bytes32 creditId)
        external
        nonReentrant
    {
        require(msg.sender == operator, "not operator");
        require(!operatorSuspended, "operator suspended");
        require(!paused && !sellPaused, "paused");
        require(amount > 0, "zero amount");
        _useCreditId(creditId);
        uint256 day = block.timestamp / 1 days;
        uint256 creditedToday = earnedCreditedOn[player][day] + amount;
        require(
            creditedToday <= EARNED_MAX_DAILY_PER_PLAYER, "player daily cap"
        );
        uint256 globalToday = earnedCreditedGlobalOn[day] + amount;
        require(globalToday <= EARNED_MAX_DAILY_GLOBAL, "global daily cap");
        earnedCreditedOn[player][day] = creditedToday;
        earnedCreditedGlobalOn[day] = globalToday;
        totalEarnedCredited += amount;
        _creditEarned(player, amount);
        emit EarnedGoldCredited(player, amount, creditedToday, creditId);
    }

    function _useCreditId(bytes32 creditId) internal {
        require(creditId != bytes32(0), "zero credit id");
        require(!usedCreditIds[creditId], "credit already used");
        usedCreditIds[creditId] = true;
    }

    // ------------------------------------------------------------ consumo
    /// Consumo automático (upkeep nv5 / robo): el operator lo
    /// debita en lote tras validarlo el servidor contra la
    /// partida, con debitId idempotente y topes diarios duros.
    /// Nunca debita por encima del saldo (revierte entero).
    function debitConsumption(
        address player,
        uint256 amount,
        uint8 category,
        bytes32 debitId
    ) external nonReentrant {
        require(msg.sender == operator, "not operator");
        require(!operatorSuspended, "operator suspended");
        require(!paused && !sellPaused, "paused");
        require(
            category == CONSUME_UPKEEP || category == CONSUME_STEAL,
            "bad consumption category"
        );
        require(debitId != bytes32(0), "zero debit id");
        require(!usedDebitIds[debitId], "debit already used");
        usedDebitIds[debitId] = true;
        uint256 day = block.timestamp / 1 days;
        uint256 consumedToday = consumedOn[player][day] + amount;
        require(
            consumedToday <= CONSUMPTION_MAX_DAILY_PER_PLAYER,
            "daily consumption cap"
        );
        uint256 globalToday = consumedGlobalOn[day] + amount;
        require(
            globalToday <= CONSUMPTION_MAX_DAILY_GLOBAL,
            "global consumption cap"
        );
        consumedOn[player][day] = consumedToday;
        consumedGlobalOn[day] = globalToday;
        _debit(player, amount);
        totalGoldConsumed += amount;
        emit GoldConsumed(
            player, amount, category, debitId, goldBalance[player]
        );
    }

    // ------------------------------------------------------------ migración
    /// Registro del snapshot de oro EN JUEGO: solo owner,
    /// dentro de la ventana y hasta el cap de snapshot del
    /// constructor, una sola vez por jugador.
    /// Registro de migración con timelock (v0.326, run-6):
    /// sin registro instantáneo; lote comprometido por hash,
    /// 2 días de espera y ejecución solo en pausa total.
    function proposeMigrationRegistration(
        address[] calldata players,
        uint256[] calldata amounts
    ) external onlyOwner {
        require(players.length == amounts.length, "length mismatch");
        require(
            players.length > 0 && players.length <= MIGRATION_BATCH_MAX,
            "bad batch"
        );
        pendingMigrationHash = keccak256(abi.encode(players, amounts));
        pendingMigrationEta = block.timestamp + CONFIG_TIMELOCK;
        // run-10 EIP-170: sin emit de propuesta (la tx del
        // owner y pendingMigrationHash/Eta son visibles).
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

    /// Corrección pre-reclamo en pausa total (v0.326).
    function _checkEta(uint256 eta) internal view {
        require(eta > 0 && block.timestamp >= eta, "timelock");
        require(block.timestamp <= eta + 7 days, "expired");
    }
    function _requirePausedSell() internal view {
        require(paused && sellPaused, "paused");
    }
    function _requireZeroWallet(address a) internal view {
        require(goldBalance[a] == 0 && migrationRemaining(a) == 0,
            "wallet has balance");
    }

    function correctMigration(address player, uint256 newAmount)
        external onlyOwner
    {
        _requireNotRoleWallet(player);
        _requirePausedSell();
        require(block.timestamp <= effectiveMigrationDeadline(), "expired");
        require(newAmount <= migrationEntitlement[player], "increase needs timelock");
        _applyCorrection(player, newAmount);
    }

    /// v0.460 (run-7): subir un derecho exige propuesta +
    /// timelock como el registro; bajar es instantaneo.
    function proposeMigrationCorrection(address player, uint256 newAmount)
        external onlyOwner
    {
        _requireNotRoleWallet(player);
        require(migrationRegistered[player] && migrationClaimed[player] == 0, "bad state");
        require(newAmount <= MIGRATION_CAP_PER_PLAYER, "cap");
        pendingCorrectionPlayer = player;
        pendingCorrectionAmount = newAmount;
        pendingCorrectionEta = block.timestamp + CONFIG_TIMELOCK;
    }

    function executeMigrationCorrection() external onlyOwner {
        _checkEta(pendingCorrectionEta);
        _requireNotRoleWallet(pendingCorrectionPlayer);
        _requirePausedSell();
        require(block.timestamp <= effectiveMigrationDeadline(), "expired");
        address player = pendingCorrectionPlayer;
        uint256 newAmount = pendingCorrectionAmount;
        pendingCorrectionPlayer = address(0);
        pendingCorrectionEta = 0;
        _applyCorrection(player, newAmount);
    }

    function _applyCorrection(address player, uint256 newAmount) internal {
        require(migrationRegistered[player], "not registered");
        require(migrationClaimed[player] == 0, "already claimed");
        require(newAmount <= MIGRATION_CAP_PER_PLAYER, "cap");
        uint256 oldAmount = migrationEntitlement[player];
        uint256 newTotal = totalMigrationRegistered - oldAmount + newAmount;
        require(newTotal <= migrationSnapshotCap, "snapshot cap");
        totalMigrationRegistered = newTotal;
        migrationEntitlement[player] = newAmount;
        emit MigrationCorrected(player, oldAmount, newAmount);
    }

    function _registerMigration(address player, uint256 amount) internal {
        require(block.timestamp <= effectiveMigrationDeadline(), "migration window closed");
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
        // run-10 EIP-170: sin emit por registro (como V5+).
    }

    /// Reduce el derecho sin reclamar (gasto previo a la
    /// activación neteado por el servidor): atómico en cadena
    /// y nunca por debajo de lo ya reclamado.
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
        require(block.timestamp <= effectiveMigrationDeadline(), "migration window closed");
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
        uint256 unclaimed = migrationRemaining(player);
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
        // run-10: lo reducido consume presupuesto de
        // migracion; sin esto, reclamar y luego migrar
        // wallet volvia a acreditar lo ya reducido.
        migrationWalletNetted[player] += reduced;
        emit MigrationEntitlementReduced(
            player, reduced, migrationEntitlement[player]
        );
    }

    /// Reclama el oro en juego registrado: se acredita entero
    /// a tu saldo del Banco, una sola vez. Segundo reclamo
    /// revierte (sin derecho restante).
    function claimMigration() external nonReentrant returns (uint256 amount) {
        require(!paused && !sellPaused, "paused");
        require(block.timestamp <= effectiveMigrationDeadline() + 90 days, "migration expired");
        _requireNotRoleWallet(msg.sender);
        amount = migrationRemaining(msg.sender);
        require(amount > 0, "nothing to claim");
        migrationClaimed[msg.sender] += amount;
        totalMigrationClaimed += amount;
        _credit(msg.sender, amount);
        emit MigrationClaimed(
            msg.sender, amount, migrationClaimed[msg.sender]
        );
    }

    /// Migra tu GGOLD en wallet al Banco: lo entregas
    /// (approve previo + transferFrom) y queda bloqueado aquí
    /// para siempre (sin retirada); se te acredita 1:1 en tu
    /// saldo. Sin entregar el token no hay crédito, y el token
    /// entregado ya no se puede vender en la economía anterior:
    /// doble gasto imposible. Solo dentro de la ventana.
    function migrateWalletGold(uint256 amount) external nonReentrant {
        require(!paused && !sellPaused, "paused");
        require(block.timestamp <= effectiveMigrationDeadline(), "migration window closed");
        _requireNotRoleWallet(msg.sender);
        require(amount > 0, "zero amount");
        walletGoldLocked[msg.sender] += amount;
        totalWalletGoldMigrated += amount;
        require(
            walletGoldToken.transferFrom(msg.sender, address(this), amount),
            "wallet gold transfer failed"
        );
        // v0.460 (run-7 #29): lo migrado desde wallet se
        // descuenta del derecho sin reclamar para que el
        // mismo oro no se acredite dos veces.
        // v0.593 (run-8): presupuesto único de migración.
        // Reclamar primero ya no deja migrar el mismo oro
        // otra vez: sin derecho restante solo se acredita el
        // exceso de lo migrado sobre el derecho original.
        uint256 remainingEntitlement = migrationRemaining(msg.sender);
        uint256 deduct = amount < remainingEntitlement
            ? amount : remainingEntitlement;
        uint256 creditAmount = amount;
        if (deduct > 0) {
            migrationEntitlement[msg.sender] -= deduct;
            totalMigrationRegistered -= deduct;
            migrationWalletNetted[msg.sender] += deduct;
        }
        if (deduct < amount) {
            uint256 budget = migrationEntitlement[msg.sender]
                + migrationWalletNetted[msg.sender];
            uint256 walletTotal = walletGoldLocked[msg.sender];
            uint256 walletBefore = walletTotal - amount;
            creditAmount = deduct
                + (walletTotal > budget ? walletTotal - budget : 0)
                - (walletBefore > budget ? walletBefore - budget : 0);
        }
        if (creditAmount > 0) _credit(msg.sender, creditAmount);
        emit WalletGoldMigrated(
            msg.sender, amount, walletGoldLocked[msg.sender]
        );
    }

    // ------------------------------------------------------------ liquidez
    function seedLiquidity() external payable {
        require(msg.value > 0, "zero seed");
        emit LiquiditySeeded(msg.sender, msg.value);
    }

    /// Propone retirar liquidez: ejecutable tras 7 días, máximo
    /// 10% del balance real, solo el excedente sobre el 100%
    /// del pasivo neto redimible y destino tesorería.
    function proposeWithdrawLiquidity(uint256 amountWei) external onlyOwner {
        require(amountWei > 0, "zero amount");
        pendingWithdraw = WithdrawProposal({
            amountWei: amountWei,
            eta: block.timestamp + WITHDRAW_TIMELOCK
        });
    }

    function executeWithdrawLiquidity() external onlyOwner nonReentrant {
        require(pendingWithdraw.amountWei > 0, "no proposal");
        _checkEta(pendingWithdraw.eta);
        uint256 amountWei = pendingWithdraw.amountWei;
        delete pendingWithdraw;
        require(amountWei <= availableLiquidityWei() / 10, "over 10% of balance");
        require(lastLiquidityWithdrawAt == 0 || block.timestamp >= lastLiquidityWithdrawAt + 30 days, "withdraw cooldown");
        require(amountWei < pricingReserveEth, "would drain anchor");
        uint256 remaining = availableLiquidityWei() - amountWei;
        require(
            remaining >= redeemableLiabilityWei(),
            "coverage floor 100% net"
        );
        // run-13: la reserva de precio no se desinfla al
        // retirar (como BankV5+, run-7 #91); suelo y cooldown
        // ya existian, faltaba cerrar el ratchet del spot.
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
    }

    function executeSplit() external onlyOwner {
        _checkEta(pendingSplit.eta);
        liquidityBps = pendingSplit.liquidityBps;
        treasuryBps = pendingSplit.treasuryBps;
        founderBps = pendingSplit.founderBps;
        delete pendingSplit;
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
    }

    function executeWallets() external onlyOwner {
        _checkEta(pendingWallets.eta);
        _requireDistinctRoles(
            owner, operator, pendingWallets.treasury, pendingWallets.founder
        );
        require(goldBalance[pendingWallets.treasury] == 0 && migrationRemaining(pendingWallets.treasury) == 0, "role wallet has gold");
        require(goldBalance[pendingWallets.founder] == 0 && migrationRemaining(pendingWallets.founder) == 0, "role wallet has gold");
        treasuryWallet = pendingWallets.treasury;
        founderWallet = pendingWallets.founder;
        delete pendingWallets;
    }

    function proposeOperator(address operator_) external onlyOwner {
        _requireDistinctRoles(owner, operator_, treasuryWallet, founderWallet);
        pendingOperator = OperatorProposal({
            operator: operator_,
            eta: block.timestamp + CONFIG_TIMELOCK
        });
    }

    function executeOperator() external onlyOwner {
        _checkEta(pendingOperator.eta);
        _requireDistinctRoles(
            owner, pendingOperator.operator, treasuryWallet, founderWallet
        );
        require(goldBalance[pendingOperator.operator] == 0 && migrationRemaining(pendingOperator.operator) == 0, "role wallet has gold");
        emit OperatorUpdated(operator, pendingOperator.operator);
        operator = pendingOperator.operator;
        delete pendingOperator;
    }

    // ------------------------------------------------------------ paquetes timelock
    /// Crear o cambiar un paquete exige propuesta + timelock de
    /// 2 días, con límites duros y chequeo anti-arbitraje al
    /// ejecutar (ningún paquete activo nace arbitrable).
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
        // run-10 EIP-170: sin emit de propuesta.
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
        // run-10 EIP-170: sin emit de propuesta.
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
        } else {
            Package storage pkg = _package(proposal.packageId);
            pkg.gold = proposal.gold;
            pkg.discountBps = proposal.discountBps;
            pkg.active = proposal.active;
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
    /// Suspensión instantánea del operator (v0.326, run-6
    /// #23): corta créditos, consumo y reducciones sin
    /// esperar el timelock de rotación.
    function setOperatorSuspended(bool suspended) external onlyOwner {
        operatorSuspended = suspended;
    }

    /// Pausa comprar, ganar, consumir y migrar (v0.326: el
    /// consumo del operator ya no sigue abierto en pausa).
    function _bankSellPause() internal {
        if (sellPausedSince > 0) {
            totalSellPausedDuration += block.timestamp - sellPausedSince;
            sellPausedSince = 0;
        }
    }

    function setPaused(bool paused_) external onlyOwner {
        if (paused_ && !paused) pausedSince = block.timestamp;
        if (!paused_ && paused && pausedSince > 0) {
            totalPausedDuration += block.timestamp - pausedSince;
            pausedSince = 0;
        }
        if (paused_ && !paused && sellPaused) _bankSellPause();
        if (!paused_ && paused && sellPaused && sellPausedSince == 0) {
            sellPausedSince = block.timestamp;
        }
        paused = paused_;
    }

    /// Pausa de emergencia de la venta y la migración.
    function setSellPaused(bool sellPaused_) external onlyOwner {
        if (sellPaused_ && !sellPaused && !paused) sellPausedSince = block.timestamp;
        if (!sellPaused_ && sellPaused) _bankSellPause();
        sellPaused = sellPaused_;
    }

    function transferOwnership(address newOwner) external onlyOwner {
        _requireDistinctRoles(newOwner, operator, treasuryWallet, founderWallet);
        pendingOwner = newOwner;
        pendingOwnerExpiresAt = block.timestamp + 7 days;
        // run-10 EIP-170: sin emit de propuesta.
    }

    function acceptOwnership() external {
        require(msg.sender == pendingOwner, "not pending owner");
        require(block.timestamp <= pendingOwnerExpiresAt, "pending owner expired");
        _requireDistinctRoles(pendingOwner, operator, treasuryWallet, founderWallet);
        _requireZeroWallet(pendingOwner);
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
        pendingAttestor = address(0);
        pendingAttestorEta = 0;
        pendingMigrationEta = 0;
        emit OwnershipTransferred(owner, pendingOwner);
        owner = pendingOwner;
        pendingOwner = address(0);
    }

    function availableLiquidityWei() public view returns (uint256) {
        uint256 balance = address(this).balance;
        return balance > totalPendingEth ? balance - totalPendingEth : 0;
    }

    function withdrawPendingEth() external nonReentrant {
        _withdrawPendingEth(msg.sender);
    }

    function withdrawPendingEthTo(address to) external nonReentrant {
        require(to != address(0), "zero to");
        _withdrawPendingEth(to);
    }

    function _withdrawPendingEth(address to) internal {
        uint256 amount = pendingEth[msg.sender];
        require(amount > 0, "nothing pending");
        pendingEth[msg.sender] = 0;
        totalPendingEth -= amount;
        (bool ok,) = payable(to).call{value: amount}("");
        require(ok, "send failed");
    }

    /// v0.460 (run-7 #49): un destino que rechaza ETH ya no
    /// bloquea compras/ventas; queda en escrow reclamable.
    function _send(address to, uint256 amountWei) internal {
        (bool ok,) = payable(to).call{value: amountWei}("");
        if (!ok) {
            pendingEth[to] += amountWei;
            totalPendingEth += amountWei;
        }
    }

    receive() external payable {}
}
