// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title GhorzunGoldV5 — token de oro ERC-20 con cap (v0.183)
/// @notice Corrección de la auditoría 2026-12-21 (crítico C4):
/// el token V4 no tenía cap de supply y el dueño podía cambiar
/// el minter al instante (ventana de minter temporal = mint
/// ilimitado si la clave se compromete). Este token:
/// - MAX_SUPPLY duro de 10.000.000 GGOLD: ni el minter puede
///   pasarlo, ni quemando y re-minteando por encima del cap
///   (el cap es sobre el supply vivo, como un ERC-20 capped).
/// - El minter se fija UNA vez (el contrato de economía) y
///   después solo cambia con timelock de 7 días
///   (proposeMinter -> espera -> executeMinter, cancelable).
///   No hay ventana de minter temporal instantánea.
/// - Propiedad en dos pasos (transferOwnership + accept).
/// - Mint/burn solo desde el minter autorizado, con razones:
///   mint 0=paquete, 1=fundición, 2=migración 1:1 acotada,
///   3=ganado en juego validado; burn 0=ítem, 1=mejora,
///   2=upkeep, 3=robo, 4=venta/redención.
/// @dev DESPLEGADO y activo en la v0.184
/// (0x9E5174FDc5b06df3a0e0d3d451F5a643dBE1BC4D, bloque 74844514)
/// con confirmación expresa del dueño («Sí, despliega el
/// contrato V5»); el token V4 queda legacy sin doble derecho.
contract GhorzunGoldV5 {
    string public constant name = "Ghorzun Gold";
    string public constant symbol = "GGOLD";
    uint8 public constant decimals = 18;
    /// Cap duro de supply vivo: 10 millones de oro.
    uint256 public constant MAX_SUPPLY = 10_000_000 ether;
    /// Espera para cambiar el minter tras fijarlo la primera vez.
    uint256 public constant MINTER_TIMELOCK = 7 days;

    uint256 public totalSupply;
    uint256 public totalMinted;
    uint256 public totalBurned;

    address public owner;
    address public pendingOwner;
    address public minter;
    address public pendingMinter;
    uint256 public pendingMinterEta;
    /// v0.460 (run-7 #71/#72): propuestas con caducidad.
    uint256 public pendingOwnerEta;
    /// v0.460 (run-7 #17/#20): oro ganado/fundicion bloqueado
    /// para venta/transferencia hasta atestacion del owner
    /// (la economia lo fija via setLockedBalance, onlyMinter).
    mapping(address => uint256) public lockedBalance;

    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(
        address indexed owner_, address indexed spender, uint256 value
    );
    event GoldMinted(
        address indexed to, uint256 amount, uint8 reason, uint256 totalSupplyAfter
    );
    event GoldBurned(
        address indexed from, uint256 amount, uint8 reason, uint256 totalSupplyAfter
    );
    event MinterSet(address indexed minter);
    event MinterProposed(address indexed minter, uint256 eta);
    event MinterProposalCancelled(address indexed minter);
    event OwnershipTransferStarted(
        address indexed previous, address indexed pending
    );
    event OwnershipTransferred(address indexed previous, address indexed current);

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner");
        _;
    }

    modifier onlyMinter() {
        require(msg.sender == minter && minter != address(0), "not minter");
        _;
    }

    constructor() {
        owner = msg.sender;
        emit OwnershipTransferred(address(0), msg.sender);
    }

    /// Primera fijación del minter (el contrato de economía).
    /// Solo una vez: después manda el timelock.
    function setMinter(address minter_) external onlyOwner {
        require(minter == address(0), "minter already set");
        require(minter_ != address(0), "zero minter");
        require(minter_ != address(this), "minter is token");
        minter = minter_;
        emit MinterSet(minter_);
    }

    /// Propone cambiar el minter: ejecutable tras 7 días.
    function proposeMinter(address minter_) external onlyOwner {
        require(minter != address(0), "set minter first");
        require(minter_ != address(0), "zero minter");
        require(minter_ != address(this), "minter is token");
        pendingMinter = minter_;
        pendingMinterEta = block.timestamp + MINTER_TIMELOCK;
        emit MinterProposed(minter_, pendingMinterEta);
    }

    function executeMinter() external onlyOwner {
        require(pendingMinter != address(0), "no proposal");
        require(block.timestamp >= pendingMinterEta, "timelock");
        require(block.timestamp <= pendingMinterEta + 7 days, "proposal expired");
        minter = pendingMinter;
        pendingMinter = address(0);
        pendingMinterEta = 0;
        emit MinterSet(minter);
    }

    function cancelMinterProposal() external onlyOwner {
        require(pendingMinter != address(0), "no proposal");
        emit MinterProposalCancelled(pendingMinter);
        pendingMinter = address(0);
        pendingMinterEta = 0;
    }

    function transferOwnership(address newOwner) external onlyOwner {
        require(newOwner != address(0), "zero owner");
        require(newOwner != address(this), "owner is token");
        pendingOwner = newOwner;
        pendingOwnerEta = block.timestamp + 7 days;
        emit OwnershipTransferStarted(owner, newOwner);
    }

    function acceptOwnership() external {
        require(msg.sender == pendingOwner, "not pending owner");
        require(block.timestamp <= pendingOwnerEta, "pending owner expired");
        // La propuesta de minter del owner anterior no sobrevive.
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

    /// Solo la economia (minter) fija el bloqueo de ganado.
    function setLockedBalance(address player, uint256 amount)
        external onlyMinter
    {
        require(amount <= balanceOf[player], "lock over balance");
        lockedBalance[player] = amount;
    }

    function _transfer(address from, address to, uint256 value) internal {
        require(to != address(0), "zero to");
        require(balanceOf[from] >= value, "balance");
        require(balanceOf[from] - lockedBalance[from] >= value, "locked gold");
        balanceOf[from] -= value;
        balanceOf[to] += value;
        emit Transfer(from, to, value);
    }

    /// Mint solo desde la economía autorizada y nunca por encima
    /// del cap de supply.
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

    /// Burn solo desde la economía autorizada, con allowance del
    /// jugador (ítems, mejoras, upkeep, robo y venta queman).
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
        if (reason == 4) {
            require(balanceOf[from] - lockedBalance[from] >= amount, "locked gold");
        } else if (lockedBalance[from] > 0) {
            lockedBalance[from] = lockedBalance[from] > amount
                ? lockedBalance[from] - amount : 0;
        }
        balanceOf[from] -= amount;
        totalSupply -= amount;
        totalBurned += amount;
        emit Transfer(from, address(0), amount);
        emit GoldBurned(from, amount, reason, totalSupply);
    }
}
