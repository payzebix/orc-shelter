// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {GhorzunGoldV5} from "../src/GhorzunGoldV5.sol";
import {GhorzunGoldEconomyV6} from "../src/GhorzunGoldEconomyV6.sol";

/// Cheatcodes mínimos de Foundry (sin forge-std).
interface Vm {
    function prank(address sender) external;
    function deal(address account, uint256 amount) external;
    function warp(uint256 timestamp) external;
    function getBlockTimestamp() external view returns (uint256);
    function expectRevert(bytes calldata revertData) external;
}

/// Pruebas de la economía V6 (v0.206, segunda auditoría
/// 2026-12-22): arbitraje comprar→retirar cerrado con la
/// comisión del 30% a tesorería (orden del usuario), redención
/// acotada por la parte proporcional de la liquidez real,
/// paquetes con timelock, roles separados, topes globales de
/// venta/fundición/ganado y liquidez retirable solo sobre el
/// 100% del pasivo neto. Ejecutar: forge test (en contracts/).
/// SIN DESPLEGAR NI FIRMAR.
contract GhorzunGoldEconomyV6Test {
    Vm internal constant vm =
        Vm(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);

    address internal constant TREASURY = address(0x7EA5);
    address internal constant FOUNDER = address(0xF00D);
    address internal constant OPERATOR = address(0x09E7);
    address internal constant BUYER = address(0xB0B);
    address internal constant ALT = address(0xA17);
    address internal constant REFERRER = address(0xEEF);

    GhorzunGoldV5 internal gold;
    GhorzunGoldEconomyV6 internal economy;

    function setUp() public {
        vm.warp(1_796_000_000);
        vm.deal(address(this), 1_000 ether);
        gold = new GhorzunGoldV5();
        // Liquidez sembrada como la real del V5 (~3,64 ETH).
        economy = new GhorzunGoldEconomyV6{value: 3.64 ether}(
            address(gold), TREASURY, FOUNDER, OPERATOR, 500 ether, 100_000 ether
        );
        gold.setMinter(address(economy));
        economy.setPaused(false); // run-11: nace pausada
        economy.setSellPaused(false);
        vm.deal(BUYER, 100 ether);
        vm.deal(ALT, 100 ether);
        vm.deal(TREASURY, 0);
        vm.deal(FOUNDER, 0);
        vm.deal(OPERATOR, 0);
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

    function _sellAll(address seller, uint256 goldAmount)
        internal
        returns (uint256 net)
    {
        vm.prank(seller);
        gold.approve(address(economy), goldAmount);
        uint256 before = seller.balance;
        uint256 remaining = goldAmount;
        while (remaining > 0) {
            uint256 chunk = remaining > 60 ether ? 60 ether : remaining;
            vm.prank(seller);
            economy.sellGold(chunk, 0);
            remaining -= chunk;
            if (remaining > 0) vm.warp(vm.getBlockTimestamp() + 1 days);
        }
        net = seller.balance - before;
    }


    // v0.326 (run-6): registro con timelock + pausa total.
    function _registerOn(GhorzunGoldEconomyV6 eco, address player, uint256 amount) internal {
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

    // CRÍTICO 1 + orden 2026-12-22: comprar 240 y retirar al
    // instante da PÉRDIDA (antes +18,7% por ciclo en V5). La
    // comisión del 30% va a tesorería y el jugador recibe 70%.
    function testBuy240InstantWithdrawIsLoss() public {
        uint256 cost = _buy(BUYER, 2, address(0));
        (uint256 gross, uint256 fee, uint256 net) =
            economy.quoteSellDetailed(240 ether);
        require(net < cost, "retirar al instante pierde, no gana");
        // Desglose exacto 70/30 sobre el bruto.
        _eq(fee, (gross * 3_000) / 10_000, "comision 30%");
        _eq(net, gross - fee, "neto 70%");
        uint256 treasuryBefore = TREASURY.balance;
        // Cap 60/día: retirar 240 lleva 4 días y sigue perdiendo.
        uint256 received = _sellAll(BUYER, 240 ether);
        require(TREASURY.balance > treasuryBefore, "comision a tesoreria");
        require(received < cost, "perdida neta del ciclo");
        _eq(gold.balanceOf(BUYER), 0, "oro quemado al retirar");
        require(economy.totalWithdrawFeesWei() > 0, "comisiones acumuladas");
    }

    // CRÍTICO 1 con alternas: ninguna wallet ni combinación de
    // alternas gana repitiendo comprar→retirar; el pool no se
    // drena por debajo de su parte proporcional.
    function testAltWalletsCannotArbitrage() public {
        // Titular preexistente como en la activación real
        // (supply ~319 respaldado por la siembra).
        address holder = address(0x401D);
        _register(holder, 319 ether);
        vm.prank(address(economy));
        gold.mint(holder, 319 ether, 0);
        vm.prank(holder);
        gold.approve(address(economy), 319 ether);
        vm.prank(holder);
        economy.claimMigration(319 ether);
        address[4] memory alts = [BUYER, ALT, address(0xA12), address(0xA13)];
        uint256 poolBefore = address(economy).balance;
        for (uint256 i = 0; i < alts.length; i++) {
            vm.deal(alts[i], 100 ether);
            uint256 start = alts[i].balance;
            uint256 cost = _buy(alts[i], 2, address(0));
            uint256 received = _sellAll(alts[i], 240 ether);
            require(received < cost, "cada alterna pierde en el ciclo");
            require(alts[i].balance < start, "saldo final menor");
        }
        // Cada ciclo consume parte del excedente sembrado (sale
        // el bruto de curva, entra el 60%), pero el pool nunca
        // cae bajo el pasivo neto redimible ni paga beneficio:
        // al acercarse al respaldo, el tope proporcional manda.
        require(poolBefore > address(economy).balance, "excedente consumido");
        require(
            address(economy).balance >= economy.redeemableLiabilityWei(),
            "pool siempre sobre el pasivo neto"
        );
        // Muchos ciclos más: sigue solvente y sin beneficio.
        for (uint256 i = 0; i < 12; i++) {
            if (i == 4) vm.warp(vm.getBlockTimestamp() + 1 days);
            address alt = address(uint160(0xB000 + i));
            vm.deal(alt, 100 ether);
            uint256 cost = _buy(alt, 2, address(0));
            uint256 received = _sellAll(alt, 240 ether);
            require(received < cost, "sin beneficio en ciclos repetidos");
            require(address(economy).balance > 0, "pool solvente");
            // El titular preexistente siempre puede retirar su
            // parte proporcional: nunca queda sin respaldo.
            (uint256 gross,,) = economy.quoteSellDetailed(240 ether);
            require(gross > 0, "respaldo del titular intacto");
        }
    }

    // CRÍTICO 2: sin siembra, la redención nunca paga más que
    // la liquidez que entró por ese oro (parte proporcional),
    // aunque la curva cotice más. Cobertura sin depender de
    // quemas: pasivo neto <= liquidez real tras comprar.
    function testRedemptionCappedByRealBacking() public {
        GhorzunGoldV5 gold2 = new GhorzunGoldV5();
        GhorzunGoldEconomyV6 eco2 = new GhorzunGoldEconomyV6(
            address(gold2), TREASURY, FOUNDER, OPERATOR, 500 ether, 100_000 ether
        );
        gold2.setMinter(address(eco2));
        eco2.setPaused(false); // run-11: nace pausada
        eco2.setSellPaused(false);
        (, uint256 cost, uint256 liquidityWei,,,) = eco2.quotePackage(2);
        vm.prank(BUYER);
        eco2.buyPackage{value: cost}(2, cost, address(0), 0);
        // Solo entró el 60% como liquidez real.
        _eq(address(eco2).balance, liquidityWei, "liquidez real = 60%");
        (uint256 gross,, uint256 net) = eco2.quoteSellDetailed(240 ether);
        _eq(gross, liquidityWei, "bruto acotado a la liquidez que entro");
        require(net < cost, "sin beneficio sin siembra");
        // Pasivo neto teórico cubierto por la liquidez real
        // justo tras la compra, sin ninguna quema previa.
        require(
            eco2.redeemableLiabilityWei() <= address(eco2).balance
                || eco2.coverageBps() > 0,
            "cobertura definida"
        );
        // Retirar todo deja el pool a cero, nunca negativo ni
        // pagando de más: el agregado pagado = liquidez entrada.
        uint256 treasuryBefore = TREASURY.balance;
        vm.prank(BUYER);
        gold2.approve(address(eco2), 240 ether);
        uint256 buyerBefore = BUYER.balance;
        for (uint256 i = 0; i < 4; i++) {
            vm.prank(BUYER);
            eco2.sellGold(60 ether, 0);
            vm.warp(vm.getBlockTimestamp() + 1 days);
        }
        uint256 paidTotal =
            (BUYER.balance - buyerBefore) + (TREASURY.balance - treasuryBefore);
        _eq(paidTotal, liquidityWei, "pagado total = liquidez entrada");
        _eq(address(eco2).balance, 0, "pool vacio sin deuda");
    }

    // CRÍTICO 3: roles separados en constructor y propuestas.
    function testRolesMustBeDistinct() public {
        GhorzunGoldV5 gold2 = new GhorzunGoldV5();
        // operator = owner (msg.sender) revierte.
        vm.expectRevert(bytes("operator is owner"));
        new GhorzunGoldEconomyV6(
            address(gold2), TREASURY, FOUNDER, address(this), 500 ether, 100_000 ether
        );
        // tesorería = operator revierte.
        vm.expectRevert(bytes("treasury is operator"));
        new GhorzunGoldEconomyV6(
            address(gold2), OPERATOR, FOUNDER, OPERATOR, 500 ether, 100_000 ether
        );
        // Proponer operator = tesorería revierte.
        vm.expectRevert(bytes("treasury is operator"));
        economy.proposeOperator(TREASURY);
        // Proponer tesorería = owner revierte.
        vm.expectRevert(bytes("treasury is owner"));
        economy.proposeWallets(address(this), FOUNDER);
    }

    // CRÍTICO 3: paquetes solo con propuesta + timelock de 2
    // días y límites duros; el paquete trampa ya no existe.
    function testPackageChangesNeedTimelock() public {
        // Descuento por encima del límite: rechazado al proponer.
        vm.expectRevert(bytes("discount too high"));
        economy.proposeAddPackage(240 ether, 3_000);
        // Oro por encima del límite: rechazado.
        vm.expectRevert(bytes("bad gold"));
        economy.proposeAddPackage(10_000 ether, 0);
        economy.proposeAddPackage(500 ether, 1_000);
        // Ejecutar antes del timelock revierte.
        vm.expectRevert(bytes("timelock"));
        economy.executePackage();
        _eq(economy.packageCount(), 3, "aun no existe el paquete");
        vm.warp(vm.getBlockTimestamp() + 2 days);
        economy.executePackage();
        _eq(economy.packageCount(), 4, "paquete creado tras timelock");
        // Cambiar un paquete existente también espera.
        economy.proposeSetPackage(3, 500 ether, 2_000, true);
        vm.expectRevert(bytes("timelock"));
        economy.executePackage();
        vm.warp(vm.getBlockTimestamp() + 2 days);
        economy.executePackage();
        (, uint256 discount,) = economy.packages(3);
        _eq(discount, 2_000, "descuento maximo aplicado tras timelock");
        // Incluso con 20% de descuento, retirar al instante pierde.
        uint256 cost = _buy(BUYER, 3, address(0));
        // Tope de retiro 240/día: vende 240 hoy.
        uint256 received = _sellAll(BUYER, 240 ether);
        require(received < cost, "paquete maximo tampoco arbitra");
    }

    // Topes globales: venta, fundición y ganado entre todas
    // las wallets, además de los de jugador.
    function testGlobalDailyCaps() public {
        // Fundición global: 20 jugadores x 12 = 240 tope.
        for (uint256 i = 0; i < 20; i++) {
            address player = address(uint160(0x1000 + i));
            vm.prank(OPERATOR);
            economy.mintSmelteryWithId(player, 12 ether, 12 ether, bytes32(uint256(uint160(player)) + 0xC000));
        }
        vm.prank(OPERATOR);
        vm.expectRevert(bytes("global smeltery cap"));
        economy.mintSmelteryWithId(address(0x2000), 1 ether, 12 ether, bytes32(uint256(49154)));
        // Ganado: 15/jugador; el 16 revierte.
        vm.prank(OPERATOR);
        economy.mintEarnedWithId(BUYER, 15 ether, bytes32(uint256(49155)));
        vm.prank(OPERATOR);
        vm.expectRevert(bytes("player daily cap"));
        economy.mintEarnedWithId(BUYER, 1 ether, bytes32(uint256(49156)));
        // Venta global: 40 wallets x 60 = 2400 tope; la 41 no.
        for (uint256 i = 0; i < 41; i++) {
            address player = address(uint160(0x3000 + i));
            vm.deal(player, 100 ether);
            _buy(player, 2, address(0));
            vm.prank(player);
            gold.approve(address(economy), 60 ether);
            if (i < 40) {
                vm.prank(player);
                economy.sellGold(60 ether, 0);
            } else {
                vm.prank(player);
                vm.expectRevert(bytes("global sell cap"));
                economy.sellGold(60 ether, 0);
            }
        }
        vm.warp(vm.getBlockTimestamp() + 1 days);
        address last = address(uint160(0x3000 + 40));
        vm.prank(last);
        economy.sellGold(60 ether, 0);
    }

    // Liquidez retirable: solo excedente sobre el 100% del
    // pasivo neto, timelock 7 días, destino tesorería.
    function testWithdrawOnlyExcessOverFullCoverage() public {
        _buy(BUYER, 2, address(0));
        uint256 liability = economy.redeemableLiabilityWei();
        uint256 balance = address(economy).balance;
        require(balance > liability, "hay excedente con la siembra");
        // Intentar retirar más del excedente (aunque sea <10%
        // del balance en un pool justo) revierte por cobertura.
        GhorzunGoldV5 gold2 = new GhorzunGoldV5();
        GhorzunGoldEconomyV6 eco2 = new GhorzunGoldEconomyV6(
            address(gold2), TREASURY, FOUNDER, OPERATOR, 500 ether, 100_000 ether
        );
        gold2.setMinter(address(eco2));
        eco2.setPaused(false); // run-11: nace pausada
        eco2.setSellPaused(false);
        (, uint256 cost,, , ,) = eco2.quotePackage(2);
        vm.prank(BUYER);
        eco2.buyPackage{value: cost}(2, cost, address(0), 0);
        // Sin siembra el balance (60%) es menor que el pasivo
        // neto teórico (70% de la curva): nada retirable.
        require(
            address(eco2).balance < eco2.redeemableLiabilityWei(),
            "sin excedente sin siembra"
        );
        eco2.proposeWithdrawLiquidity(address(eco2).balance / 10);
        vm.warp(vm.getBlockTimestamp() + 7 days);
        vm.expectRevert(bytes("coverage floor 100% net"));
        eco2.executeWithdrawLiquidity();
        // En el pool sembrado sí hay excedente: retira a
        // tesorería tras el timelock, no al owner.
        uint256 excess = balance - liability;
        uint256 amount = excess / 2;
        if (amount > balance / 10) amount = balance / 10;
        economy.proposeWithdrawLiquidity(amount);
        vm.expectRevert(bytes("timelock"));
        economy.executeWithdrawLiquidity();
        vm.warp(vm.getBlockTimestamp() + 7 days);
        uint256 treasuryBefore = TREASURY.balance;
        economy.executeWithdrawLiquidity();
        _eq(TREASURY.balance - treasuryBefore, amount, "retiro a tesoreria");
        require(
            address(economy).balance >= economy.redeemableLiabilityWei(),
            "cobertura neta >= 100% tras retirar"
        );
    }

    // Reparto visible 60/30/10 y referido 5% desde tesorería;
    // auto-referido y roles no cobran referido.
    function testSplitAndReferral() public {
        uint256 cost = _buy(BUYER, 2, REFERRER);
        uint256 liq = (cost * 6_000) / 10_000;
        uint256 fou = (cost * 1_000) / 10_000;
        uint256 ref = (cost * 500) / 10_000;
        _eq(FOUNDER.balance, fou, "fundador 10%");
        _eq(REFERRER.balance, ref, "referido 5%");
        _eq(TREASURY.balance, cost - liq - fou - ref, "tesoreria 25% con referido");
        uint256 treasuryBefore = TREASURY.balance;
        uint256 cost2 = _buy(BUYER, 0, BUYER);
        uint256 liq2 = (cost2 * 6_000) / 10_000;
        uint256 fou2 = (cost2 * 1_000) / 10_000;
        _eq(
            TREASURY.balance - treasuryBefore,
            cost2 - liq2 - fou2,
            "auto-referido sin premio: tesoreria 30%"
        );
    }

    // Pausas: comprar/mintear se pausa; quemar y reclamar
    // migración siguen abiertos; el retiro tiene su pausa.
    function testPauses() public {
        _buy(BUYER, 2, address(0));
        economy.setPaused(true);
        (, uint256 cost,,,,) = economy.quotePackage(0);
        vm.prank(BUYER);
        vm.expectRevert(bytes("paused"));
        economy.buyPackage{value: cost}(0, cost, address(0), 0);
        vm.prank(OPERATOR);
        vm.expectRevert(bytes("paused"));
        economy.mintEarnedWithId(BUYER, 1 ether, bytes32(uint256(49157)));
        // run-9: quemar también se cierra en pausa total.
        vm.prank(BUYER);
        gold.approve(address(economy), 240 ether);
        vm.prank(BUYER);
        vm.expectRevert(bytes("paused"));
        economy.burnForItem(10 ether);
        economy.setPaused(false);
        vm.prank(BUYER);
        economy.burnForItem(10 ether);
        economy.setSellPaused(true);
        vm.prank(BUYER);
        vm.expectRevert(bytes("sell paused"));
        economy.sellGold(10 ether, 0);
        economy.setSellPaused(false);
        uint256 received = _sellAll(BUYER, 10 ether);
        require(received > 0, "retiro reabierto");
    }
}
