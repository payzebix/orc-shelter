// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {GhorzunGoldV5} from "../src/GhorzunGoldV5.sol";
import {GhorzunBank} from "../src/GhorzunBank.sol";

interface VmBank {
    function prank(address sender) external;
    function deal(address account, uint256 amount) external;
    function warp(uint256 timestamp) external;
    function expectRevert(bytes calldata revertData) external;
}

/// Pruebas del contrato Banco (v0.223, diseño aprobado por el
/// usuario): un solo saldo en cadena, comprar/vender/gastar/
/// ganar/consumo/migración con eventos, topes y regresiones
/// de doble gasto. SIN DESPLEGAR NI FIRMAR.
contract GhorzunBankTest {
    VmBank internal constant vm =
        VmBank(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);

    address internal constant TREASURY = address(0x7EA5);
    address internal constant FOUNDER = address(0xF00D);
    address internal constant OPERATOR = address(0x09E7);
    address internal constant PLAYER = address(0xB0B);
    address internal constant ALT = address(0xA17);
    address internal constant REFERRER = address(0xEEF);

    GhorzunGoldV5 internal walletGold;
    GhorzunBank internal bank;

    function setUp() public {
        vm.warp(1_796_000_000);
        vm.deal(address(this), 1_000 ether);
        walletGold = new GhorzunGoldV5();
        // Snapshot cap 1.000, ventana 90 días, liquidez real 10.
        bank = new GhorzunBank{value: 10 ether}(
            address(walletGold), TREASURY, FOUNDER, OPERATOR,
            500 ether, 100_000 ether, 1_000 ether, 90 days
        );
        // GGOLD en wallet previo (esta test es minter solo para
        // fabricar el saldo anterior a la migración).
        walletGold.setMinter(address(this));
        walletGold.mint(PLAYER, 66.1 ether, 0);
        walletGold.mint(ALT, 500 ether, 0);
        bank.setPaused(false);
        bank.setSellPaused(false);
        vm.deal(PLAYER, 100 ether);
        vm.deal(ALT, 100 ether);
        vm.deal(TREASURY, 0);
        vm.deal(FOUNDER, 0);
        vm.deal(REFERRER, 0);
    }

    function _eq(uint256 a, uint256 b, string memory what) internal pure {
        require(a == b, what);
    }

    function _buy(address who, uint8 pkg) internal returns (uint256 cost) {
        (, cost,,,,) = bank.quotePackage(pkg);
        vm.prank(who);
        bank.buyPackage{value: cost}(pkg, cost, address(0), 0);
    }


    // v0.326 (run-6): registro de migración con timelock y
    // pausa total; el helper hace el flujo completo y reabre.
    function _register(address player, uint256 amount) internal {
        address[] memory players = new address[](1);
        uint256[] memory amounts = new uint256[](1);
        players[0] = player;
        amounts[0] = amount;
        _registerBatch(players, amounts);
    }

    function _registerBatch(address[] memory players, uint256[] memory amounts)
        internal
    {
        bank.setPaused(true);
        bank.setSellPaused(true);
        bank.proposeMigrationRegistration(players, amounts);
        vm.warp(block.timestamp + 2 days);
        bank.executeMigrationRegistration(players, amounts);
        bank.setPaused(false);
        bank.setSellPaused(false);
    }

    function _registerExpect(address player, uint256 amount, bytes memory err)
        internal
    {
        address[] memory players = new address[](1);
        uint256[] memory amounts = new uint256[](1);
        players[0] = player;
        amounts[0] = amount;
        bank.setPaused(true);
        bank.setSellPaused(true);
        bank.proposeMigrationRegistration(players, amounts);
        vm.warp(block.timestamp + 2 days);
        vm.expectRevert(err);
        bank.executeMigrationRegistration(players, amounts);
        bank.cancelMigrationRegistration();
        bank.setPaused(false);
        bank.setSellPaused(false);
    }

    // Comprar acredita al saldo único y reparte 60/30/10 exacto.
    function testBuyCreditsSingleBalanceAndSplits() public {
        (uint256 gold, uint256 cost, uint256 liq, uint256 tre, uint256 fou,) =
            bank.quotePackage(1);
        _eq(gold, 110 ether, "paquete 110");
        uint256 bankBefore = address(bank).balance;
        vm.prank(PLAYER);
        bank.buyPackage{value: cost}(1, cost, address(0), 0);
        _eq(bank.goldBalanceOf(PLAYER), 110 ether, "saldo unico 110");
        _eq(bank.totalGoldSupply(), 110 ether, "supply 110");
        _eq(address(bank).balance, bankBefore + liq, "60% liquidez en el Banco");
        _eq(TREASURY.balance, tre, "30% tesoreria");
        _eq(FOUNDER.balance, fou, "10% fundador");
        _eq(liq + tre + fou, cost, "reparto suma el coste");
        // Sin token en wallet: el oro vive en el Banco.
        _eq(walletGold.balanceOf(PLAYER), 66.1 ether, "wallet intacta");
    }

    // Referidor: 5% desde tesorería, nunca uno mismo ni roles.
    function testBuyReferralFromTreasury() public {
        vm.prank(OPERATOR);
        bank.registerReferral(PLAYER, REFERRER);
        (, uint256 cost,, uint256 tre,,) = bank.quotePackage(0);
        vm.prank(PLAYER);
        bank.buyPackage{value: cost}(0, cost, REFERRER, 0);
        uint256 referral = (cost * 500) / 10_000;
        _eq(REFERRER.balance, referral, "5% referidor");
        _eq(TREASURY.balance, tre - referral, "sale de tesoreria");
        (, uint256 cost2,,,,) = bank.quotePackage(0);
        vm.prank(PLAYER);
        bank.buyPackage{value: cost2}(0, cost2, PLAYER, 0);
        _eq(REFERRER.balance, referral, "auto-referido no paga");
    }

    // Precio movido / pago corto revierten sin acreditar.
    function testBuyPriceMovedAndUnderpaid() public {
        (, uint256 cost,,,,) = bank.quotePackage(0);
        vm.prank(PLAYER);
        vm.expectRevert(bytes("price moved"));
        bank.buyPackage{value: cost}(0, cost - 1, address(0), 0);
        vm.prank(PLAYER);
        vm.expectRevert(bytes("underpaid"));
        bank.buyPackage{value: cost - 1}(0, cost, address(0), 0);
        _eq(bank.goldBalanceOf(PLAYER), 0, "sin credito");
    }

    // Vender: debita el saldo, 30% tesorería, 70% neto, bruto
    // capado por parte proporcional y 50% de la curva.
    function testSellDebitsBalanceFeeAndCaps() public {
        _buy(PLAYER, 2);
        (uint256 gross, uint256 fee, uint256 net) =
            bank.quoteSellDetailed(60 ether);
        require(gross > 0 && net > 0, "cotiza positivo");
        _eq(fee, (gross * 3_000) / 10_000, "comision 30%");
        _eq(net, gross - fee, "neto 70%");
        uint256 curve = (bank.pricingReserveEth() * 60 ether)
            / (bank.pricingReserveGold() + 60 ether);
        require(gross <= curve / 2 + 1, "bruto <= 50% curva");
        uint256 proRata =
            (address(bank).balance * 60 ether) / bank.totalGoldSupply();
        require(gross <= proRata, "bruto <= parte proporcional");
        uint256 before = PLAYER.balance;
        uint256 treasuryBefore = TREASURY.balance;
        vm.prank(PLAYER);
        bank.sellGold(60 ether, net);
        _eq(bank.goldBalanceOf(PLAYER), 180 ether, "saldo debitado 60");
        _eq(bank.totalGoldSupply(), 180 ether, "supply quemado 60");
        _eq(PLAYER.balance, before + net, "recibe el neto");
        _eq(TREASURY.balance, treasuryBefore + fee, "tesoreria cobra 30%");
    }

    // Doble gasto: vender dos veces el mismo oro revierte; el
    // saldo es la única fuente y ya quedó a cero.
    function testSellTwiceSameGoldReverts() public {
        _buy(PLAYER, 0);
        vm.prank(PLAYER);
        bank.sellGold(20 ether, 0);
        vm.prank(PLAYER);
        vm.expectRevert(bytes("earned gold locked"));
        bank.sellGold(1 ether, 0);
    }

    // Wash comprar->vender pierde; roles no comercian.
    function testWashLosesAndRolesCannotTrade() public {
        (, uint256 cost,,,,) = bank.quotePackage(2);
        vm.deal(TREASURY, 10 ether);
        vm.prank(TREASURY);
        vm.expectRevert(bytes("role wallet cannot trade"));
        bank.buyPackage{value: cost}(2, cost, address(0), 0);
        uint256 before = PLAYER.balance;
        _buy(PLAYER, 2);
        vm.prank(PLAYER);
        bank.sellGold(60 ether, 0);
        require(PLAYER.balance < before, "wash pierde, no drena");
    }

    // Venta global 240/día entre alts; por jugador también.
    function testSellCapsPlayerAndGlobal() public {
        address[4] memory sellers =
            [PLAYER, ALT, address(0xA12), address(0xA13)];
        for (uint256 i = 0; i < 4; i++) {
            vm.deal(sellers[i], 100 ether);
            _buy(sellers[i], 2);
            vm.prank(sellers[i]);
            bank.sellGold(60 ether, 0);
            vm.prank(sellers[i]);
            vm.expectRevert(bytes("daily sell cap"));
            bank.sellGold(1 ether, 0);
        }
        address fifth = address(0xA14);
        vm.deal(fifth, 100 ether);
        _buy(fifth, 2);
        vm.prank(fifth);
        vm.expectRevert(bytes("global sell cap"));
        bank.sellGold(1 ether, 0);
        vm.warp(block.timestamp + 1 days);
        vm.prank(fifth);
        bank.sellGold(60 ether, 0);
    }

    // Gastar: tienda hasta 5 ítems/firma, mejora y premium
    // debitan y queman; más de 5 o sin saldo revierte.
    function testSpendCategoriesAndItemLimit() public {
        _buy(PLAYER, 1);
        vm.prank(PLAYER);
        bank.spendGold(10 ether, 0, 5, bytes32(uint256(1)));
        _eq(bank.goldBalanceOf(PLAYER), 100 ether, "tienda 5 items debita");
        vm.prank(PLAYER);
        vm.expectRevert(bytes("bad item count"));
        bank.spendGold(1 ether, 0, 6, bytes32(uint256(2)));
        vm.prank(PLAYER);
        bank.spendGold(40 ether, 1, 1, bytes32(uint256(3)));
        vm.prank(PLAYER);
        bank.spendGold(3 ether, 2, 1, bytes32(uint256(4)));
        _eq(bank.goldBalanceOf(PLAYER), 57 ether, "mejora+premium debitan");
        _eq(bank.totalGoldSupply(), 57 ether, "gasto quema supply");
        _eq(bank.totalGoldSpent(), 53 ether, "total gastado");
        vm.prank(PLAYER);
        vm.expectRevert(bytes("insufficient gold"));
        bank.spendGold(58 ether, 0, 1, bytes32(uint256(5)));
        vm.prank(PLAYER);
        vm.expectRevert(bytes("bad spend category"));
        bank.spendGold(1 ether, 3, 1, bytes32(uint256(6)));
        // Gastar lo ya gastado/vendido no crea oro (doble gasto).
        vm.prank(ALT);
        vm.expectRevert(bytes("insufficient gold"));
        bank.spendGold(1 ether, 0, 1, bytes32(uint256(7)));
    }

    // Ganar Fundición: claim desde 1, topes jugador/global,
    // solo operator, creditId idempotente (doble crédito no).
    function testCreditSmelteryCapsAndIdempotent() public {
        vm.prank(PLAYER);
        vm.expectRevert(bytes("not operator"));
        bank.creditSmeltery(PLAYER, 5 ether, 12 ether, bytes32(uint256(11)));
        vm.prank(OPERATOR);
        vm.expectRevert(bytes("below claim min"));
        bank.creditSmeltery(PLAYER, 0.5 ether, 12 ether, bytes32(uint256(12)));
        vm.prank(OPERATOR);
        bank.creditSmeltery(PLAYER, 12 ether, 12 ether, bytes32(uint256(13)));
        _eq(bank.goldBalanceOf(PLAYER), 12 ether, "fundicion acredita");
        // Repetir el mismo claim (reintento) revierte: no duplica.
        vm.prank(OPERATOR);
        vm.expectRevert(bytes("credit already used"));
        bank.creditSmeltery(PLAYER, 12 ether, 12 ether, bytes32(uint256(13)));
        _eq(bank.goldBalanceOf(PLAYER), 12 ether, "sin doble credito");
        vm.prank(OPERATOR);
        vm.expectRevert(bytes("daily cap"));
        bank.creditSmeltery(PLAYER, 1 ether, 12 ether, bytes32(uint256(14)));
        // Tope global 240 entre todos.
        for (uint256 i = 0; i < 19; i++) {
            address who = address(uint160(0x1000 + i));
            vm.prank(OPERATOR);
            bank.creditSmeltery(
                who, 12 ether, 12 ether, bytes32(uint256(100 + i))
            );
        }
        vm.prank(OPERATOR);
        vm.expectRevert(bytes("global smeltery cap"));
        bank.creditSmeltery(ALT, 1 ether, 12 ether, bytes32(uint256(200)));
    }

    // Ganar misiones/enemigos: 15/día jugador, 500 global,
    // mismo saldo vendible, creditId idempotente.
    function testCreditEarnedCapsAndSellable() public {
        vm.prank(OPERATOR);
        bank.creditEarned(PLAYER, 15 ether, bytes32(uint256(21)));
        _eq(bank.goldBalanceOf(PLAYER), 15 ether, "ganado acredita");
        vm.prank(OPERATOR);
        vm.expectRevert(bytes("player daily cap"));
        bank.creditEarned(PLAYER, 1 ether, bytes32(uint256(22)));
        vm.prank(OPERATOR);
        vm.expectRevert(bytes("credit already used"));
        bank.creditEarned(ALT, 1 ether, bytes32(uint256(21)));
        // El oro ganado se vende tras desbloqueo (nivel 15).
        bank.setSellUnlockAttestor(ALT);
        vm.warp(block.timestamp + 2 days + 1);
        bank.executeSellUnlockAttestor();
        vm.prank(ALT);
        bank.setEarnedSellUnlocked(PLAYER, true);
        bank.seedLiquidity{value: 5 ether}();
        uint256 before = PLAYER.balance;
        vm.prank(PLAYER);
        bank.sellGold(15 ether, 0);
        require(PLAYER.balance > before, "ganado vendible");
        // Global 500/día.
        for (uint256 i = 0; i < 33; i++) {
            address who = address(uint160(0x2000 + i));
            vm.prank(OPERATOR);
            bank.creditEarned(who, 15 ether, bytes32(uint256(300 + i)));
        }
        vm.prank(OPERATOR);
        vm.expectRevert(bytes("global daily cap"));
        bank.creditEarned(ALT, 6 ether, bytes32(uint256(400)));
    }

    // Consumo upkeep/robo: débito del operator con topes e
    // idempotencia; sin saldo o categoría mala revierte.
    function testDebitConsumptionCapsAndIdempotent() public {
        _buy(PLAYER, 1);
        vm.prank(PLAYER);
        vm.expectRevert(bytes("not operator"));
        bank.debitConsumption(PLAYER, 1 ether, 3, bytes32(uint256(31)));
        vm.prank(OPERATOR);
        bank.debitConsumption(PLAYER, 0.99 ether, 3, bytes32(uint256(32)));
        vm.prank(OPERATOR);
        bank.debitConsumption(PLAYER, 3 ether, 4, bytes32(uint256(33)));
        _eq(
            bank.goldBalanceOf(PLAYER), 110 ether - 3.99 ether,
            "consumo debita"
        );
        vm.prank(OPERATOR);
        vm.expectRevert(bytes("debit already used"));
        bank.debitConsumption(PLAYER, 0.99 ether, 3, bytes32(uint256(32)));
        vm.prank(OPERATOR);
        vm.expectRevert(bytes("bad consumption category"));
        bank.debitConsumption(PLAYER, 1 ether, 0, bytes32(uint256(34)));
        vm.prank(OPERATOR);
        vm.expectRevert(bytes("daily consumption cap"));
        bank.debitConsumption(PLAYER, 27 ether, 3, bytes32(uint256(35)));
        vm.prank(OPERATOR);
        vm.expectRevert(bytes("insufficient gold"));
        bank.debitConsumption(ALT, 1 ether, 3, bytes32(uint256(36)));
    }

    // Migración oro en juego: registro una vez (owner, ventana,
    // cap snapshot), reclamo una vez, segundo reclamo revierte.
    function testMigrationInGameClaimOnce() public {
        address[] memory one = new address[](1);
        uint256[] memory oneAmt = new uint256[](1);
        one[0] = PLAYER;
        oneAmt[0] = 16 ether;
        vm.prank(OPERATOR);
        vm.expectRevert(bytes("not owner"));
        bank.proposeMigrationRegistration(one, oneAmt);
        _register(PLAYER, 16 ether);
        _registerExpect(PLAYER, 16 ether, bytes("already registered"));
        vm.prank(PLAYER);
        uint256 claimed = bank.claimMigration();
        _eq(claimed, 16 ether, "reclama su oro en juego");
        _eq(bank.goldBalanceOf(PLAYER), 16 ether, "acreditado al saldo");
        vm.prank(PLAYER);
        vm.expectRevert(bytes("nothing to claim"));
        bank.claimMigration();
        _eq(bank.goldBalanceOf(PLAYER), 16 ether, "sin doble reclamo");
    }

    // Reducir el derecho antes de reclamar bloquea el resto;
    // cap de snapshot y ventana se respetan; lote atómico.
    function testMigrationReduceSnapshotWindowBatch() public {
        _register(PLAYER, 300 ether);
        // v0.326: reducción con topes por llamada/día e id.
        vm.prank(OPERATOR);
        vm.expectRevert(bytes("reduce cap"));
        bank.reduceMigrationEntitlement(
            PLAYER, 120 ether, keccak256("reduce-big")
        );
        vm.prank(OPERATOR);
        uint256 reduced = bank.reduceMigrationEntitlement(
            PLAYER, 25 ether, keccak256("reduce-1")
        );
        _eq(reduced, 25 ether, "reduce 25");
        vm.prank(PLAYER);
        _eq(bank.claimMigration(), 275 ether, "solo el resto");
        _registerExpect(ALT, 900 ether, bytes("migration snapshot cap"));
        address[] memory players = new address[](2);
        uint256[] memory amounts = new uint256[](2);
        players[0] = ALT;
        players[1] = REFERRER;
        amounts[0] = 100 ether;
        amounts[1] = 50 ether;
        _registerBatch(players, amounts);
        _eq(bank.migrationEntitlement(ALT), 100 ether, "lote registra");
        vm.warp(block.timestamp + 91 days);
        _registerExpect(
            address(0x1234), 1 ether, bytes("migration window closed")
        );
    }

    // Migración GGOLD wallet: sin entregar no hay crédito; con
    // approve el token queda bloqueado y se acredita 1:1; el
    // mismo GGOLD no se puede migrar ni vender dos veces.
    function testMigrateWalletGoldLocksToken() public {
        vm.prank(PLAYER);
        vm.expectRevert(bytes("allowance"));
        bank.migrateWalletGold(66.1 ether);
        _eq(bank.goldBalanceOf(PLAYER), 0, "sin entregar no acredita");
        vm.prank(PLAYER);
        walletGold.approve(address(bank), 66.1 ether);
        vm.prank(PLAYER);
        bank.migrateWalletGold(66.1 ether);
        _eq(bank.goldBalanceOf(PLAYER), 66.1 ether, "acredita 1:1");
        _eq(walletGold.balanceOf(PLAYER), 0, "wallet entregada");
        _eq(
            walletGold.balanceOf(address(bank)), 66.1 ether,
            "GGOLD bloqueado en el Banco"
        );
        vm.prank(PLAYER);
        vm.expectRevert(bytes("allowance"));
        bank.migrateWalletGold(1 ether);
        // Fuera de ventana ya no se migra wallet.
        vm.warp(block.timestamp + 91 days);
        vm.prank(ALT);
        walletGold.approve(address(bank), 10 ether);
        vm.prank(ALT);
        vm.expectRevert(bytes("migration window closed"));
        bank.migrateWalletGold(10 ether);
    }

    // Migración completa sin doble gasto: oro en juego +
    // GGOLD wallet suman una vez en el saldo único y vender
    // sale solo de ese saldo.
    function testMigrationCombinedSingleBalance() public {
        _register(PLAYER, 16 ether);
        vm.prank(PLAYER);
        bank.claimMigration();
        vm.prank(PLAYER);
        walletGold.approve(address(bank), 66.1 ether);
        vm.prank(PLAYER);
        bank.migrateWalletGold(66.1 ether);
        _eq(bank.goldBalanceOf(PLAYER), 66.1 ether, "presupuesto unico 66,1");
        _eq(bank.totalGoldSupply(), 66.1 ether, "supply unico");
        vm.prank(PLAYER);
        bank.spendGold(2.1 ether, 0, 1, bytes32(uint256(41)));
        _eq(bank.goldBalanceOf(PLAYER), 64 ether, "gasta del saldo unico");
    }

    // Pausas: comprar/ganar/migrar/gastar paran en pausa
    // total (run-8/9).
    function testPauses() public {
        _buy(PLAYER, 0);
        _register(ALT, 10 ether);
        bank.setPaused(true);
        (, uint256 cost,,,,) = bank.quotePackage(0);
        vm.prank(PLAYER);
        vm.expectRevert(bytes("paused"));
        bank.buyPackage{value: cost}(0, cost, address(0), 0);
        vm.prank(OPERATOR);
        vm.expectRevert(bytes("paused"));
        bank.creditEarned(PLAYER, 1 ether, bytes32(uint256(51)));
        vm.prank(ALT);
        vm.expectRevert(bytes("paused"));
        bank.claimMigration();
        vm.prank(PLAYER);
        vm.expectRevert(bytes("paused"));
        bank.spendGold(1 ether, 0, 1, bytes32(uint256(52)));
        bank.setPaused(false);
        bank.setSellPaused(true);
        vm.prank(PLAYER);
        vm.expectRevert(bytes("sell paused"));
        bank.sellGold(1 ether, 0);
    }

    // Config/paquetes con timelock y anti-arbitraje; liquidez
    // solo excedente con cobertura y timelock de 7 días.
    function testTimelocksAndAntiArbitrage() public {
        // Tiempos absolutos (v0.301, via_ir reutiliza
        // block.timestamp entre vm.warp en el test).
        uint256 t0 = 1_796_000_000;
        bank.proposeAddPackage(50 ether, 2000);
        vm.expectRevert(bytes("timelock"));
        bank.executePackage();
        vm.warp(t0 + 2 days);
        bank.executePackage();
        _eq(bank.packageCount(), 4, "paquete anadido tras timelock");
        // Paquete arbitrable (descuento enorme no cabe: máx 2000
        // bps y el chequeo coste > neto lo bloquea si la curva
        // se mueve); límites duros al proponer.
        vm.expectRevert(bytes("discount too high"));
        bank.proposeAddPackage(50 ether, 2001);
        vm.expectRevert(bytes("bad gold"));
        bank.proposeAddPackage(1001 ether, 0);
        bank.proposeSplit(7000, 2000, 1000);
        vm.expectRevert(bytes("timelock"));
        bank.executeSplit();
        vm.warp(t0 + 4 days);
        bank.executeSplit();
        _eq(bank.liquidityBps(), 7000, "split tras timelock");
        // Retirar liquidez: máx. 10% y solo excedente sobre el
        // 100% del pasivo neto (banco sin semilla: la liquidez
        // del paquete no cubre el neto teórico).
        GhorzunBank bare = new GhorzunBank(
            address(walletGold), TREASURY, FOUNDER, OPERATOR,
            500 ether, 100_000 ether, 1_000 ether, 90 days
        );
        bare.setPaused(false);
        bare.setSellPaused(false);
        (, uint256 bareCost,,,,) = bare.quotePackage(2);
        vm.prank(PLAYER);
        bare.buyPackage{value: bareCost}(2, bareCost, address(0), 0);
        bare.proposeWithdrawLiquidity(1 ether);
        vm.warp(t0 + 11 days);
        vm.expectRevert(bytes("over 10% of balance"));
        bare.executeWithdrawLiquidity();
        bare.proposeWithdrawLiquidity(0.05 ether);
        vm.warp(t0 + 18 days);
        vm.expectRevert(bytes("coverage floor 100% net"));
        bare.executeWithdrawLiquidity();
    }

    // Roles distintos en constructor y traspaso en dos pasos.
    function testDistinctRolesAndOwnership() public {
        vm.expectRevert(bytes("roles must be distinct"));
        new GhorzunBank(
            address(walletGold), TREASURY, FOUNDER, address(this),
            500 ether, 100_000 ether, 1_000 ether, 90 days
        );
        bank.transferOwnership(ALT);
        vm.prank(PLAYER);
        vm.expectRevert(bytes("not pending owner"));
        bank.acceptOwnership();
        vm.prank(ALT);
        bank.acceptOwnership();
        require(bank.owner() == ALT, "owner traspasado");
    }
}
