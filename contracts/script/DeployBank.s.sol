// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {GhorzunBank} from "../src/GhorzunBank.sol";

/// Cheatcodes mínimos de Foundry (sin forge-std).
interface VmBankDeploy {
    function envOr(string calldata name, address defaultValue)
        external
        returns (address);
    function envOr(string calldata name, uint256 defaultValue)
        external
        returns (uint256);
    function startBroadcast() external;
    function stopBroadcast() external;
    // deployCode: el script no incrusta el creation code del
    // Banco (run-9: script también bajo EIP-170).
    function deployCode(
        string calldata artifactPath,
        bytes calldata constructorArgs,
        uint256 value
    ) external returns (address);
}

/// Despliegue del contrato Banco (GhorzunBank, v0.223) en Base
/// Sepolia (84532): un solo saldo de oro en cadena custodiado
/// por el contrato (comprar/vender/gastar/ganar/consumo/
/// historial/migración), sin doble libro oro-en-juego /
/// GGOLD-en-wallet.
///
/// NO EJECUTAR sin confirmación expresa del dueño con vista
/// previa: desplegar es una firma con su wallet. La activación
/// es actualización grande (0.232) y exige, en orden:
/// 1. Vista previa y confirmación expresa del dueño.
/// 2. Pausar compra/venta en la economía V7 (setPaused +
///    setSellPaused) ANTES de leer ningún saldo (run-9).
/// 3. Leer el snapshot de saldos ya pausada y desplegar con
///    este script sembrando liquidez real (SEED_WEI > 0) y
///    reservas de precio heredadas de la V7
///    (PRICING_RESERVE_ETH_WEI / PRICING_RESERVE_GOLD_WEI).
/// 4. Registrar el snapshot de oro en juego de cada jugador
///    (proposeMigrationRegistration + timelock 2d +
///    executeMigrationRegistration en pausa total, ventana MIGRATION_WINDOW_DAYS,
///    cap MIGRATION_SNAPSHOT_CAP_GOLD).
/// 5. Pegar la dirección en cliente (gold-config.ts
///    bankAddress + bankActive), servidor (api/gold.js
///    bankAddress + bankActive) y docs/constants, regenerar la
///    web y redesplegar. El GGOLD en wallet se migra con
///    approve + migrateWalletGold (queda bloqueado en el Banco).
///
/// Roles por defecto (verificados en la V7 activa): tesorería y
/// operator separados del owner que despliega; fundador el de
/// siempre. Sobrescribibles por entorno.
contract DeployBank {
    VmBankDeploy internal constant vm =
        VmBankDeploy(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);

    /// GGOLD actual en wallet (v0.221): se entrega y bloquea al
    /// migrar al Banco.
    address internal constant DEFAULT_WALLET_GOLD_TOKEN =
        0x034E33c0b7C9f453fF6ca4Bf3d0D30099b47e7dF;
    address internal constant DEFAULT_TREASURY =
        0x07084Fdd2C98C5EE8acB436A7f2e15442283310a;
    address internal constant DEFAULT_FOUNDER =
        0xF7cEA54A46E59bDDBDEC4E915a0F2ED0082a2924;
    address internal constant DEFAULT_OPERATOR =
        0x0e9BE1FF04437c9E4413453c9B3658c0aD8176Cb;

    function run() external returns (GhorzunBank bank) {
        address walletGoldToken =
            vm.envOr("WALLET_GOLD_TOKEN", DEFAULT_WALLET_GOLD_TOKEN);
        address treasury = vm.envOr("TREASURY", DEFAULT_TREASURY);
        address founder = vm.envOr("FOUNDER", DEFAULT_FOUNDER);
        address operator = vm.envOr("OPERATOR", DEFAULT_OPERATOR);
        uint256 seedWei = vm.envOr("SEED_WEI", uint256(0));
        // Reservas heredadas de la V7 al crear el Banco
        // (502,718 ETH virtuales / 98.691 oro, spot 0,00509):
        // refrescarlas de la cadena en la vista previa.
        uint256 pricingReserveEth =
            vm.envOr("PRICING_RESERVE_ETH_WEI", uint256(0));
        uint256 pricingReserveGold =
            vm.envOr("PRICING_RESERVE_GOLD_WEI", uint256(0));
        uint256 snapshotCapGold =
            vm.envOr("MIGRATION_SNAPSHOT_CAP_GOLD", uint256(10_000 ether));
        uint256 windowDays = vm.envOr("MIGRATION_WINDOW_DAYS", uint256(90));
        require(pricingReserveEth > 0 && pricingReserveGold > 0,
            "pricing reserves required from env (read live from V1)");
        // run-14: banda del ancla 0,001-0,025 ETH/oro
        // (esperado ~0,005) ANTES de firmar nada: un error
        // de unidades en el env (spot 0, paquete 240 por
        // 1-2 wei) aborta sin desplegar. Topes primero:
        // ningun producto desborda.
        require(pricingReserveEth <= 1_000_000 ether
            && pricingReserveGold <= 10_000_000 ether,
            "pricing anchor too big (units?)");
        require(pricingReserveEth * 1_000 >= pricingReserveGold
            && pricingReserveEth * 40 <= pricingReserveGold,
            "pricing anchor spot out of band 0.001-0.025 (units?)");
        // run-9 ORDEN OBLIGATORIO: 1) pausar el Banco/
        // economía anterior (setPaused + setSellPaused),
        // 2) leer el snapshot DESPUÉS de pausar (nunca antes:
        // saldos vendidos/gastados tras la lectura se
        // reclamarían dos veces), 3) desplegar sembrando,
        // 4) registrar el snapshot en pausa total,
        // 5) post-checks, 6) despausar el nuevo al final.
        {
            address[4] memory a = [walletGoldToken, treasury, founder, operator];
            for (uint256 i = 0; i < 4; i++) {
                require(a[i] != address(0), "zero address in config");
                for (uint256 j = i + 1; j < 4; j++)
                    require(a[i] != a[j], "config addresses must be distinct");
            }
        }
        require(walletGoldToken.code.length > 0, "wallet gold has no code");
        require(seedWei > 0, "SEED_WEI required > 0");
        require(block.chainid == 84532, "only Base Sepolia 84532");
        vm.startBroadcast();
        bank = GhorzunBank(payable(vm.deployCode(
            "GhorzunBank.sol:GhorzunBank",
            abi.encode(
                walletGoldToken,
                treasury,
                founder,
                operator,
                pricingReserveEth,
                pricingReserveGold,
                snapshotCapGold,
                windowDays * 1 days
            ),
            seedWei
        )));
        require(address(bank).code.length > 0, "bank has no code");
        require(bank.paused() && bank.sellPaused(), "bank must be born paused");
        require(bank.treasuryWallet() == treasury, "treasury mismatch");
        require(bank.founderWallet() == founder, "founder mismatch");
        require(bank.operator() == operator, "operator mismatch");
        // run-12: ningun rol es el propio banco.
        require(bank.owner() != address(bank)
            && treasury != address(bank)
            && founder != address(bank)
            && operator != address(bank), "role is bank");
        require(address(bank.walletGoldToken()) == walletGoldToken,
            "wallet gold mismatch");
        require(bank.availableLiquidityWei() >= seedWei, "seed missing");
        // run-14 post-check: spot real en banda, no cero.
        require(bank.spotPriceWei() >= 0.001 ether
            && bank.spotPriceWei() <= 0.025 ether,
            "spot price out of band");
        vm.stopBroadcast();
    }
}
