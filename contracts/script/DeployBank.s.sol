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
/// 2. Desplegar con este script sembrando liquidez real
///    (SEED_WEI) y reservas de precio heredadas de la V7
///    (PRICING_RESERVE_ETH_WEI / PRICING_RESERVE_GOLD_WEI).
/// 3. Pausar compra/venta en la economía V7.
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
        require(block.chainid == 84532, "only Base Sepolia 84532");
        vm.startBroadcast();
        bank = new GhorzunBank{value: seedWei}(
            walletGoldToken,
            treasury,
            founder,
            operator,
            pricingReserveEth,
            pricingReserveGold,
            snapshotCapGold,
            windowDays * 1 days
        );
        vm.stopBroadcast();
    }
}
