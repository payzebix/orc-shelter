// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {GhorzunGold} from "../src/GhorzunGold.sol";
import {GhorzunGoldEconomyV4} from "../src/GhorzunGoldEconomyV4.sol";

/// Cheatcodes mínimos de Foundry (sin forge-std).
interface Vm {
    function prank(address sender) external;
    function deal(address account, uint256 amount) external;
    function warp(uint256 timestamp) external;
    function expectRevert(bytes calldata revertData) external;
}

/// Pruebas del prototipo de economía del oro (v0.172, diseño del
/// usuario 2026-12-21): token ERC-20 GhorzunGold con mint/burn
/// solo desde la economía autorizada; compra de paquete mintea y
/// reparte 60% liquidez oro/ETH / 30% tesorería / 10% fundador
/// exacto; el precio flotante del pool virtual (100 ETH /
/// 20.000 oro = 0,005 ETH/oro) se mueve con cada compra; ítems y
/// mejoras queman oro; la Fundición mintea con tope diario en
/// cadena; solo el dueño configura paquetes/reparto/wallets.
/// Ejecutar: forge test (en contracts/). SIN DESPLEGAR.
contract GhorzunGoldEconomyV4Test {
    Vm internal constant vm =
        Vm(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);

    address internal constant TREASURY =
        0x86b015FC8c706eb937Aa10Dc54ed2AcB79AfEE77;
    address internal constant FOUNDER =
        0xF7cEA54A46E59bDDBDEC4E915a0F2ED0082a2924;
    address internal constant BUYER = address(0xB0B);
    address internal constant BUYER2 = address(0xB0C);
    address internal constant STRANGER = address(0xBAD);
    address internal constant OPERATOR = address(0x09E7);

    GhorzunGold internal gold;
    GhorzunGoldEconomyV4 internal economy;

    function setUp() public {
        vm.warp(1_796_000_000);
        gold = new GhorzunGold();
        economy = new GhorzunGoldEconomyV4(address(gold), TREASURY, FOUNDER, OPERATOR);
        gold.setMinter(address(economy));
        economy.setPaused(false); // run-10: nace pausada
        vm.deal(BUYER, 100 ether);
        vm.deal(BUYER2, 100 ether);
        vm.deal(TREASURY, 0);
        vm.deal(FOUNDER, 0);
    }

    function _eq(uint256 a, uint256 b, string memory what) internal pure {
        require(a == b, what);
    }

    function _buy(address buyer, uint8 packageId) internal returns (uint256 cost) {
        (, cost,,,,) = economy.quotePackage(packageId);
        vm.prank(buyer);
        economy.buyPackage{value: cost}(packageId, cost, 0);
    }

    function testInitialPriceAndPackages() public view {
        _eq(economy.spotPriceWei(), 0.005 ether, "precio inicial 0,005 ETH/oro");
        _eq(economy.packageCount(), 3, "3 paquetes");
        (uint256 g0, uint256 c0,,,,) = economy.quotePackage(0);
        _eq(g0, 20 ether, "paquete 0 = 20 oro");
        // 100 * 20 / (20000 - 20) = 0,100100... ETH exact-out.
        uint256 reserveEth = economy.reserveEth();
        uint256 reserveGold = economy.reserveGold();
        uint256 expected = (reserveEth * g0 + (reserveGold - g0) - 1)
            / (reserveGold - g0);
        _eq(c0, expected, "cotizacion exacta paquete 20");
        require(c0 > 0.1 ether && c0 < 0.101 ether, "coste ~0,1001 ETH");
        _eq(economy.liquidityBps(), 6_000, "liquidez 60%");
        _eq(economy.treasuryBps(), 3_000, "tesoreria 30%");
        _eq(economy.founderBps(), 1_000, "fundador 10%");
        require(economy.founderWallet() == FOUNDER, "fundador por defecto");
        require(economy.treasuryWallet() == TREASURY, "tesoreria por defecto");
        require(economy.liquidityWallet() == address(economy), "liquidez en el pool");
    }

    function testBuyMintsAndSplitsExactly() public {
        (, uint256 cost, uint256 liq, uint256 tre, uint256 fou,) =
            economy.quotePackage(1); // 110 oro
        _eq(liq + tre + fou, cost, "reparto suma el coste");
        _eq(liq, (cost * 6_000) / 10_000, "60% liquidez exacto");
        _eq(fou, (cost * 1_000) / 10_000, "10% fundador exacto");
        _eq(tre, cost - liq - fou, "30% tesoreria (resto exacto)");

        uint256 paid = _buy(BUYER, 1);
        _eq(paid, cost, "paga la cotizacion");
        _eq(gold.balanceOf(BUYER), 110 ether, "mint de 110 oro al comprador");
        _eq(gold.totalSupply(), 110 ether, "supply = minteado");
        _eq(gold.totalMinted(), 110 ether, "totalMinted visible");
        _eq(TREASURY.balance, tre, "tesoreria recibe su 30%");
        _eq(FOUNDER.balance, fou, "fundador recibe su 10%");
        _eq(address(economy).balance, liq, "liquidez queda en el pool");
        _eq(economy.liquidityAccumulatedEth(), liq, "liquidez acumulada");
        _eq(economy.reserveEth(), 100 ether + liq, "reserva ETH sube con la liquidez");
        _eq(economy.reserveGold(), 20_000 ether - 110 ether, "reserva oro baja");
    }

    function testPriceMovesWithPurchases() public {
        uint256 spot0 = economy.spotPriceWei();
        (, uint256 cost0,,,,) = economy.quotePackage(2);
        _buy(BUYER, 2); // 240 oro
        uint256 spot1 = economy.spotPriceWei();
        require(spot1 > spot0, "comprar sube el precio");
        (, uint256 cost1,,,,) = economy.quotePackage(2);
        require(cost1 > cost0, "el siguiente paquete cuesta mas");
        _buy(BUYER2, 2);
        require(economy.spotPriceWei() > spot1, "cada compra mueve el precio");
    }

    function testBuyRefundsExcessAndRejectsMovedPrice() public {
        (, uint256 cost,,,,) = economy.quotePackage(0);
        uint256 before = BUYER.balance;
        vm.prank(BUYER);
        economy.buyPackage{value: cost + 1 ether}(0, cost + 1 ether, 0);
        _eq(before - BUYER.balance, cost, "exceso devuelto, solo paga el coste");

        (, uint256 costNow,,,,) = economy.quotePackage(0);
        vm.prank(BUYER);
        vm.expectRevert(bytes("price moved"));
        economy.buyPackage{value: costNow}(0, costNow - 1, 0);
    }

    function testBurnForItemAndUpgrade() public {
        _buy(BUYER, 2); // 240 oro
        uint256 spotBefore = economy.spotPriceWei();
        vm.prank(BUYER);
        gold.approve(address(economy), 100 ether);
        vm.prank(BUYER);
        economy.burnForItem(18 ether); // p. ej. caja sorpresa
        _eq(gold.balanceOf(BUYER), 222 ether, "item quema oro del saldo");
        _eq(gold.totalSupply(), 222 ether, "supply baja al quemar");
        _eq(gold.totalBurned(), 18 ether, "quemado total visible");
        require(economy.spotPriceWei() > spotBefore, "quemar encarece (escasez)");

        vm.prank(BUYER);
        economy.burnForUpgrade(30 ether); // construir la Fundicion
        _eq(gold.balanceOf(BUYER), 192 ether, "mejora quema oro");
        _eq(economy.totalGoldBurned(), 48 ether, "quemado acumulado economia");
    }

    function testBurnNeedsAllowance() public {
        _buy(BUYER, 0);
        vm.prank(BUYER);
        vm.expectRevert(bytes("allowance"));
        economy.burnForItem(1 ether);
    }

    function testSmelteryMintWithDailyCap() public {
        uint256 spotBefore = economy.spotPriceWei();
        vm.prank(OPERATOR);
        economy.mintSmeltery(BUYER, 3 ether, 3 ether, bytes32(uint256(1001))); // nivel 1: tope 3/dia
        _eq(gold.balanceOf(BUYER), 3 ether, "fundicion mintea al jugador");
        require(economy.spotPriceWei() < spotBefore, "mintear fundicion abarata un poco");
        vm.expectRevert(bytes("daily cap"));
        vm.prank(OPERATOR);
        economy.mintSmeltery(BUYER, 1 ether, 3 ether, bytes32(uint256(1002)));
        // Al dia siguiente el tope se reinicia.
        vm.warp(block.timestamp + 1 days);
        vm.prank(OPERATOR);
        economy.mintSmeltery(BUYER, 12 ether, 12 ether, bytes32(uint256(1003))); // nivel 5
        _eq(gold.balanceOf(BUYER), 15 ether, "nuevo dia, nuevo tope");
        vm.expectRevert(bytes("bad cap"));
        vm.prank(OPERATOR);
        economy.mintSmeltery(BUYER, 1 ether, 13 ether, bytes32(uint256(1004))); // sobre el maximo duro
        vm.prank(STRANGER);
        vm.expectRevert(bytes("not operator"));
        economy.mintSmeltery(BUYER, 1 ether, 12 ether, bytes32(uint256(1005)));
    }

    function testOnlyMinterMintsAndBurns() public {
        vm.prank(STRANGER);
        vm.expectRevert(bytes("not minter"));
        gold.mint(STRANGER, 1 ether, 0);
        vm.prank(STRANGER);
        vm.expectRevert(bytes("not minter"));
        gold.burnFrom(BUYER, 1 ether, 0);
        vm.prank(STRANGER);
        vm.expectRevert(bytes("not owner"));
        gold.setMinter(STRANGER);
    }

    function testOnlyOwnerConfigures() public {
        vm.prank(STRANGER);
        vm.expectRevert(bytes("not owner"));
        economy.proposeSplit(5_000, 3_000, 2_000);
        vm.prank(STRANGER);
        vm.expectRevert(bytes("not owner"));
        economy.proposeWallets(STRANGER, STRANGER, STRANGER);
        vm.prank(STRANGER);
        vm.expectRevert(bytes("not owner"));
        economy.proposeAddPackage(500 ether);
        vm.prank(STRANGER);
        vm.expectRevert(bytes("not owner"));
        economy.proposeSetPackage(0, 25 ether, true);
        vm.prank(STRANGER);
        vm.expectRevert(bytes("not owner"));
        economy.setPaused(true);

        economy.proposeSplit(6_000, 3_000, 1_000);
        vm.warp(block.timestamp + 2 days);
        economy.executeSplit(6_000, 3_000, 1_000);
        vm.expectRevert(bytes("split must sum 100%"));
        economy.proposeSplit(6_000, 3_000, 500);
        economy.proposeAddPackage(500 ether);
        vm.warp(block.timestamp + 2 days);
        economy.executeAddPackage(500 ether);
        _eq(economy.packageCount(), 4, "paquete anadido");
        economy.proposeSetPackage(3, 500 ether, false);
        vm.warp(block.timestamp + 2 days);
        economy.executeSetPackage(3, 500 ether, false);
        vm.expectRevert(bytes("package inactive"));
        economy.quotePackage(3);
        economy.proposeWallets(address(economy), TREASURY, FOUNDER);
        vm.warp(block.timestamp + 2 days);
        economy.executeWallets(address(economy), TREASURY, FOUNDER);
    }

    function testAnchorFixedNoSeedReserves() public {
        // run-14: seedReserves eliminada; el ancla del
        // constructor (100/20.000) no se puede re-sembrar
        // ni antes de la primera compra. La llamada por
        // selector ya no existe (sin fallback: revierte).
        _eq(economy.reserveEth(), 100 ether, "ancla eth fija");
        _eq(economy.reserveGold(), 20_000 ether, "ancla oro fija");
        _eq(economy.spotPriceWei(), 0.005 ether, "spot 0,005");
        (bool ok,) = address(economy).call(
            abi.encodeWithSignature(
                "seedReserves(uint256,uint256)", 1, 100_000 ether));
        require(!ok, "seedReserves ya no existe");
        _eq(economy.spotPriceWei(), 0.005 ether, "spot intacto");
    }

    function testErc20TransferAndAllowance() public {
        _buy(BUYER, 0); // 20 oro
        vm.prank(BUYER);
        gold.transfer(BUYER2, 5 ether);
        _eq(gold.balanceOf(BUYER2), 5 ether, "transfer ERC-20");
        vm.prank(BUYER);
        gold.approve(BUYER2, 3 ether);
        vm.prank(BUYER2);
        gold.transferFrom(BUYER, BUYER2, 3 ether);
        _eq(gold.balanceOf(BUYER), 12 ether, "transferFrom descuenta");
        _eq(gold.allowance(BUYER, BUYER2), 0, "allowance consumido");
    }

    function testPausedBlocksBuyBurnMint() public {
        economy.setPaused(true);
        (, uint256 cost,,,,) = economy.quotePackage(0);
        vm.prank(BUYER);
        vm.expectRevert(bytes("paused"));
        economy.buyPackage{value: cost}(0, cost, 0);
        vm.expectRevert(bytes("paused"));
        vm.prank(OPERATOR);
        economy.mintSmeltery(BUYER, 1 ether, 3 ether, bytes32(uint256(1006)));
    }
}
