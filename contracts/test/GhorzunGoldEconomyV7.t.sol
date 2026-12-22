// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {GhorzunGoldV5} from "../src/GhorzunGoldV5.sol";
import {GhorzunGoldEconomyV7} from "../src/GhorzunGoldEconomyV7.sol";

interface Vm7 {
    function prank(address sender) external;
    function deal(address account, uint256 amount) external;
    function warp(uint256 timestamp) external;
    function expectRevert(bytes calldata revertData) external;
}

/// Regresiones V7 (v0.220, auditoría Cloudflare): claim de
/// migración bloqueando el legacy, reduce atómico, registro
/// solo owner con ventana y cap de snapshot, venta global
/// 240/día entre alts, wash de roles y bruto capado.
/// SIN DESPLEGAR NI FIRMAR.
contract GhorzunGoldEconomyV7Test {
    Vm7 internal constant vm =
        Vm7(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);

    address internal constant TREASURY = address(0x7EA5);
    address internal constant FOUNDER = address(0xF00D);
    address internal constant OPERATOR = address(0x09E7);
    address internal constant PLAYER = address(0xB0B);
    address internal constant ALT = address(0xA17);

    GhorzunGoldV5 internal gold;
    GhorzunGoldV5 internal legacy;
    GhorzunGoldEconomyV7 internal economy;

    function setUp() public {
        vm.warp(1_796_000_000);
        vm.deal(address(this), 1_000 ether);
        gold = new GhorzunGoldV5();
        legacy = new GhorzunGoldV5();
        // Cap de snapshot 1.000, ventana 30 días.
        economy = new GhorzunGoldEconomyV7{value: 10 ether}(
            address(gold), address(legacy), TREASURY, FOUNDER, OPERATOR,
            500 ether, 100_000 ether, 1_000 ether, 30 days
        );
        gold.setMinter(address(economy));
        // Legacy en manos del jugador: esta test es minter del
        // legacy solo para fabricar el saldo previo.
        legacy.setMinter(address(this));
        legacy.mint(PLAYER, 319.1 ether, 0);
        legacy.mint(ALT, 500 ether, 0);
        vm.deal(PLAYER, 100 ether);
        vm.deal(ALT, 100 ether);
        vm.deal(TREASURY, 0);
        vm.deal(FOUNDER, 0);
    }

    function _eq(uint256 a, uint256 b, string memory what) internal pure {
        require(a == b, what);
    }

    // A2/A5: reclamar sin entregar el legacy revierte y no
    // mintea; con allowance, el legacy queda bloqueado en la
    // economía para siempre y el nuevo se mintea 1:1.
    function testClaimMigrationLocksLegacy() public {
        economy.registerMigration(PLAYER, 319.1 ether);
        vm.prank(PLAYER);
        vm.expectRevert(bytes("allowance"));
        economy.claimMigration(319.1 ether);
        _eq(gold.balanceOf(PLAYER), 0, "sin legacy no mintea");
        _eq(legacy.balanceOf(PLAYER), 319.1 ether, "legacy intacto");

        vm.prank(PLAYER);
        legacy.approve(address(economy), 319.1 ether);
        vm.prank(PLAYER);
        economy.claimMigration(319.1 ether);
        _eq(gold.balanceOf(PLAYER), 319.1 ether, "mintea 1:1");
        _eq(legacy.balanceOf(PLAYER), 0, "legacy entregado");
        _eq(
            legacy.balanceOf(address(economy)),
            319.1 ether,
            "legacy bloqueado en la economia"
        );
        _eq(economy.legacyLocked(PLAYER), 319.1 ether, "locked registrado");
        // Segundo reclamo: sin derecho restante.
        vm.prank(PLAYER);
        vm.expectRevert(bytes("over entitlement"));
        economy.claimMigration(1 ether);
    }

    // A3: gastar en juego reduce el derecho en cadena; el
    // claim directo posterior solo puede mintear el resto.
    function testReduceEntitlementBlocksLaterClaim() public {
        economy.registerMigration(PLAYER, 300 ether);
        vm.prank(OPERATOR);
        uint256 reduced = economy.reduceMigrationEntitlement(PLAYER, 120 ether);
        _eq(reduced, 120 ether, "reduce 120");
        _eq(economy.migrationEntitlement(PLAYER), 180 ether, "queda 180");
        vm.prank(PLAYER);
        legacy.approve(address(economy), 300 ether);
        vm.prank(PLAYER);
        vm.expectRevert(bytes("over entitlement"));
        economy.claimMigration(181 ether);
        vm.prank(PLAYER);
        economy.claimMigration(180 ether);
        _eq(gold.balanceOf(PLAYER), 180 ether, "solo el resto");
        // Reducir por debajo de lo reclamado no toca lo reclamado.
        vm.prank(OPERATOR);
        vm.expectRevert(bytes("nothing to reduce"));
        economy.reduceMigrationEntitlement(PLAYER, 10 ether);
        // Un tercero no puede reducir.
        vm.prank(ALT);
        vm.expectRevert(bytes("not operator or owner"));
        economy.reduceMigrationEntitlement(PLAYER, 1 ether);
    }

    // Registro: solo owner, ventana y cap de snapshot.
    function testRegisterOnlyOwnerWindowAndSnapshotCap() public {
        vm.prank(OPERATOR);
        vm.expectRevert(bytes("not owner"));
        economy.registerMigration(PLAYER, 100 ether);
        economy.registerMigration(PLAYER, 900 ether);
        vm.expectRevert(bytes("migration snapshot cap"));
        economy.registerMigration(ALT, 200 ether);
        economy.registerMigration(ALT, 100 ether);
        vm.warp(block.timestamp + 31 days);
        vm.expectRevert(bytes("migration window closed"));
        economy.registerMigration(address(0x1234), 1 ether);
    }

    // Claim respeta pausa.
    function testClaimMigrationPaused() public {
        economy.registerMigration(PLAYER, 100 ether);
        vm.prank(PLAYER);
        legacy.approve(address(economy), 100 ether);
        economy.setPaused(true);
        vm.prank(PLAYER);
        vm.expectRevert(bytes("paused"));
        economy.claimMigration(100 ether);
    }

    // Venta global 240/día: dos alts no multiplican la salida.
    function testGlobalSellCapAcrossAlts() public {
        // Oro nuevo para ambos vía paquetes.
        (, uint256 cost,,,,) = economy.quotePackage(2);
        vm.prank(PLAYER);
        economy.buyPackage{value: cost}(2, cost, address(0));
        (, uint256 cost2,,,,) = economy.quotePackage(2);
        vm.prank(ALT);
        economy.buyPackage{value: cost2}(2, cost2, address(0));
        vm.prank(PLAYER);
        gold.approve(address(economy), 240 ether);
        vm.prank(PLAYER);
        economy.sellGold(240 ether, 0);
        vm.prank(ALT);
        gold.approve(address(economy), 240 ether);
        vm.prank(ALT);
        vm.expectRevert(bytes("global sell cap"));
        economy.sellGold(1 ether, 0);
    }

    // Wash: roles no compran/venden y el ciclo comprar→vender
    // de un jugador pierde (split+fee+cap de bruto).
    function testRoleWalletsCannotTradeAndWashLoses() public {
        (, uint256 cost,,,,) = economy.quotePackage(2);
        vm.deal(TREASURY, 10 ether);
        vm.prank(TREASURY);
        vm.expectRevert(bytes("role wallet cannot trade"));
        economy.buyPackage{value: cost}(2, cost, address(0));

        uint256 before = PLAYER.balance;
        vm.prank(PLAYER);
        economy.buyPackage{value: cost}(2, cost, address(0));
        vm.prank(PLAYER);
        gold.approve(address(economy), 240 ether);
        vm.prank(PLAYER);
        economy.sellGold(240 ether, 0);
        require(PLAYER.balance < before, "wash pierde, no drena");
        // Bruto capado al 50% de la curva.
        (uint256 gross,,) = economy.quoteSellDetailed(240 ether);
        uint256 curve = (economy.pricingReserveEth() * 240 ether)
            / (economy.pricingReserveGold() + 240 ether);
        require(gross <= curve / 2 + 1, "bruto <= 50% curva");
    }
}
