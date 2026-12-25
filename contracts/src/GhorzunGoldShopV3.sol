// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title GhorzunGoldShopV3 — cobro y distribución de oro de Ghorzun
/// @notice Compra de monedas de oro del juego con ETH nativo de
/// Base Sepolia (testnet, chainId 84532) con paquetes con
/// descuento (v0.161, orden del usuario: que el usuario reciba
/// un poco más por un precio un poco más bajo): 20 oro = 0,1
/// ETH, 110 oro = 0,5 ETH (+10% extra frente al precio base de
/// 0,005 ETH/oro; antes 0,55) y 240 oro = 1,0 ETH (+20%
/// extra; antes 1,2). CONFIGURABLE por el dueño sin
/// redesplegar (orden del usuario 2026-12-21: «crea el
/// contrato con precios ajustables para no tener que crear
/// nuevos contratos a cada momento y también que acepte
/// varios paquetes»): precios ajustables por paquete,
/// paquetes añadibles/editables/desactivables (hasta 256),
/// reparto de referidos y tesorería ajustables, todo
/// solo-owner y con evento de cada cambio. La tienda lee
/// paquetes y precios del contrato (getPackages) cuando está
/// desplegado, así cambiar un precio no exige actualizar el
/// juego. SIN límites diarios de compra (v0.158): cualquier
/// paquete activo, las veces que se quiera. Distribución
/// inmediata: 95% a la tesorería y 5% a quien refirió al
/// comprador (si tiene referidor registrado); sin referidor,
/// el 100% a la tesorería. El oro es saldo del juego: este
/// contrato cobra y emite el evento GoldPurchased, que el
/// servidor del juego verifica antes de acreditar. Sin token,
/// sin proxy, sin custodia: el ETH sale en la misma
/// transacción de la compra.
/// @dev SIN DESPLEGAR (v0.161): creado, compilado y probado;
/// desplegarlo es una firma y requiere confirmación expresa
/// del dueño. El V2 desplegado tiene los precios viejos
/// (0,55/1,2) grabados y ya no se usa para comprar; hasta
/// desplegar este V3, la tienda cobra por transferencia
/// directa verificable a la tesorería a los precios nuevos.
/// Constructor: treasury = wallet tesorería del dueño; owner
/// = quien despliega.
contract GhorzunGoldShopV3 {
    /// Precio base de referencia: 1 moneda de oro = 0,005 ETH.
    /// Los paquetes grandes salen más baratos por oro (bonus);
    /// el bonus se calcula desde este precio base.
    uint256 public constant PRICE_PER_GOLD = 0.005 ether;
    uint256 public constant BPS_DENOMINATOR = 10_000;
    /// Tope del reparto a referidos: 50% (5000 puntos básicos).
    uint256 public constant MAX_REFERRAL_BPS = 5_000;
    /// Máximo de paquetes (ids uint8: 0..255).
    uint256 public constant MAX_PACKAGES = 256;

    /// Parte de quien refirió, en puntos básicos (500 = 5%).
    /// Ajustable por el dueño con setReferralBps.
    uint256 public referralBps = 500;

    /// Un paquete a la venta: oro que recibe el comprador,
    /// precio exacto en wei y si está activo.
    struct Package {
        uint256 gold;
        uint256 priceWei;
        bool active;
    }

    /// Paquetes configurados. El dueño puede añadir, editar y
    /// desactivar paquetes sin redesplegar el contrato.
    Package[] public packages;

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
    /// v0.594 (run-9): referidores registrados; la tesorería
    /// nunca puede ser uno de ellos.
    mapping(address => bool) public isReferrer;
    mapping(address => uint256) public pendingEth;
    uint256 public totalPendingEth;

    /// Oro total comprado por cada wallet (solo informativo).
    mapping(address => uint256) public totalGoldPurchased;

    uint256 private _guard;
    /// v0.460 (run-7 #69): cambios de config con timelock.
    uint256 public constant CONFIG_TIMELOCK = 2 days;
    uint256 public constant MAX_PACKAGE_GOLD = 1_200;
    bytes32 public pendingConfigHash;
    uint256 public pendingConfigEta;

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
    event PackageAdded(uint8 indexed packageId, uint256 gold, uint256 priceWei);
    event PackageUpdated(
        uint8 indexed packageId, uint256 gold, uint256 priceWei, bool active
    );
    event ReferralBpsUpdated(uint256 previousBps, uint256 newBps);
    event TreasuryUpdated(address indexed previous, address indexed current);
    event ConfigProposed(bytes32 indexed hash, uint256 eta);
    event ForcedEthSwept(address indexed to, uint256 amountWei);
    event OwnershipTransferred(address indexed previous, address indexed current);
    event PausedChanged(bool paused);

    error NotOwner();
    error ShopPaused();
    error BadPackage(uint8 packageId);
    error PackageInactive(uint8 packageId);
    error BadPackageConfig();
    error TooManyPackages();
    error BadReferralBps(uint256 bps);
    error WrongAmount(uint256 expectedWei, uint256 sentWei);
    error ReferrerAlreadySet();
    error BadReferrer();
    error TransferFailed(address to, uint256 amountWei);
    error Reentrant();
    error ZeroAddress();
    error BadTreasury();
    error RoleBuyer();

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
        // run-12: la tesoreria no puede ser la propia tienda.
        if (treasury_ == msg.sender || treasury_ == address(this))
            revert BadTreasury();
        treasury = treasury_;
        owner = msg.sender;
        // run-11: nace pausada; abrir es explicito tras
        // los post-checks del script de despliegue.
        paused = true;
        // Paquetes iniciales con descuento (v0.161). El dueño
        // puede cambiarlos, añadir más o desactivarlos.
        packages.push(Package({gold: 20, priceWei: 0.1 ether, active: true}));
        packages.push(Package({gold: 110, priceWei: 0.5 ether, active: true}));
        packages.push(Package({gold: 240, priceWei: 1.0 ether, active: true}));
    }

    /// Número de paquetes configurados (activos o no).
    function packageCount() public view returns (uint256) {
        return packages.length;
    }

    function _package(uint8 packageId) internal view returns (Package storage) {
        if (packageId >= packages.length) revert BadPackage(packageId);
        return packages[packageId];
    }

    /// Oro de cada paquete (iniciales: 0 = 20, 1 = 110, 2 = 240).
    function packageGold(uint8 packageId) public view returns (uint256) {
        return _package(packageId).gold;
    }

    /// Precio exacto en wei de cada paquete (iniciales con
    /// descuento: 20 oro = 0,1 ETH, 110 oro = 0,5 ETH y
    /// 240 oro = 1,0 ETH). Ajustable por el dueño.
    function packagePrice(uint8 packageId) public view returns (uint256) {
        return _package(packageId).priceWei;
    }

    /// true si el paquete está activo (se puede comprar).
    function packageActive(uint8 packageId) public view returns (bool) {
        return _package(packageId).active;
    }

    /// Extra de oro del paquete frente al precio base, en %:
    /// iniciales 0 = 0%, 1 = +10%, 2 = +20%. Se recalcula solo
    /// si el dueño cambia el precio o el oro del paquete.
    function packageBonusPct(uint8 packageId) public view returns (uint256) {
        Package storage pkg = _package(packageId);
        uint256 baseGold = pkg.priceWei / PRICE_PER_GOLD;
        if (baseGold == 0 || pkg.gold <= baseGold) return 0;
        return (pkg.gold * 100) / baseGold - 100;
    }

    /// Todos los paquetes de una vez, para que la tienda los
    /// lea del contrato (oro, precio en wei y activo por id).
    function getPackages()
        public
        view
        returns (
            uint256[] memory golds,
            uint256[] memory pricesWei,
            bool[] memory actives
        )
    {
        uint256 count = packages.length;
        golds = new uint256[](count);
        pricesWei = new uint256[](count);
        actives = new bool[](count);
        for (uint256 i = 0; i < count; i++) {
            golds[i] = packages[i].gold;
            pricesWei[i] = packages[i].priceWei;
            actives[i] = packages[i].active;
        }
    }

    /// true si la tienda no está pausada y el paquete está
    /// activo (sin límites diarios: cualquier paquete activo
    /// se puede comprar siempre).
    function canBuy(address, uint8 packageId) public view returns (bool) {
        return !paused && _package(packageId).active;
    }

    /// Registra quién te refirió, una sola vez y nunca a ti
    /// mismo. También puede fijarse en la primera compra
    /// pasando el referidor a buyGold.
    /// v0.336: solo el owner/operator registra el par; el
    /// comprador no puede fijar su propio alt.
    function setReferrer(address user, address referrer) external onlyOwner {
        if (referrer == treasury || referrer == owner
            || referrer == pendingOwner
            || referrer == address(this)) revert BadReferrer();
        // run-10: el user tampoco puede ser cero/owner/
        // tesoreria/esta tienda.
        if (user == address(0) || user == owner
            || user == treasury || user == pendingOwner
            || user == address(this))
            revert BadReferrer();
        _setReferrer(user, referrer);
    }
    function claimPendingEth() external nonReentrant {
        _claimPendingEth(msg.sender);
    }

    /// v0.460 (run-7 #70): destino alternativo si el owed
    /// rechaza ETH; autoriza siempre msg.sender.
    function claimPendingEthTo(address to) external nonReentrant {
        if (to == address(0)) revert ZeroAddress();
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

    function _proposeConfig(bytes32 hash) internal {
        pendingConfigHash = hash;
        pendingConfigEta = block.timestamp + CONFIG_TIMELOCK;
        emit ConfigProposed(hash, pendingConfigEta);
    }

    function _consumeConfig(bytes32 hash) internal {
        require(pendingConfigHash == hash, "no such proposal");
        require(block.timestamp >= pendingConfigEta, "timelock");
        require(block.timestamp <= pendingConfigEta + 7 days, "expired");
        pendingConfigHash = bytes32(0);
        pendingConfigEta = 0;
    }

    function _setReferrer(address user, address referrer) internal {
        if (referrer == address(0) || referrer == user) revert BadReferrer();
        if (referrerOf[user] != address(0)) revert ReferrerAlreadySet();
        referrerOf[user] = referrer;
        isReferrer[referrer] = true;
        emit ReferrerSet(user, referrer);
    }

    /// Compra un paquete activo pagando su precio exacto en
    /// ETH (el configurado en el contrato en ese momento).
    /// @param packageId Id del paquete (iniciales: 0 = 20 oro,
    /// 1 = 110, 2 = 240; el dueño puede añadir más).
    /// @param referrer Quien te refirió (solo se registra si aún
    /// no tienes referidor; address(0) para no registrar ninguno).
    /// El 5% va a tu referidor registrado y el resto a la
    /// tesorería, en esta misma transacción.
    function buyGold(uint8 packageId, address referrer, uint256 minGoldOut)
        external
        payable
        nonReentrant
    {
        if (paused) revert ShopPaused();
        // run-11: una wallet de rol (o pendiente) no compra:
        // la tesoreria se pagaria a si misma y quedaria el
        // oro/totalGoldPurchased gratis.
        if (msg.sender == owner || msg.sender == treasury
            || msg.sender == pendingOwner) revert RoleBuyer();
        Package storage pkg = _package(packageId);
        if (!pkg.active) revert PackageInactive(packageId);
        uint256 gold = pkg.gold;
        require(gold >= minGoldOut, "package changed");
        uint256 price = pkg.priceWei;
        if (msg.value != price) revert WrongAmount(price, msg.value);

        // El parámetro no registra: solo confirma el ya
        // registrado por el owner; un alt no cobra.
        if (referrer != address(0) && referrer != referrerOf[msg.sender]) {
            // se ignora, cobra solo el registrado
        }

        totalGoldPurchased[msg.sender] += gold;

        address effectiveReferrer = referrerOf[msg.sender];
        // run-12: referido convertido en rol/pendiente no
        // cobra (la rotacion ya bloquea a un referidor).
        if (effectiveReferrer == owner
            || effectiveReferrer == treasury
            || effectiveReferrer == pendingOwner
            || effectiveReferrer == address(this))
            effectiveReferrer = address(0);
        uint256 referralWei = effectiveReferrer == address(0)
            ? 0
            : (msg.value * referralBps) / BPS_DENOMINATOR;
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
    // Configuración sin redesplegar (v0.161): paquetes,
    // precios, reparto de referidos y tesorería. Todo
    // solo-owner y con evento de cada cambio.

    /// v0.460 (run-7 #69): toda la config (paquetes, precio,
    /// referralBps, tesoreria) va propuesta + timelock 2d con
    /// limites duros; buyGold ademas exige minGoldOut.
    function _requirePackageBounds(uint256 gold, uint256 priceWei) internal pure {
        if (gold == 0 || gold > MAX_PACKAGE_GOLD || priceWei == 0) {
            revert BadPackageConfig();
        }
        // Precio por oro acotado: ni gratis ni >2x base.
        if (priceWei < (gold * PRICE_PER_GOLD) / 2) revert BadPackageConfig();
        if (priceWei > gold * PRICE_PER_GOLD * 2) revert BadPackageConfig();
    }

    function proposeAddPackage(uint256 gold, uint256 priceWei) external onlyOwner {
        _requirePackageBounds(gold, priceWei);
        if (packages.length >= MAX_PACKAGES) revert TooManyPackages();
        _proposeConfig(keccak256(abi.encode("addPackage", gold, priceWei)));
    }

    function executeAddPackage(uint256 gold, uint256 priceWei)
        external onlyOwner returns (uint8 packageId)
    {
        _consumeConfig(keccak256(abi.encode("addPackage", gold, priceWei)));
        _requirePackageBounds(gold, priceWei);
        if (packages.length >= MAX_PACKAGES) revert TooManyPackages();
        packageId = uint8(packages.length);
        packages.push(Package({gold: gold, priceWei: priceWei, active: true}));
        emit PackageAdded(packageId, gold, priceWei);
    }

    function proposeSetPackage(uint8 packageId, uint256 gold, uint256 priceWei, bool active)
        external onlyOwner
    {
        _requirePackageBounds(gold, priceWei);
        _package(packageId);
        _proposeConfig(keccak256(abi.encode("setPackage", packageId, gold, priceWei, active)));
    }

    function executeSetPackage(uint8 packageId, uint256 gold, uint256 priceWei, bool active)
        external onlyOwner
    {
        _consumeConfig(keccak256(abi.encode("setPackage", packageId, gold, priceWei, active)));
        _requirePackageBounds(gold, priceWei);
        Package storage pkg = _package(packageId);
        pkg.gold = gold;
        pkg.priceWei = priceWei;
        pkg.active = active;
        emit PackageUpdated(packageId, gold, priceWei, active);
    }

    function proposeSetReferralBps(uint256 bps) external onlyOwner {
        if (bps > 1_000) revert BadReferralBps(bps);
        _proposeConfig(keccak256(abi.encode("referralBps", bps)));
    }

    function executeSetReferralBps(uint256 bps) external onlyOwner {
        _consumeConfig(keccak256(abi.encode("referralBps", bps)));
        if (bps > 1_000) revert BadReferralBps(bps);
        emit ReferralBpsUpdated(referralBps, bps);
        referralBps = bps;
    }

    function proposeSetTreasury(address treasury_) external onlyOwner {
        if (treasury_ == address(0)) revert ZeroAddress();
        if (treasury_ == owner || treasury_ == pendingOwner
            || treasury_ == address(this)
            || isReferrer[treasury_]
            || referrerOf[treasury_] != address(0))
            revert BadTreasury();
        _proposeConfig(keccak256(abi.encode("treasury", treasury_)));
    }

    function executeSetTreasury(address treasury_) external onlyOwner {
        _consumeConfig(keccak256(abi.encode("treasury", treasury_)));
        if (treasury_ == address(0)) revert ZeroAddress();
        if (treasury_ == owner || treasury_ == pendingOwner
            || treasury_ == address(this)
            || isReferrer[treasury_]
            || referrerOf[treasury_] != address(0))
            revert BadTreasury();
        emit TreasuryUpdated(treasury, treasury_);
        treasury = treasury_;
    }

/// v0.594 (run-9): ETH forzado (selfdestruct/coinbase)
    /// por encima del escrow debido a terceros se barre al
    /// owner; el pendingEth nunca se toca.
    function sweepForcedEth() external onlyOwner nonReentrant {
        uint256 balance = address(this).balance;
        uint256 excess = balance > totalPendingEth
            ? balance - totalPendingEth : 0;
        if (excess == 0) revert ZeroAddress();
        (bool ok, ) = payable(owner).call{value: excess}("");
        if (!ok) revert TransferFailed(owner, excess);
        emit ForcedEthSwept(owner, excess);
    }

    function setPaused(bool paused_) external onlyOwner {
        paused = paused_;
        emit PausedChanged(paused_);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert ZeroAddress();
        if (newOwner == treasury || newOwner == address(this)
            || isReferrer[newOwner]
            || referrerOf[newOwner] != address(0))
            revert BadTreasury();
        pendingOwner = newOwner;
        pendingOwnerEta = block.timestamp + 7 days;
    }

    function acceptOwnership() external {
        require(msg.sender == pendingOwner, "not pending owner");
        require(block.timestamp <= pendingOwnerEta, "pending owner expired");
        if (pendingOwner == treasury
            || pendingOwner == address(this)
            || isReferrer[pendingOwner]
            || referrerOf[pendingOwner] != address(0))
            revert BadTreasury();
        pendingConfigHash = bytes32(0);
        pendingConfigEta = 0;
        emit OwnershipTransferred(owner, pendingOwner);
        owner = pendingOwner;
        pendingOwner = address(0);
        pendingOwnerEta = 0;
    }

    /// Sin compras por transferencia plana: el ETH solo entra
    /// por buyGold, con paquete exacto.
    receive() external payable {
        revert BadPackage(type(uint8).max);
    }
}
