// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {GhorzunGoldV5} from "../src/GhorzunGoldV5.sol";
import {GhorzunGoldEconomyV5} from "../src/GhorzunGoldEconomyV5.sol";

/// Cheatcodes mínimos de Foundry (sin forge-std).
interface Vm {
    function prank(address sender) external;
    function deal(address account, uint256 amount) external;
    function warp(uint256 timestamp) external;
    function getBlockTimestamp() external view returns (uint256);
    function expectRevert(bytes calldata revertData) external;
}

/// Pruebas de la economía corregida V5 (v0.183, auditoría
/// 2026-12-21): cap de supply y minter con timelock (C4),
/// descuento de paquete grande y venta/redención sin doble
/// reducción de reserva (A2), retirada de liquidez y config con
/// timelock y cobertura real (A1), migración 1:1 acotada al
/// derecho registrado (C4), mint de fundición/ganado con topes
/// (C3/A4) y referido 5% desde tesorería (A4).
/// Ejecutar: forge test (en contracts/). SIN DESPLEGAR.
contract GhorzunGoldEconomyV5Test {
    Vm internal constant vm =
        Vm(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);

    address internal constant TREASURY =
        0x86b015FC8c706eb937Aa10Dc54ed2AcB79AfEE77;
    address internal constant FOUNDER =
        0xF7cEA54A46E59bDDBDEC4E915a0F2ED0082a2924;
    address internal constant OPERATOR = address(0x09E7);
    address internal constant BUYER = address(0xB0B);
    address internal constant REFERRER = address(0xEEF);
    address internal constant STRANGER = address(0xBAD);

    GhorzunGoldV5 internal gold;
    GhorzunGoldEconomyV5 internal economy;

    function setUp() public {
        vm.warp(1_796_000_000);
        vm.deal(address(this), 1_000 ether);
        gold = new GhorzunGoldV5();
        economy = new GhorzunGoldEconomyV5{value: 10 ether}(
            address(gold), TREASURY, FOUNDER, 500 ether, 100_000 ether
        );
        gold.setMinter(address(economy));
        // v0.326: operator distinto del owner, vía timelock.
        economy.proposeOperator(OPERATOR);
        vm.warp(vm.getBlockTimestamp() + 2 days);
        economy.executeOperator();
        economy.setPaused(false); // run-10: nace pausada
        economy.setSellPaused(false);
        vm.deal(BUYER, 100 ether);
        vm.deal(TREASURY, 0);
        vm.deal(FOUNDER, 0);
        vm.deal(REFERRER, 0);
    }

    function _eq(uint256 a, uint256 b, string memory what) internal pure {
        require(a == b, what);
    }

    function _buy(address buyer, uint8 packageId, address referrer)
        internal
        returns (uint256 cost)
    {
        (, cost,,,,) = economy.quotePackage(packageId);
        if (referrer != address(0)
            && economy.registeredReferrer(buyer) == address(0)) {
            vm.prank(OPERATOR);
            economy.registerReferral(buyer, referrer);
        }
        vm.prank(buyer);
        economy.buyPackage{value: cost}(packageId, cost, referrer, 0);
    }


    // v0.326 (run-6): registro con timelock + pausa total.
    function _registerOn(GhorzunGoldEconomyV5 eco, address player, uint256 amount) internal {
        address[] memory players = new address[](1);
        uint256[] memory amounts = new uint256[](1);
        players[0] = player;
        amounts[0] = amount;
        eco.setPaused(true);
        eco.setSellPaused(true);
        eco.proposeMigrationRegistration(players, amounts);
        vm.warp(block.timestamp + 2 days);
        eco.executeMigrationRegistration(players, amounts);
        eco.setPaused(false);
        eco.setSellPaused(false);
    }

    function _register(address player, uint256 amount) internal {
        _registerOn(economy, player, amount);
    }

    function _registerExpect(address player, uint256 amount, bytes memory err)
        internal
    {
        address[] memory players = new address[](1);
        uint256[] memory amounts = new uint256[](1);
        players[0] = player;
        amounts[0] = amount;
        economy.setPaused(true);
        economy.setSellPaused(true);
        economy.proposeMigrationRegistration(players, amounts);
        vm.warp(block.timestamp + 2 days);
        vm.expectRevert(err);
        economy.executeMigrationRegistration(players, amounts);
        economy.cancelMigrationRegistration();
        economy.setPaused(false);
        economy.setSellPaused(false);
    }

    // A2: descuento restaurado — por oro, 240 < 110 < 20.
    function testPackageDiscountRestored() public view {
        _eq(economy.spotPriceWei(), 0.005 ether, "spot inicial 0,005");
        (, uint256 c0,,,,) = economy.quotePackage(0);
        (, uint256 c1,,,,) = economy.quotePackage(1);
        (, uint256 c2,,,,) = economy.quotePackage(2);
        require(c0 > 0.1 ether && c0 < 0.101 ether, "20 ~0,10002 ETH");
        require(c1 > 0.5 ether && c1 < 0.501 ether, "110 ~0,50055 ETH");
        require(c2 > 1 ether && c2 < 1.003 ether, "240 ~1,00237 ETH");
        require(c2 * 110 < c1 * 240, "240 mas barato por oro que 110");
        require(c1 * 20 < c0 * 110, "110 mas barato por oro que 20");
    }

    // A4: referido 5% desde tesorería; reparto suma el coste.
    function testBuyMintsSplitsAndReferral() public {
        uint256 cost = _buy(BUYER, 2, REFERRER);
        _eq(gold.balanceOf(BUYER), 240 ether, "mint al comprador");
        uint256 liq = (cost * 6_000) / 10_000;
        uint256 fou = (cost * 1_000) / 10_000;
        uint256 ref = (cost * 500) / 10_000;
        _eq(FOUNDER.balance, fou, "fundador 10%");
        _eq(REFERRER.balance, ref, "referido 5%");
        _eq(TREASURY.balance, cost - liq - fou - ref, "tesoreria 25% con referido");
        _eq(address(economy).balance, 10 ether + liq, "liquidez real en el pool");
        // Sin referidor: 60/30/10 del diseño.
        uint256 treBefore = TREASURY.balance;
        uint256 cost2 = _buy(BUYER, 0, address(0));
        uint256 liq2 = (cost2 * 6_000) / 10_000;
        uint256 fou2 = (cost2 * 1_000) / 10_000;
        _eq(TREASURY.balance - treBefore, cost2 - liq2 - fou2, "tesoreria 30% sin referido");
        // Auto-referido no cobra.
        uint256 buyerBefore = BUYER.balance;
        uint256 cost3 = _buy(BUYER, 0, BUYER);
        require(BUYER.balance == buyerBefore - cost3, "auto-referido sin premio");
    }

    // A2: venta/redención quema y paga ETH real; la reserva de
    // precio solo se mueve al comprar/vender, no al quemar.
    function testSellGoldAndBurnNoDoubleReserveCut() public {
        _buy(BUYER, 2, address(0)); // 240 GGOLD
        uint256 reserveGoldBefore = economy.pricingReserveGold();
        uint256 reserveEthBefore = economy.pricingReserveEth();
        // Quemar por ítem/upkeep/robo NO toca la reserva.
        vm.prank(BUYER);
        gold.approve(address(economy), 240 ether);
        vm.prank(BUYER);
        economy.burnForItem(10 ether);
        vm.prank(BUYER);
        economy.burnForUpkeep(1 ether);
        vm.prank(BUYER);
        economy.burnForSteal(2 ether);
        _eq(economy.pricingReserveGold(), reserveGoldBefore, "quema no baja reserva oro");
        _eq(economy.pricingReserveEth(), reserveEthBefore, "quema no baja reserva eth");
        _eq(gold.balanceOf(BUYER), 227 ether, "saldo tras quemar");
        // Vender 60 (cap jugador v0.336): quema y paga ETH.
        uint256 expected = economy.quoteSell(60 ether);
        uint256 ethBefore = BUYER.balance;
        vm.prank(BUYER);
        economy.sellGold(60 ether, expected);
        _eq(BUYER.balance - ethBefore, expected, "venta paga ETH real");
        _eq(gold.balanceOf(BUYER), 167 ether, "venta quema GGOLD");
        _eq(
            economy.pricingReserveGold(),
            reserveGoldBefore + 60 ether,
            "venta devuelve oro a la reserva de precio"
        );
        vm.prank(BUYER);
        vm.expectRevert(bytes("daily sell cap"));
        economy.sellGold(1 ether, 0);
        // Sin liquidez real suficiente revierte (no inventa ETH).
        GhorzunGoldV5 gold2 = new GhorzunGoldV5();
        GhorzunGoldEconomyV5 eco2 = new GhorzunGoldEconomyV5(
            address(gold2), TREASURY, FOUNDER, 500 ether, 100_000 ether
        );
        gold2.setMinter(address(eco2));
        _registerOn(eco2, BUYER, 240 ether);
        vm.prank(address(eco2));
        gold2.mint(BUYER, 240 ether, 0);
        vm.prank(BUYER);
        gold2.approve(address(eco2), 240 ether);
        vm.prank(BUYER);
        eco2.claimMigration(240 ether);
        vm.prank(BUYER);
        gold2.approve(address(eco2), 240 ether);
        vm.prank(BUYER);
        // v0.326: sin liquidez real la cotización pro-rata
        // es cero; no se inventa ETH de la curva.
        vm.expectRevert(bytes("zero out"));
        eco2.sellGold(60 ether, 0);
    }

    // C4: cap de supply y minter fijo con timelock.
    function testSupplyCapAndMinterTimelock() public {
        // Minter ya fijado: no se puede cambiar al instante.
        vm.expectRevert(bytes("minter already set"));
        gold.setMinter(STRANGER);
        // Propuesta + ejecución antes de 7 días revierte.
        gold.proposeMinter(STRANGER);
        vm.expectRevert(bytes("timelock"));
        gold.executeMinter();
        vm.warp(vm.getBlockTimestamp() + 7 days);
        gold.executeMinter();
        require(gold.minter() == STRANGER, "minter tras timelock");
        // Cap: ni el minter pasa de 10M de supply vivo.
        vm.prank(STRANGER);
        vm.expectRevert(bytes("supply cap"));
        gold.mint(BUYER, 10_000_001 ether, 0);
        vm.prank(STRANGER);
        gold.mint(BUYER, 10_000_000 ether, 0);
        _eq(gold.totalSupply(), gold.MAX_SUPPLY(), "supply en el cap");
        vm.prank(STRANGER);
        vm.expectRevert(bytes("supply cap"));
        gold.mint(BUYER, 1, 0);
    }

    // C4: migración acotada al derecho registrado, una vez.
    function testMigrationBoundedEntitlement() public {
        _register(BUYER, 500 ether);
        vm.prank(address(economy));
        gold.mint(BUYER, 500 ether, 0);
        vm.prank(BUYER);
        gold.approve(address(economy), 500 ether);
        _registerExpect(BUYER, 1 ether, bytes("already registered"));
        _registerExpect(STRANGER, 10_001 ether, bytes("migration cap"));
        vm.prank(BUYER);
        economy.claimMigration(200 ether);
        _eq(gold.balanceOf(BUYER), 500 ether, "reclamo parcial entrega+mint");
        vm.prank(BUYER);
        vm.expectRevert(bytes("over entitlement"));
        economy.claimMigration(301 ether);
        vm.prank(BUYER);
        economy.claimMigration(300 ether);
        _eq(gold.balanceOf(BUYER), 500 ether, "migracion 1:1 completa");
        vm.prank(BUYER);
        vm.expectRevert(bytes("over entitlement"));
        economy.claimMigration(1);
        // Solo el owner propone registros (con timelock).
        address[] memory one = new address[](1);
        uint256[] memory oneAmt = new uint256[](1);
        one[0] = STRANGER;
        oneAmt[0] = 1 ether;
        vm.prank(OPERATOR);
        vm.expectRevert(bytes("not owner"));
        economy.proposeMigrationRegistration(one, oneAmt);
    }

    // C3/A4: mint de fundición y ganado con topes en cadena.
    function testSmelteryAndEarnedCaps() public {
        vm.prank(OPERATOR);
        economy.mintSmelteryWithId(BUYER, 12 ether, 12 ether, bytes32(uint256(49153)));
        vm.expectRevert(bytes("daily cap"));
        vm.prank(OPERATOR);
        economy.mintSmelteryWithId(BUYER, 1, 12 ether, bytes32(uint256(49154)));
        vm.expectRevert(bytes("bad cap"));
        vm.prank(OPERATOR);
        economy.mintSmelteryWithId(BUYER, 1 ether, 13 ether, bytes32(uint256(49155)));
        vm.prank(OPERATOR);
        economy.mintEarnedWithId(BUYER, 25 ether, bytes32(uint256(49158)));
        vm.expectRevert(bytes("player daily cap"));
        vm.prank(OPERATOR);
        economy.mintEarnedWithId(BUYER, 1, bytes32(uint256(49159)));
        vm.prank(STRANGER);
        vm.expectRevert(bytes("not operator"));
        economy.mintEarnedWithId(STRANGER, 1 ether, bytes32(uint256(49160)));
        vm.warp(vm.getBlockTimestamp() + 1 days);
        vm.prank(OPERATOR);
        economy.mintSmelteryWithId(BUYER, 3 ether, 3 ether, bytes32(uint256(49156)));
        vm.prank(OPERATOR);
        economy.mintEarnedWithId(BUYER, 1 ether, bytes32(uint256(49161)));
        _eq(gold.balanceOf(BUYER), 12 ether + 25 ether + 3 ether + 1 ether, "mints con tope");
    }

    // A1: config y retirada solo con timelock, límites y
    // cobertura real visible.
    function testTimelocksAndCoverage() public {
        _buy(BUYER, 2, address(0));
        uint256 coverage = economy.coverageBps();
        require(coverage > 0, "cobertura real visible");
        // Reparto fuera de límites revierte; dentro, timelock.
        vm.expectRevert(bytes("liquidity bounds"));
        economy.proposeSplit(4_000, 5_000, 1_000);
        economy.proposeSplit(7_000, 2_000, 1_000);
        vm.expectRevert(bytes("timelock"));
        economy.executeSplit();
        _eq(economy.liquidityBps(), 6_000, "reparto intacto durante timelock");
        vm.warp(vm.getBlockTimestamp() + 2 days);
        economy.executeSplit();
        _eq(economy.liquidityBps(), 7_000, "reparto tras timelock");
        // Wallets y operador también con timelock.
        economy.proposeWallets(STRANGER, FOUNDER);
        vm.expectRevert(bytes("timelock"));
        economy.executeWallets();
        require(economy.treasuryWallet() == TREASURY, "tesoreria intacta");
        // Retirada: timelock 7 días + máximo 10% del balance.
        uint256 balance = address(economy).balance;
        economy.proposeWithdrawLiquidity(balance / 5);
        vm.expectRevert(bytes("timelock"));
        economy.executeWithdrawLiquidity();
        vm.warp(vm.getBlockTimestamp() + 7 days);
        vm.expectRevert(bytes("over 10% of balance"));
        economy.executeWithdrawLiquidity();
        // Retirada válida dentro de límites y cobertura.
        uint256 small = address(economy).balance / 20;
        economy.proposeWithdrawLiquidity(small);
        vm.warp(vm.getBlockTimestamp() + 7 days);
        // run-9: destino tesorería y suelo de cobertura 100%.
        uint256 treasuryBefore = TREASURY.balance;
        economy.executeWithdrawLiquidity();
        _eq(TREASURY.balance - treasuryBefore, small, "retirada a tesoreria");
        require(economy.coverageBps() >= 10_000, "cobertura >=100% tras retirar");
    }

    // Pausa (v0.326, run-6 #3; run-9): compras, mints,
    // venta, reclamo y burnFor* se cierran en pausa total.
    function testPauseClosesExit() public {
        _buy(BUYER, 0, address(0));
        _register(BUYER, 10 ether);
        economy.setPaused(true);
        (, uint256 cost,,,,) = economy.quotePackage(0);
        vm.prank(BUYER);
        vm.expectRevert(bytes("paused"));
        economy.buyPackage{value: cost}(0, cost, address(0), 0);
        vm.prank(OPERATOR);
        vm.expectRevert(bytes("paused"));
        economy.mintSmelteryWithId(BUYER, 1 ether, 3 ether, bytes32(uint256(49157)));
        vm.prank(BUYER);
        vm.expectRevert(bytes("paused"));
        economy.claimMigration(10 ether);
        vm.prank(BUYER);
        gold.approve(address(economy), 30 ether);
        vm.prank(BUYER);
        vm.expectRevert(bytes("paused"));
        economy.sellGold(10 ether, 0);
        vm.prank(BUYER);
        vm.expectRevert(bytes("paused"));
        economy.burnForUpgrade(5 ether);
        economy.setPaused(false);
        vm.prank(BUYER);
        economy.burnForUpgrade(5 ether);
        vm.prank(BUYER);
        economy.claimMigration(10 ether);
        uint256 out = economy.quoteSell(10 ether);
        vm.prank(BUYER);
        economy.sellGold(10 ether, out);
        _eq(gold.balanceOf(BUYER), 5 ether, "salida al reabrir");
    }

    receive() external payable {}
}
