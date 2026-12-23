// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {GhorzunGoldV5} from "../src/GhorzunGoldV5.sol";
import {GhorzunGoldEconomyV5} from "../src/GhorzunGoldEconomyV5.sol";

/// Cheatcodes mínimos de Foundry (sin forge-std).
interface Vm {
    function envOr(string calldata name, address defaultValue)
        external
        returns (address);
    function envOr(string calldata name, uint256 defaultValue)
        external
        returns (uint256);
    function startBroadcast() external;
    function stopBroadcast() external;
}

/// Despliegue de la economía corregida V5 (v0.183, auditoría
/// 2026-12-21) en Base Sepolia (84532): token con cap +
/// GhorzunGoldEconomyV5 (venta/redención, descuento de paquete
/// grande, timelocks, migración 1:1 acotada, cobertura real) y
/// setMinter una sola vez.
/// NO EJECUTAR sin confirmación expresa del dueño con vista
/// previa: desplegar es una firma con su wallet. Hasta entonces
/// el juego sigue en el prototipo V4 con la ruta insegura
/// cerrada en servidor.
/// Ancla de precio: 500 ETH / 100.000 oro = 0,005 ETH/oro.
/// SEED_WEI siembra liquidez real inicial (respaldo de ventas);
/// por defecto 0 (se puede sembrar después con seedLiquidity).
contract DeployV5 {
    Vm internal constant vm =
        Vm(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);

    address internal constant DEFAULT_TREASURY =
        0x86b015FC8c706eb937Aa10Dc54ed2AcB79AfEE77;
    address internal constant DEFAULT_FOUNDER =
        0xF7cEA54A46E59bDDBDEC4E915a0F2ED0082a2924;

    function run()
        external
        returns (GhorzunGoldV5 gold, GhorzunGoldEconomyV5 economy)
    {
        address treasury = vm.envOr("TREASURY", DEFAULT_TREASURY);
        address founder = vm.envOr("FOUNDER", DEFAULT_FOUNDER);
        uint256 seedWei = vm.envOr("SEED_WEI", uint256(0));
        require(block.chainid == 84532, "only Base Sepolia 84532");
        vm.startBroadcast();
        gold = new GhorzunGoldV5();
        economy = new GhorzunGoldEconomyV5{value: seedWei}(
            address(gold), treasury, founder, 500 ether, 100_000 ether
        );
        gold.setMinter(address(economy));
        vm.stopBroadcast();
    }
}
