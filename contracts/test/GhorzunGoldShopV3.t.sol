// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {GhorzunGoldShopV3} from "../src/GhorzunGoldShopV3.sol";

/// Cheatcodes mínimos de Foundry (sin forge-std).
interface Vm {
    function prank(address sender) external;
    function deal(address account, uint256 amount) external;
    function warp(uint256 timestamp) external;
    function expectRevert(bytes calldata revertData) external;
}

/// Pruebas de GhorzunGoldShopV3 (v0.161): paquetes con
/// descuento 20 = 0,1 / 110 = 0,5 (+10% extra) / 240 = 1,0 ETH
/// (+20% extra), CONFIGURABLE por el dueño sin redesplegar
/// (cambiar precio, añadir/editar/desactivar paquetes, reparto
/// de referidos y tesorería, todo solo-owner), SIN límites
/// diarios (mismo paquete varias veces el mismo día y más de
/// 240/día), reparto 95/5 inicial, referidor una sola vez,
/// pausa/dueño/tesorería.
/// Ejecutar: forge test (en contracts/). SIN DESPLEGAR.
contract GhorzunGoldShopV3Test {
    Vm internal constant vm =
        Vm(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);

    address internal constant TREASURY =
        0x86b015FC8c706eb937Aa10Dc54ed2AcB79AfEE77;
    address internal constant BUYER = address(0xB0B);
    address internal constant BUYER2 = address(0xB0C);
    address internal constant REFERRER = address(0xFEF);

    GhorzunGoldShopV3 internal shop;

    function setUp() public {
        vm.warp(1_796_000_000);
        shop = new GhorzunGoldShopV3(TREASURY);
        shop.setPaused(false); // run-11: nace pausada
        vm.deal(BUYER, 100 ether);
        vm.deal(BUYER2, 100 ether);
        vm.deal(REFERRER, 0);
    }

    function _eq(uint256 a, uint256 b, string memory what) internal pure {
        require(a == b, what);
    }

    function testPackagesAndPrices() public view {
        _eq(shop.packageGold(0), 20, "paquete 0 = 20 oro");
        _eq(shop.packageGold(1), 110, "paquete 1 = 110 oro");
        _eq(shop.packageGold(2), 240, "paquete 2 = 240 oro");
        _eq(shop.packagePrice(0), 0.1 ether, "20 oro = 0,1 ETH");
        _eq(shop.packagePrice(1), 0.5 ether, "110 oro = 0,5 ETH");
        _eq(shop.packagePrice(2), 1.0 ether, "240 oro = 1,0 ETH");
        _eq(shop.PRICE_PER_GOLD(), 0.005 ether, "base 1 oro = 0,005 ETH");
        _eq(shop.packageBonusPct(0), 0, "paquete 0 sin extra");
        _eq(shop.packageBonusPct(1), 10, "paquete 1 +10% extra");
        _eq(shop.packageBonusPct(2), 20, "paquete 2 +20% extra");
    }

    function testBuyWithoutReferrerPaysTreasuryAll() public {
        uint256 before = TREASURY.balance;
        vm.prank(BUYER);
        shop.buyGold{value: 0.1 ether}(0, address(0), 0);
        _eq(TREASURY.balance - before, 0.1 ether, "100% a tesoreria");
        _eq(shop.totalGoldPurchased(BUYER), 20, "20 comprados en total");
        require(shop.canBuy(BUYER, 0), "sin limite: puede repetir");
    }

    function testBuyWithReferrerSplits95_5() public {
        shop.setReferrer(BUYER, REFERRER);
        uint256 treasuryBefore = TREASURY.balance;
        vm.prank(BUYER);
        shop.buyGold{value: 0.5 ether}(1, REFERRER, 0);
        _eq(REFERRER.balance, 0.025 ether, "5% al referidor");
        _eq(
            TREASURY.balance - treasuryBefore,
            0.475 ether,
            "95% a tesoreria"
        );
        require(shop.referrerOf(BUYER) == REFERRER, "referidor registrado");
        vm.prank(BUYER);
        shop.buyGold{value: 1.0 ether}(2, address(0), 0);
        _eq(REFERRER.balance, 0.025 ether + 0.05 ether, "5% otra vez");
    }

    function testSamePackageManyTimesSameDay() public {
        for (uint256 i = 0; i < 5; i++) {
            vm.prank(BUYER);
            shop.buyGold{value: 0.1 ether}(0, address(0), 0);
        }
        _eq(shop.totalGoldPurchased(BUYER), 100, "5 x 20 el mismo dia");
    }

    function testMoreThan240SameDay() public {
        vm.prank(BUYER);
        shop.buyGold{value: 1.0 ether}(2, address(0), 0); // 240
        vm.prank(BUYER);
        shop.buyGold{value: 1.0 ether}(2, address(0), 0); // 480
        vm.prank(BUYER);
        shop.buyGold{value: 0.5 ether}(1, address(0), 0); // 590
        _eq(shop.totalGoldPurchased(BUYER), 590, "sin tope diario");
        require(shop.canBuy(BUYER, 2), "sigue pudiendo comprar");
    }

    function testWrongAmountReverts() public {
        vm.prank(BUYER);
        vm.expectRevert(
            abi.encodeWithSelector(
                GhorzunGoldShopV3.WrongAmount.selector,
                uint256(0.1 ether),
                uint256(0.09 ether)
            )
        );
        shop.buyGold{value: 0.09 ether}(0, address(0), 0);
    }

    function testOldPricesRevert() public {
        // Los precios viejos del V2 (0,55 / 1,2) ya no valen.
        vm.prank(BUYER);
        vm.expectRevert(
            abi.encodeWithSelector(
                GhorzunGoldShopV3.WrongAmount.selector,
                uint256(0.5 ether),
                uint256(0.55 ether)
            )
        );
        shop.buyGold{value: 0.55 ether}(1, address(0), 0);
        vm.prank(BUYER);
        vm.expectRevert(
            abi.encodeWithSelector(
                GhorzunGoldShopV3.WrongAmount.selector,
                uint256(1.0 ether),
                uint256(1.2 ether)
            )
        );
        shop.buyGold{value: 1.2 ether}(2, address(0), 0);
    }

    function testBadPackageReverts() public {
        vm.prank(BUYER);
        vm.expectRevert(
            abi.encodeWithSelector(
                GhorzunGoldShopV3.BadPackage.selector,
                uint8(3)
            )
        );
        shop.buyGold{value: 3.25 ether}(3, address(0), 0);
    }

    function testReferrerOnceAndNotSelf() public {
        shop.setReferrer(BUYER, REFERRER);
        vm.expectRevert(
            abi.encodeWithSelector(
                GhorzunGoldShopV3.ReferrerAlreadySet.selector
            )
        );
        shop.setReferrer(BUYER, BUYER2);
        vm.expectRevert(
            abi.encodeWithSelector(GhorzunGoldShopV3.BadReferrer.selector)
        );
        shop.setReferrer(BUYER2, BUYER2);
    }

    function testPauseAndOwnerOnly() public {
        shop.setPaused(true);
        require(!shop.canBuy(BUYER, 0), "pausado: no se puede");
        vm.prank(BUYER);
        vm.expectRevert(
            abi.encodeWithSelector(GhorzunGoldShopV3.ShopPaused.selector)
        );
        shop.buyGold{value: 0.1 ether}(0, address(0), 0);
        shop.setPaused(false);
        vm.prank(BUYER);
        vm.expectRevert(
            abi.encodeWithSelector(GhorzunGoldShopV3.NotOwner.selector)
        );
        shop.setPaused(true);
        vm.prank(BUYER);
        shop.buyGold{value: 0.1 ether}(0, address(0), 0);
        _eq(shop.totalGoldPurchased(BUYER), 20, "compra tras despausar");
    }

    function testOwnerChangesPriceAndBuyAtNewPrice() public {
        // El dueño baja el paquete de 110 a 0,4 ETH sin redesplegar.
        shop.proposeSetPackage(1, 110, 0.4 ether, true);
        vm.warp(block.timestamp + 2 days);
        shop.executeSetPackage(1, 110, 0.4 ether, true);
        _eq(shop.packagePrice(1), 0.4 ether, "precio nuevo en el contrato");
        _eq(shop.packageBonusPct(1), 37, "bonus recalculado: 110/80");
        // Al precio viejo ya no se puede comprar.
        vm.prank(BUYER);
        vm.expectRevert(
            abi.encodeWithSelector(
                GhorzunGoldShopV3.WrongAmount.selector,
                uint256(0.4 ether),
                uint256(0.5 ether)
            )
        );
        shop.buyGold{value: 0.5 ether}(1, address(0), 0);
        // Al precio nuevo sí, y acredita los mismos 110.
        vm.prank(BUYER);
        shop.buyGold{value: 0.4 ether}(1, address(0), 0);
        _eq(shop.totalGoldPurchased(BUYER), 110, "110 al precio nuevo");
    }

    function testOwnerAddsPackage() public {
        shop.proposeAddPackage(500, 1.8 ether);
        vm.warp(block.timestamp + 2 days);
        uint8 id = shop.executeAddPackage(500, 1.8 ether);
        _eq(id, 3, "nuevo paquete id 3");
        _eq(shop.packageCount(), 4, "4 paquetes configurados");
        _eq(shop.packageGold(3), 500, "500 de oro");
        _eq(shop.packagePrice(3), 1.8 ether, "1,8 ETH");
        require(shop.packageActive(3), "activo al crearlo");
        require(shop.canBuy(BUYER, 3), "se puede comprar");
        vm.prank(BUYER);
        shop.buyGold{value: 1.8 ether}(3, address(0), 0);
        _eq(shop.totalGoldPurchased(BUYER), 500, "500 comprados");
        // getPackages devuelve todo para que la tienda lo lea.
        (uint256[] memory golds, uint256[] memory prices, bool[] memory actives) =
            shop.getPackages();
        _eq(golds.length, 4, "getPackages: 4 oros");
        _eq(golds[3], 500, "getPackages oro[3]");
        _eq(prices[1], 0.5 ether, "getPackages precio[1]");
        require(actives[0] && actives[3], "getPackages activos");
    }

    function testOwnerEditsAndDeactivatesPackage() public {
        shop.proposeSetPackage(0, 25, 0.12 ether, true);
        vm.warp(block.timestamp + 2 days);
        shop.executeSetPackage(0, 25, 0.12 ether, true);
        _eq(shop.packageGold(0), 25, "oro editado");
        _eq(shop.packagePrice(0), 0.12 ether, "precio editado");
        vm.prank(BUYER);
        shop.buyGold{value: 0.12 ether}(0, address(0), 0);
        _eq(shop.totalGoldPurchased(BUYER), 25, "25 comprados editado");
        // Desactivado: no se vende ni canBuy lo permite.
        shop.proposeSetPackage(0, 25, 0.12 ether, false);
        vm.warp(block.timestamp + 2 days);
        shop.executeSetPackage(0, 25, 0.12 ether, false);
        require(!shop.packageActive(0), "desactivado");
        require(!shop.canBuy(BUYER, 0), "canBuy false desactivado");
        vm.prank(BUYER);
        vm.expectRevert(
            abi.encodeWithSelector(
                GhorzunGoldShopV3.PackageInactive.selector,
                uint8(0)
            )
        );
        shop.buyGold{value: 0.12 ether}(0, address(0), 0);
        // Reactivado vuelve a venderse.
        shop.proposeSetPackage(0, 25, 0.12 ether, true);
        vm.warp(block.timestamp + 2 days);
        shop.executeSetPackage(0, 25, 0.12 ether, true);
        vm.prank(BUYER);
        shop.buyGold{value: 0.12 ether}(0, address(0), 0);
        _eq(shop.totalGoldPurchased(BUYER), 50, "reactivado vende otra vez");
    }

    function testOnlyOwnerConfigures() public {
        vm.prank(BUYER);
        vm.expectRevert(
            abi.encodeWithSelector(GhorzunGoldShopV3.NotOwner.selector)
        );
        shop.proposeSetPackage(1, 110, 0.01 ether, true);
        vm.prank(BUYER);
        vm.expectRevert(
            abi.encodeWithSelector(GhorzunGoldShopV3.NotOwner.selector)
        );
        shop.proposeAddPackage(9999, 0.01 ether);
        vm.prank(BUYER);
        vm.expectRevert(
            abi.encodeWithSelector(GhorzunGoldShopV3.NotOwner.selector)
        );
        shop.proposeSetPackage(1, 110, 0.5 ether, false);
        vm.prank(BUYER);
        vm.expectRevert(
            abi.encodeWithSelector(GhorzunGoldShopV3.NotOwner.selector)
        );
        shop.proposeSetReferralBps(0);
        vm.prank(BUYER);
        vm.expectRevert(
            abi.encodeWithSelector(GhorzunGoldShopV3.NotOwner.selector)
        );
        shop.proposeSetTreasury(BUYER);
        // Nada cambió.
        _eq(shop.packagePrice(1), 0.5 ether, "precio intacto");
        _eq(shop.packageCount(), 3, "sin paquetes nuevos");
        _eq(shop.referralBps(), 500, "reparto intacto 5%");
    }

    function testOwnerChangesReferralSplit() public {
        shop.setReferrer(BUYER, REFERRER);
        shop.proposeSetReferralBps(1000);
        vm.warp(block.timestamp + 2 days);
        shop.executeSetReferralBps(1000); // 10% al referidor
        _eq(shop.referralBps(), 1000, "reparto 10%");
        uint256 treasuryBefore = TREASURY.balance;
        vm.prank(BUYER);
        shop.buyGold{value: 0.5 ether}(1, REFERRER, 0);
        _eq(REFERRER.balance, 0.05 ether, "10% al referidor");
        _eq(
            TREASURY.balance - treasuryBefore,
            0.45 ether,
            "90% a tesoreria"
        );
        // Más del 50% no se permite.
        vm.expectRevert(
            abi.encodeWithSelector(
                GhorzunGoldShopV3.BadReferralBps.selector,
                uint256(5001)
            )
        );
        shop.proposeSetReferralBps(5001);
    }

    function testBadPackageConfigReverts() public {
        vm.expectRevert(
            abi.encodeWithSelector(
                GhorzunGoldShopV3.BadPackageConfig.selector
            )
        );
        shop.proposeAddPackage(0, 0.1 ether);
        vm.expectRevert(
            abi.encodeWithSelector(
                GhorzunGoldShopV3.BadPackageConfig.selector
            )
        );
        shop.proposeSetPackage(1, 110, 0, true);
    }

    function testSetTreasuryAndTransferOwnership() public {
        address newTreasury = address(0x7EA5);
        shop.proposeSetTreasury(newTreasury);
        vm.warp(block.timestamp + 2 days);
        shop.executeSetTreasury(newTreasury);
        vm.prank(BUYER);
        shop.buyGold{value: 0.1 ether}(0, address(0), 0);
        _eq(newTreasury.balance, 0.1 ether, "cobra la nueva tesoreria");
        shop.transferOwnership(BUYER2);
        vm.prank(BUYER2);
        shop.acceptOwnership();
        require(shop.owner() == BUYER2, "nuevo dueno");
        vm.prank(BUYER2);
        shop.setPaused(true);
        require(shop.paused(), "el nuevo dueno pausa");
    }
}
