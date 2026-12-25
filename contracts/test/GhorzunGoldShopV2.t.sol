// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {GhorzunGoldShopV2} from "../src/GhorzunGoldShopV2.sol";

/// Cheatcodes mínimos de Foundry (sin forge-std).
interface Vm {
    function prank(address sender) external;
    function deal(address account, uint256 amount) external;
    function warp(uint256 timestamp) external;
    function expectRevert(bytes calldata revertData) external;
}

/// Pruebas de GhorzunGoldShopV2 (v0.158): paquetes 20/110/240 a
/// 0,005 ETH/oro, SIN límites diarios (mismo paquete varias
/// veces el mismo día y más de 240/día), reparto 95/5,
/// referidor una sola vez, pausa/dueño/tesorería.
/// Ejecutar: forge test (en contracts/). SIN DESPLEGAR.
contract GhorzunGoldShopV2Test {
    Vm internal constant vm =
        Vm(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);

    address internal constant TREASURY =
        0x86b015FC8c706eb937Aa10Dc54ed2AcB79AfEE77;
    address internal constant BUYER = address(0xB0B);
    address internal constant BUYER2 = address(0xB0C);
    address internal constant REFERRER = address(0xFEF);

    GhorzunGoldShopV2 internal shop;

    function setUp() public {
        vm.warp(1_796_000_000);
        shop = new GhorzunGoldShopV2(TREASURY);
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
    }

    function testBuyWithoutReferrerPaysTreasuryAll() public {
        uint256 before = TREASURY.balance;
        vm.prank(BUYER);
        shop.buyGold{value: 0.1 ether}(0, address(0));
        _eq(TREASURY.balance - before, 0.1 ether, "100% a tesoreria");
        _eq(shop.totalGoldPurchased(BUYER), 20, "20 comprados en total");
        require(shop.canBuy(BUYER, 0), "sin limite: puede repetir");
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
        vm.prank(BUYER);
        shop.buyGold{value: 0.1 ether}(0, address(0));
        _eq(REFERRER.balance, 0.0275 ether + 0.005 ether, "5% otra vez");
    }

    function testSamePackageManyTimesSameDay() public {
        for (uint256 i = 0; i < 5; i++) {
            vm.prank(BUYER);
            shop.buyGold{value: 0.1 ether}(0, address(0));
        }
        _eq(shop.totalGoldPurchased(BUYER), 100, "5 x 20 el mismo dia");
    }

    function testMoreThan240SameDay() public {
        vm.prank(BUYER);
        shop.buyGold{value: 1.2 ether}(2, address(0)); // 240
        vm.prank(BUYER);
        shop.buyGold{value: 1.2 ether}(2, address(0)); // 480
        vm.prank(BUYER);
        shop.buyGold{value: 0.55 ether}(1, address(0)); // 590
        _eq(shop.totalGoldPurchased(BUYER), 590, "sin tope diario");
        require(shop.canBuy(BUYER, 2), "sigue pudiendo comprar");
    }

    function testWrongAmountReverts() public {
        vm.prank(BUYER);
        vm.expectRevert(
            abi.encodeWithSelector(
                GhorzunGoldShopV2.WrongAmount.selector,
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
                GhorzunGoldShopV2.BadPackage.selector,
                uint8(3)
            )
        );
        shop.buyGold{value: 3.25 ether}(3, address(0));
    }

    function testReferrerOnceAndNotSelf() public {
        shop.setReferrer(BUYER, REFERRER);
        vm.expectRevert(
            abi.encodeWithSelector(
                GhorzunGoldShopV2.ReferrerAlreadySet.selector
            )
        );
        shop.setReferrer(BUYER, BUYER2);
        vm.expectRevert(
            abi.encodeWithSelector(GhorzunGoldShopV2.BadReferrer.selector)
        );
        shop.setReferrer(BUYER2, BUYER2);
    }

    function testPauseAndOwnerOnly() public {
        shop.setPaused(true);
        require(!shop.canBuy(BUYER, 0), "pausado: no se puede");
        vm.prank(BUYER);
        vm.expectRevert(
            abi.encodeWithSelector(GhorzunGoldShopV2.ShopPaused.selector)
        );
        shop.buyGold{value: 0.1 ether}(0, address(0));
        shop.setPaused(false);
        vm.prank(BUYER);
        vm.expectRevert(
            abi.encodeWithSelector(GhorzunGoldShopV2.NotOwner.selector)
        );
        shop.setPaused(true);
        vm.prank(BUYER);
        shop.buyGold{value: 0.1 ether}(0, address(0));
        _eq(shop.totalGoldPurchased(BUYER), 20, "compra tras despausar");
    }

    function testSetTreasuryAndTransferOwnership() public {
        address newTreasury = address(0x7EA5);
        // run-9: setTreasury propone; rige tras timelock 2d.
        shop.setTreasury(newTreasury);
        require(shop.treasury() != newTreasury, "tesoreria aun no rige");
        vm.warp(block.timestamp + 2 days);
        shop.executeTreasury();
        vm.prank(BUYER);
        shop.buyGold{value: 0.1 ether}(0, address(0));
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
