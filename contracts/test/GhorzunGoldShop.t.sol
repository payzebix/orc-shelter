// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {GhorzunGoldShop} from "../src/GhorzunGoldShop.sol";

/// Cheatcodes mínimos de Foundry (sin forge-std).
interface Vm {
    function prank(address sender) external;
    function deal(address account, uint256 amount) external;
    function warp(uint256 timestamp) external;
    function expectRevert(bytes calldata revertData) external;
}

/// Pruebas del contrato de cobro y distribución (v0.146):
/// paquetes y precios, 1 paquete/día, tope 240/día, reparto
/// 95/5 con referidor, referidor una sola vez, pausa y dueño.
/// Ejecutar: forge test (en contracts/).
contract GhorzunGoldShopTest {
    Vm internal constant vm =
        Vm(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);

    address internal constant TREASURY =
        0x86b015FC8c706eb937Aa10Dc54ed2AcB79AfEE77;
    address internal constant BUYER = address(0xB0B);
    address internal constant BUYER2 = address(0xB0C);
    address internal constant REFERRER = address(0xFEF);

    GhorzunGoldShop internal shop;

    function setUp() public {
        // 2026-12-21 12:00 UTC: día UTC estable para las pruebas.
        vm.warp(1_796_000_000);
        shop = new GhorzunGoldShop(TREASURY);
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
        _eq(shop.packagePrice(1), 0.55 ether, "110 oro = 0,55 ETH");
        _eq(shop.packagePrice(2), 1.2 ether, "240 oro = 1,2 ETH");
        _eq(shop.PRICE_PER_GOLD(), 0.005 ether, "1 oro = 0,005 ETH");
        _eq(shop.DAILY_GOLD_CAP(), 240, "tope 240/dia");
    }

    function testBuyWithoutReferrerPaysTreasuryAll() public {
        uint256 before = TREASURY.balance;
        vm.prank(BUYER);
        shop.buyGold{value: 0.1 ether}(0, address(0));
        _eq(TREASURY.balance - before, 0.1 ether, "100% a tesoreria");
        _eq(shop.boughtToday(BUYER), 20, "20 comprados hoy");
        require(!shop.canBuy(BUYER, 0), "paquete 0 ya comprado hoy");
        require(shop.canBuy(BUYER, 1), "paquete 1 aun disponible");
    }

    function testBuyWithReferrerSplits95_5() public {
        shop.setReferrer(BUYER, REFERRER);
        uint256 treasuryBefore = TREASURY.balance;
        vm.prank(BUYER);
        shop.buyGold{value: 0.55 ether}(1, REFERRER);
        _eq(REFERRER.balance, 0.0275 ether, "5% al referidor");
        _eq(
            TREASURY.balance - treasuryBefore,
            0.5225 ether,
            "95% a tesoreria"
        );
        require(shop.referrerOf(BUYER) == REFERRER, "referidor registrado");
        // Segunda compra sin pasar referidor: sigue repartiendo.
        vm.prank(BUYER);
        shop.buyGold{value: 0.1 ether}(0, address(0));
        _eq(REFERRER.balance, 0.0275 ether + 0.005 ether, "5% otra vez");
    }

    function testSamePackageTwiceSameDayReverts() public {
        vm.prank(BUYER);
        shop.buyGold{value: 0.1 ether}(0, address(0));
        vm.prank(BUYER);
        vm.expectRevert(
            abi.encodeWithSelector(
                GhorzunGoldShop.PackageAlreadyBoughtToday.selector,
                uint8(0)
            )
        );
        shop.buyGold{value: 0.1 ether}(0, address(0));
    }

    function testDailyCap240() public {
        vm.prank(BUYER);
        shop.buyGold{value: 0.1 ether}(0, address(0)); // 20
        vm.prank(BUYER);
        shop.buyGold{value: 0.55 ether}(1, address(0)); // 130
        // 130 + 240 supera el tope de 240: revierte sin cobrar.
        uint256 balanceBefore = BUYER.balance;
        vm.prank(BUYER);
        vm.expectRevert(
            abi.encodeWithSelector(
                GhorzunGoldShop.DailyCapExceeded.selector,
                uint256(130),
                uint256(240)
            )
        );
        shop.buyGold{value: 1.2 ether}(2, address(0));
        _eq(BUYER.balance, balanceBefore, "sin cobro al revertir");
        _eq(shop.boughtToday(BUYER), 130, "siguen 130 hoy");
    }

    function testFullCapPackageAlone() public {
        vm.prank(BUYER2);
        shop.buyGold{value: 1.2 ether}(2, address(0)); // 240 justo
        _eq(shop.boughtToday(BUYER2), 240, "tope alcanzado");
        require(!shop.canBuy(BUYER2, 0), "nada mas hoy");
    }

    function testNextDayResets() public {
        vm.prank(BUYER);
        shop.buyGold{value: 0.1 ether}(0, address(0));
        vm.warp(block.timestamp + 1 days);
        _eq(shop.boughtToday(BUYER), 0, "nuevo dia, contador a cero");
        vm.prank(BUYER);
        shop.buyGold{value: 0.1 ether}(0, address(0));
        _eq(shop.boughtToday(BUYER), 20, "puede repetir al dia siguiente");
    }

    function testWrongAmountReverts() public {
        vm.prank(BUYER);
        vm.expectRevert(
            abi.encodeWithSelector(
                GhorzunGoldShop.WrongAmount.selector,
                uint256(0.1 ether),
                uint256(0.09 ether)
            )
        );
        shop.buyGold{value: 0.09 ether}(0, address(0));
    }

    function testBadPackageReverts() public {
        vm.prank(BUYER);
        vm.expectRevert(
            abi.encodeWithSelector(
                GhorzunGoldShop.BadPackage.selector,
                uint8(3)
            )
        );
        shop.buyGold{value: 3.25 ether}(3, address(0));
    }

    function testReferrerOnceAndNotSelf() public {
        shop.setReferrer(BUYER, REFERRER);
        vm.expectRevert(
            abi.encodeWithSelector(
                GhorzunGoldShop.ReferrerAlreadySet.selector
            )
        );
        shop.setReferrer(BUYER, BUYER2);
        vm.expectRevert(
            abi.encodeWithSelector(GhorzunGoldShop.BadReferrer.selector)
        );
        shop.setReferrer(BUYER2, BUYER2);
    }

    function testPauseAndOwnerOnly() public {
        shop.setPaused(true);
        vm.prank(BUYER);
        vm.expectRevert(
            abi.encodeWithSelector(GhorzunGoldShop.ShopPaused.selector)
        );
        shop.buyGold{value: 0.1 ether}(0, address(0));
        shop.setPaused(false);
        vm.prank(BUYER);
        vm.expectRevert(
            abi.encodeWithSelector(GhorzunGoldShop.NotOwner.selector)
        );
        shop.setPaused(true);
        vm.prank(BUYER);
        shop.buyGold{value: 0.1 ether}(0, address(0));
        _eq(shop.boughtToday(BUYER), 20, "compra tras despausar");
    }

    function testSetTreasury() public {
        address newTreasury = address(0x7EA5);
        // run-9: setTreasury propone; rige tras timelock 2d.
        shop.setTreasury(newTreasury);
        require(shop.treasury() != newTreasury, "tesoreria aun no rige");
        vm.warp(block.timestamp + 2 days);
        shop.executeTreasury();
        vm.prank(BUYER);
        shop.buyGold{value: 0.1 ether}(0, address(0));
        _eq(newTreasury.balance, 0.1 ether, "cobra la nueva tesoreria");
    }
}
