// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {GhorzunGoldShop} from "../src/GhorzunGoldShop.sol";

/// Cheatcodes mínimos de Foundry (sin forge-std).
interface Vm {
    function envOr(string calldata name, address defaultValue)
        external
        returns (address);
    function startBroadcast() external;
    function stopBroadcast() external;
}

/// Despliegue de GhorzunGoldShop en Base Sepolia (84532).
/// NO ejecutar sin confirmación expresa del dueño: desplegar es
/// una firma con su wallet. Vista previa y pasos en README.md.
/// Tesorería por defecto: la del dueño; se puede cambiar con la
/// variable de entorno TREASURY.
contract Deploy {
    Vm internal constant vm =
        Vm(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);

    address internal constant DEFAULT_TREASURY =
        0x86b015FC8c706eb937Aa10Dc54ed2AcB79AfEE77;

    function run() external returns (GhorzunGoldShop shop) {
        address treasury = vm.envOr("TREASURY", DEFAULT_TREASURY);
        require(block.chainid == 84532, "only Base Sepolia 84532");
        vm.startBroadcast();
        shop = new GhorzunGoldShop(treasury);
        vm.stopBroadcast();
    }
}
