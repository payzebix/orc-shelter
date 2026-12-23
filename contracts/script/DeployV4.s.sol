// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {GhorzunGold} from "../src/GhorzunGold.sol";
import {GhorzunGoldEconomyV4} from "../src/GhorzunGoldEconomyV4.sol";

/// Cheatcodes mínimos de Foundry (sin forge-std).
interface Vm {
    function envOr(string calldata name, address defaultValue)
        external
        returns (address);
    function startBroadcast() external;
    function stopBroadcast() external;
}

/// Despliegue del prototipo de economía del oro (v0.172) en Base
/// Sepolia (84532): token GhorzunGold + GhorzunGoldEconomyV4
/// (pool oro/ETH, reparto 60% liquidez / 30% tesorería / 10%
/// fundador, mint en compra y Fundición, burn en ítems/mejoras)
/// y setMinter para autorizar la economía en el token.
/// NO ejecutar sin confirmación expresa del dueño: desplegar es
/// una firma con su wallet. Vista previa y pasos en README.md.
/// Tesorería y fundador por defecto: los del diseño 2026-12-21;
/// se pueden cambiar con TREASURY / FOUNDER.
contract DeployV4 {
    Vm internal constant vm =
        Vm(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);

    address internal constant DEFAULT_TREASURY =
        0x86b015FC8c706eb937Aa10Dc54ed2AcB79AfEE77;
    address internal constant DEFAULT_FOUNDER =
        0xF7cEA54A46E59bDDBDEC4E915a0F2ED0082a2924;

    function run()
        external
        returns (GhorzunGold gold, GhorzunGoldEconomyV4 economy)
    {
        address treasury = vm.envOr("TREASURY", DEFAULT_TREASURY);
        address founder = vm.envOr("FOUNDER", DEFAULT_FOUNDER);
        // v0.460 run-7: operator distinto obligatorio (env).
        address operator = vm.envOr("OPERATOR", address(0));
        require(operator != address(0), "OPERATOR env required");
        require(block.chainid == 84532, "only Base Sepolia 84532");
        vm.startBroadcast();
        gold = new GhorzunGold();
        economy = new GhorzunGoldEconomyV4(address(gold), treasury, founder, operator);
        gold.setMinter(address(economy));
        vm.stopBroadcast();
    }
}
