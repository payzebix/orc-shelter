// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title GhorzunGold — token de oro ERC-20 de Ghorzun (prototipo testnet)
/// @notice Prototipo en Base Sepolia (chainId 84532), SIN dinero real.
/// Diseño del usuario 2026-12-21: el oro es un token con pool de
/// liquidez oro/ETH y precio flotante. Cada compra de paquete hace
/// MINT del oro al comprador, comprar ítems y mejorar salas QUEMA
/// oro, y la Fundición hace MINT del oro que produce (con su tope
/// diario). Este contrato es solo el token: mint y burn solo los
/// puede llamar el contrato de economía autorizado (minter =
/// GhorzunGoldEconomyV4, tienda + fundición), nunca una wallet
/// suelta. Supply, mint y burn quedan visibles en eventos
/// (Transfer desde/hacia la dirección cero, GoldMinted, GoldBurned)
/// y en totalSupply / totalMinted / totalBurned.
/// 1 token = 1 moneda de oro del juego (18 decimales estándar).
/// @dev DESPLEGADO en Base Sepolia (v0.173, confirmación
/// expresa del dueño): 0x381B1f12566ce3C429Ca3369f16991A0b0a9EA7E
/// (bloque 74836185), minter = GhorzunGoldEconomyV4
/// 0xae37105d3462C615C2139A35638f0A3593357568 (setMinter bloque
/// 74836217). La compra del juego va por el V4.
/// Sin proxy, sin pausas ocultas, sin impuestos de transferencia.
contract GhorzunGold {
    string public constant name = "Ghorzun Gold";
    string public constant symbol = "GGOLD";
    uint8 public constant decimals = 18;

    uint256 public totalSupply;
    /// Oro creado en total (paquetes + Fundición), histórico.
    uint256 public totalMinted;
    /// Oro quemado en total (ítems + mejoras), histórico.
    uint256 public totalBurned;

    address public owner;
    address public pendingOwner;
    uint256 public pendingOwnerEta;
    /// Único autorizado a mintear/quemar: el contrato de economía.
    address public minter;
    address public pendingMinter;
    uint256 public pendingMinterEta;
    /// v0.460 (run-7 #58): cap duro y minter con timelock,
    /// como el token sucesor; nada instantaneo sin limite.
    uint256 public constant MAX_SUPPLY = 10_000_000 ether;
    uint256 public constant MINTER_TIMELOCK = 7 days;

    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(
        address indexed owner_, address indexed spender, uint256 value
    );
    /// reason: 0 = paquete, 1 = fundición (ver GhorzunGoldEconomyV4).
    event GoldMinted(
        address indexed to, uint256 amount, uint8 reason, uint256 totalSupplyAfter
    );
    /// reason: 0 = ítem de tienda, 1 = mejora/construcción de sala.
    event GoldBurned(
        address indexed from, uint256 amount, uint8 reason, uint256 totalSupplyAfter
    );
    event MinterUpdated(address indexed previous, address indexed current);
    event OwnershipTransferred(address indexed previous, address indexed current);

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner");
        _;
    }

    modifier onlyMinter() {
        require(msg.sender == minter, "not minter");
        _;
    }

    constructor() {
        owner = msg.sender;
        emit OwnershipTransferred(address(0), msg.sender);
    }

    /// Primera fijacion del minter, una sola vez; despues
    /// solo con timelock de 7 dias y caducidad de propuesta.
    function setMinter(address minter_) external onlyOwner {
        require(minter == address(0), "minter already set");
        require(minter_ != address(0), "zero minter");
        require(minter_ != address(this), "minter is token");
        emit MinterUpdated(minter, minter_);
        minter = minter_;
    }

    function proposeMinter(address minter_) external onlyOwner {
        require(minter != address(0), "set minter first");
        require(minter_ != address(0), "zero minter");
        require(minter_ != address(this), "minter is token");
        pendingMinter = minter_;
        pendingMinterEta = block.timestamp + MINTER_TIMELOCK;
    }

    function executeMinter() external onlyOwner {
        require(pendingMinter != address(0), "no proposal");
        require(block.timestamp >= pendingMinterEta, "timelock");
        require(block.timestamp <= pendingMinterEta + 7 days, "proposal expired");
        emit MinterUpdated(minter, pendingMinter);
        minter = pendingMinter;
        pendingMinter = address(0);
        pendingMinterEta = 0;
    }

    function cancelMinterProposal() external onlyOwner {
        pendingMinter = address(0);
        pendingMinterEta = 0;
    }

    function transferOwnership(address newOwner) external onlyOwner {
        require(newOwner != address(0), "zero owner");
        require(newOwner != address(this), "owner is token");
        pendingOwner = newOwner;
        pendingOwnerEta = block.timestamp + 7 days;
    }

    function acceptOwnership() external {
        require(msg.sender == pendingOwner, "not pending owner");
        require(block.timestamp <= pendingOwnerEta, "pending owner expired");
        pendingMinter = address(0);
        pendingMinterEta = 0;
        pendingOwnerEta = 0;
        emit OwnershipTransferred(owner, pendingOwner);
        owner = pendingOwner;
        pendingOwner = address(0);
    }

    function transfer(address to, uint256 value) external returns (bool) {
        _transfer(msg.sender, to, value);
        return true;
    }

    function approve(address spender, uint256 value) external returns (bool) {
        allowance[msg.sender][spender] = value;
        emit Approval(msg.sender, spender, value);
        return true;
    }

    /// v0.593 (run-8): ajuste atómico de allowance (sin la
    /// carrera clásica de approve).
    function increaseAllowance(address spender, uint256 added)
        external returns (bool)
    {
        uint256 value = allowance[msg.sender][spender] + added;
        allowance[msg.sender][spender] = value;
        emit Approval(msg.sender, spender, value);
        return true;
    }

    function decreaseAllowance(address spender, uint256 subtracted)
        external returns (bool)
    {
        uint256 current = allowance[msg.sender][spender];
        require(current >= subtracted, "allowance below zero");
        uint256 value = current - subtracted;
        allowance[msg.sender][spender] = value;
        emit Approval(msg.sender, spender, value);
        return true;
    }

    function transferFrom(address from, address to, uint256 value)
        external
        returns (bool)
    {
        uint256 allowed = allowance[from][msg.sender];
        require(allowed >= value, "allowance");
        if (allowed != type(uint256).max) {
            allowance[from][msg.sender] = allowed - value;
        }
        _transfer(from, to, value);
        return true;
    }

    function _transfer(address from, address to, uint256 value) internal {
        require(to != address(0), "zero to");
        require(balanceOf[from] >= value, "balance");
        balanceOf[from] -= value;
        balanceOf[to] += value;
        emit Transfer(from, to, value);
    }

    /// Mint solo desde el contrato de economía autorizado
    /// (compra de paquete o producción de la Fundición).
    function mint(address to, uint256 amount, uint8 reason) external onlyMinter {
        require(to != address(0), "zero to");
        require(amount > 0, "zero amount");
        require(totalSupply + amount <= MAX_SUPPLY, "supply cap");
        totalSupply += amount;
        totalMinted += amount;
        balanceOf[to] += amount;
        emit Transfer(address(0), to, amount);
        emit GoldMinted(to, amount, reason, totalSupply);
    }

    /// Burn solo desde el contrato de economía autorizado, con el
    /// allowance del jugador (comprar ítems / mejorar salas quema
    /// el oro gastado: sale de circulación para siempre).
    function burnFrom(address from, uint256 amount, uint8 reason)
        external
        onlyMinter
    {
        require(amount > 0, "zero amount");
        uint256 allowed = allowance[from][msg.sender];
        require(allowed >= amount, "allowance");
        if (allowed != type(uint256).max) {
            allowance[from][msg.sender] = allowed - amount;
        }
        require(balanceOf[from] >= amount, "balance");
        balanceOf[from] -= amount;
        totalSupply -= amount;
        totalBurned += amount;
        emit Transfer(from, address(0), amount);
        emit GoldBurned(from, amount, reason, totalSupply);
    }
}
