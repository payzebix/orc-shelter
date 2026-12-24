// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title GhorzunGoldShop — cobro y distribución de oro de Ghorzun
/// @notice Compra de monedas de oro del juego con ETH nativo de
/// Base Sepolia (testnet, chainId 84532) a 0,005 ETH por oro.
/// Paquetes: 20 / 110 / 240 de oro. Límites aplicados EN CADENA
/// por wallet: cada paquete 1 vez por día UTC y tope total de
/// 240 de oro comprado al día. Distribución inmediata: 95% a la
/// tesorería y 5% a quien refirió al comprador (si tiene
/// referidor registrado); sin referidor, el 100% a la tesorería.
/// El oro es saldo del juego: este contrato cobra y emite el
/// evento GoldPurchased, que el servidor del juego verifica
/// antes de acreditar. Sin token, sin proxy, sin custodia: el
/// ETH sale en la misma transacción de la compra.
/// @dev Despliegue pendiente de confirmación del dueño (v0.146).
/// Constructor: treasury = wallet tesorería del dueño; owner =
/// quien despliega.
contract GhorzunGoldShop {
    /// Precio aprobado: 1 moneda de oro = 0,005 ETH.
    uint256 public constant PRICE_PER_GOLD = 0.005 ether;
    /// Tope total de oro comprado por wallet y día UTC.
    uint256 public constant DAILY_GOLD_CAP = 240;
    /// Parte de quien refirió: 5% del pago (500 puntos básicos).
    uint256 public constant REFERRAL_BPS = 500;
    uint256 public constant BPS_DENOMINATOR = 10_000;

    /// Wallet tesorería que recibe el 95% (100% sin referidor).
    address public treasury;
    /// Dueño: puede pausar compras y cambiar la tesorería.
    address public owner;
    /// v0.593 (run-8): ownership en dos pasos.
    address public pendingOwner;
    uint256 public pendingOwnerEta;
    bool public paused;

    /// Referidor registrado de cada wallet (una sola vez).
    mapping(address => address) public referrerOf;
    /// v0.460 (run-7): pagos fallidos en escrow reclamable.
    mapping(address => uint256) public pendingEth;
    uint256 public totalPendingEth;

    struct DayState {
        uint64 day; // día UTC (block.timestamp / 1 days)
        uint16 gold; // oro comprado ese día
        uint8 mask; // paquetes ya comprados ese día (bit por paquete)
    }

    mapping(address => DayState) public dayState;

    uint256 private _guard;

    event GoldPurchased(
        address indexed buyer,
        uint8 indexed packageId,
        uint256 gold,
        uint256 paidWei,
        address indexed referrer,
        uint256 referralWei,
        uint256 treasuryWei
    );
    event ReferrerSet(address indexed user, address indexed referrer);
    event TreasuryUpdated(address indexed previous, address indexed current);
    event OwnershipTransferred(address indexed previous, address indexed current);
    event PausedChanged(bool paused);

    error NotOwner();
    error ShopPaused();
    error BadPackage(uint8 packageId);
    error WrongAmount(uint256 expectedWei, uint256 sentWei);
    error PackageAlreadyBoughtToday(uint8 packageId);
    error DailyCapExceeded(uint256 boughtToday, uint256 packageGold);
    error ReferrerAlreadySet();
    error BadReferrer();
    error TransferFailed(address to, uint256 amountWei);
    error Reentrant();
    error ZeroAddress();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier nonReentrant() {
        if (_guard != 0) revert Reentrant();
        _guard = 1;
        _;
        _guard = 0;
    }

    constructor(address treasury_) {
        if (treasury_ == address(0)) revert ZeroAddress();
        treasury = treasury_;
        owner = msg.sender;
    }

    /// Oro de cada paquete: 0 = 20, 1 = 110, 2 = 240.
    function packageGold(uint8 packageId) public pure returns (uint256) {
        if (packageId == 0) return 20;
        if (packageId == 1) return 110;
        if (packageId == 2) return 240;
        revert BadPackage(packageId);
    }

    /// Precio exacto en wei de cada paquete.
    function packagePrice(uint8 packageId) public pure returns (uint256) {
        return packageGold(packageId) * PRICE_PER_GOLD;
    }

    /// Día UTC actual según el bloque.
    function currentDay() public view returns (uint64) {
        return uint64(block.timestamp / 1 days);
    }

    /// Oro comprado hoy (UTC) por una wallet.
    function boughtToday(address buyer) public view returns (uint256) {
        DayState memory state = dayState[buyer];
        return state.day == currentDay() ? state.gold : 0;
    }

    /// true si la wallet puede comprar ese paquete ahora mismo
    /// (sin contar saldo ni pausa).
    function canBuy(address buyer, uint8 packageId) public view returns (bool) {
        uint256 gold = packageGold(packageId);
        DayState memory state = dayState[buyer];
        if (state.day != currentDay()) return gold <= DAILY_GOLD_CAP;
        if (state.mask & (uint8(1) << packageId) != 0) return false;
        return uint256(state.gold) + gold <= DAILY_GOLD_CAP;
    }

    /// Registra quién te refirió, una sola vez y nunca a ti
    /// mismo. También puede fijarse en la primera compra
    /// pasando el referidor a buyGold.
    /// v0.460 (run-7): solo el owner registra el par tras
    /// validar en servidor; un alt no se auto-refiere.
    function setReferrer(address user, address referrer) external onlyOwner {
        if (referrer == treasury || referrer == owner) revert BadReferrer();
        _setReferrer(user, referrer);
    }

    function claimPendingEth() external nonReentrant {
        uint256 amount = pendingEth[msg.sender];
        require(amount > 0, "nothing pending");
        pendingEth[msg.sender] = 0;
        totalPendingEth -= amount;
        (bool ok, ) = payable(msg.sender).call{value: amount}("");
        if (!ok) revert TransferFailed(msg.sender, amount);
    }

    function claimPendingEthTo(address to) external nonReentrant {
        require(to != address(0), "zero to");
        uint256 amount = pendingEth[msg.sender];
        require(amount > 0, "nothing pending");
        pendingEth[msg.sender] = 0;
        totalPendingEth -= amount;
        (bool ok, ) = payable(to).call{value: amount}("");
        if (!ok) revert TransferFailed(to, amount);
    }

    function _setReferrer(address user, address referrer) internal {
        if (referrer == address(0) || referrer == user) revert BadReferrer();
        if (referrerOf[user] != address(0)) revert ReferrerAlreadySet();
        referrerOf[user] = referrer;
        emit ReferrerSet(user, referrer);
    }

    /// Compra un paquete pagando su precio exacto en ETH.
    /// @param packageId 0 = 20 oro, 1 = 110, 2 = 240.
    /// @param referrer Quien te refirió (solo se registra si aún
    /// no tienes referidor; address(0) para no registrar ninguno).
    /// El 5% va a tu referidor registrado y el resto a la
    /// tesorería, en esta misma transacción.
    function buyGold(uint8 packageId, address referrer)
        external
        payable
        nonReentrant
    {
        if (paused) revert ShopPaused();
        uint256 gold = packageGold(packageId);
        uint256 price = gold * PRICE_PER_GOLD;
        if (msg.value != price) revert WrongAmount(price, msg.value);

        // El parametro no registra: cobra solo el registrado
        // por el owner; un alt pasado aqui se ignora.
        referrer;

        uint64 today = currentDay();
        DayState memory state = dayState[msg.sender];
        if (state.day != today) {
            state = DayState({day: today, gold: 0, mask: 0});
        }
        uint8 bit = uint8(1) << packageId;
        if (state.mask & bit != 0) revert PackageAlreadyBoughtToday(packageId);
        if (uint256(state.gold) + gold > DAILY_GOLD_CAP) {
            revert DailyCapExceeded(state.gold, gold);
        }
        state.mask |= bit;
        state.gold += uint16(gold);
        dayState[msg.sender] = state;

        address effectiveReferrer = referrerOf[msg.sender];
        uint256 referralWei = effectiveReferrer == address(0)
            ? 0
            : (msg.value * REFERRAL_BPS) / BPS_DENOMINATOR;
        uint256 treasuryWei = msg.value - referralWei;

        _send(treasury, treasuryWei);
        if (referralWei > 0) _send(effectiveReferrer, referralWei);

        emit GoldPurchased(
            msg.sender,
            packageId,
            gold,
            msg.value,
            effectiveReferrer,
            referralWei,
            treasuryWei
        );
    }

    function _send(address to, uint256 amountWei) internal {
        (bool ok, ) = payable(to).call{value: amountWei}("");
        if (!ok) {
            pendingEth[to] += amountWei;
            totalPendingEth += amountWei;
        }
    }

    // ------------------------------------------------------ dueño

    function setTreasury(address treasury_) external onlyOwner {
        if (treasury_ == address(0)) revert ZeroAddress();
        emit TreasuryUpdated(treasury, treasury_);
        treasury = treasury_;
    }

    function setPaused(bool paused_) external onlyOwner {
        paused = paused_;
        emit PausedChanged(paused_);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert ZeroAddress();
        pendingOwner = newOwner;
        pendingOwnerEta = block.timestamp + 7 days;
    }

    function acceptOwnership() external {
        require(msg.sender == pendingOwner, "not pending owner");
        require(block.timestamp <= pendingOwnerEta, "pending owner expired");
        emit OwnershipTransferred(owner, pendingOwner);
        owner = pendingOwner;
        pendingOwner = address(0);
        pendingOwnerEta = 0;
    }

    /// Sin compras por transferencia plana: el ETH solo entra
    /// por buyGold, con paquete y límites.
    receive() external payable {
        revert BadPackage(type(uint8).max);
    }
}
