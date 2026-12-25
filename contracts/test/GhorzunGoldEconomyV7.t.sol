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
        economy.setPaused(false); // run-11: nace pausada
        economy.setSellPaused(false);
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


    // v0.326 (run-6): registro con timelock + pausa total.
    function _registerOn(GhorzunGoldEconomyV7 eco, address player, uint256 amount) internal {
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

    // A2/A5: reclamar sin entregar el legacy revierte y no
    // mintea; con allowance, el legacy queda bloqueado en la
    // economía para siempre y el nuevo se mintea 1:1.
    function testClaimMigrationLocksLegacy() public {
        _register(PLAYER, 319.1 ether);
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
        _register(PLAYER, 300 ether);
        // v0.326: topes por llamada (25) y día (50) con id.
        vm.prank(OPERATOR);
        vm.expectRevert(bytes("reduce cap"));
        economy.reduceMigrationEntitlement(
            PLAYER, 120 ether, keccak256("r-big")
        );
        uint256 reduced = 0;
        for (uint256 i = 0; i < 2; i++) {
            vm.prank(OPERATOR);
            reduced += economy.reduceMigrationEntitlement(
                PLAYER, 25 ether, keccak256(abi.encodePacked("r-a", i))
            );
        }
        vm.warp(block.timestamp + 1 days);
        for (uint256 i = 0; i < 2; i++) {
            vm.prank(OPERATOR);
            reduced += economy.reduceMigrationEntitlement(
                PLAYER, 25 ether, keccak256(abi.encodePacked("r-b", i))
            );
        }
        vm.warp(block.timestamp + 1 days);
        vm.prank(OPERATOR);
        reduced += economy.reduceMigrationEntitlement(
            PLAYER, 20 ether, keccak256("r-c")
        );
        _eq(reduced, 120 ether, "reduce 120 en tres dias");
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
        economy.reduceMigrationEntitlement(
            PLAYER, 10 ether, keccak256("r-after")
        );
        // Un tercero no puede reducir.
        vm.prank(ALT);
        vm.expectRevert(bytes("not operator or owner"));
        economy.reduceMigrationEntitlement(
            PLAYER, 1 ether, keccak256("r-third")
        );
    }

    // Registro: solo owner, ventana y cap de snapshot.
    function testRegisterOnlyOwnerWindowAndSnapshotCap() public {
        address[] memory one = new address[](1);
        uint256[] memory oneAmt = new uint256[](1);
        one[0] = PLAYER;
        oneAmt[0] = 100 ether;
        vm.prank(OPERATOR);
        vm.expectRevert(bytes("not owner"));
        economy.proposeMigrationRegistration(one, oneAmt);
        _register(PLAYER, 900 ether);
        _registerExpect(ALT, 200 ether, bytes("migration snapshot cap"));
        _register(ALT, 100 ether);
        vm.warp(block.timestamp + 31 days);
        _registerExpect(
            address(0x1234), 1 ether, bytes("migration window closed")
        );
    }

    // Claim respeta pausa.
    function testClaimMigrationPaused() public {
        _register(PLAYER, 100 ether);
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
        economy.buyPackage{value: cost}(2, cost, address(0), 0);
        (, uint256 cost2,,,,) = economy.quotePackage(2);
        vm.prank(ALT);
        economy.buyPackage{value: cost2}(2, cost2, address(0), 0);
        address[4] memory sellers =
            [PLAYER, ALT, address(0xA12), address(0xA13)];
        for (uint256 i = 2; i < 4; i++) {
            vm.deal(sellers[i], 100 ether);
            (, uint256 c,,,,) = economy.quotePackage(2);
            vm.prank(sellers[i]);
            economy.buyPackage{value: c}(2, c, address(0), 0);
        }
        for (uint256 i = 0; i < 4; i++) {
            vm.prank(sellers[i]);
            gold.approve(address(economy), 60 ether);
            vm.prank(sellers[i]);
            economy.sellGold(60 ether, 0);
        }
        address fifth = address(0xA14);
        vm.deal(fifth, 100 ether);
        (, uint256 c5,,,,) = economy.quotePackage(2);
        vm.prank(fifth);
        economy.buyPackage{value: c5}(2, c5, address(0), 0);
        vm.prank(fifth);
        gold.approve(address(economy), 60 ether);
        vm.prank(fifth);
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
        economy.buyPackage{value: cost}(2, cost, address(0), 0);

        uint256 before = PLAYER.balance;
        vm.prank(PLAYER);
        economy.buyPackage{value: cost}(2, cost, address(0), 0);
        vm.prank(PLAYER);
        gold.approve(address(economy), 60 ether);
        vm.prank(PLAYER);
        economy.sellGold(60 ether, 0);
        require(PLAYER.balance < before, "wash pierde, no drena");
        // Bruto capado al 50% de la curva.
        (uint256 gross,,) = economy.quoteSellDetailed(240 ether);
        uint256 curve = (economy.pricingReserveEth() * 240 ether)
            / (economy.pricingReserveGold() + 240 ether);
        require(gross <= curve / 2 + 1, "bruto <= 50% curva");
    }
}
