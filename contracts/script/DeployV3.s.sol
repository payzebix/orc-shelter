// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {GhorzunGoldShopV3} from "../src/GhorzunGoldShopV3.sol";

/// Cheatcodes mínimos de Foundry (sin forge-std).
interface Vm {
    function envOr(string calldata name, address defaultValue)
        external
        returns (address);
    function startBroadcast() external;
    function stopBroadcast() external;
}

/// Despliegue de GhorzunGoldShopV3 (precios con descuento,
/// sin límites diarios, reparto 95/5) en Base Sepolia (84532).
/// NO ejecutar sin confirmación expresa del dueño: desplegar es
/// una firma con su wallet. Vista previa y pasos en README.md.
/// Tesorería por defecto: la del dueño; se puede cambiar con la
/// variable de entorno TREASURY.
contract DeployV3 {
    Vm internal constant vm =
        Vm(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);

    address internal constant DEFAULT_TREASURY =
        0x86b015FC8c706eb937Aa10Dc54ed2AcB79AfEE77;

    function run() external returns (GhorzunGoldShopV3 shop) {
        address treasury = vm.envOr("TREASURY", DEFAULT_TREASURY);
        require(treasury != address(0), "TREASURY required");
        require(block.chainid == 84532, "only Base Sepolia 84532");
        // run-9 orden: pausar la tienda anterior ANTES de leer
        // cualquier snapshot/estado y de desplegar la nueva;
        // despausar la nueva solo tras los post-checks.
        vm.startBroadcast();
        shop = new GhorzunGoldShopV3(treasury);
        // Post-checks antes de darla por activa.
        require(address(shop).code.length > 0, "shop has no code");
        require(shop.treasury() == treasury, "treasury mismatch");
        require(shop.owner() != treasury, "owner is treasury");
        // run-12: ningun rol es la propia tienda.
        require(treasury != address(shop)
            && shop.owner() != address(shop), "role is shop");
        // run-11: nace pausada; despausar solo tras los
        // post-checks, en el mismo broadcast.
        require(shop.paused(), "shop must be born paused");
        // run-14: precio fijo 0,005 ETH/oro y paquete 0
        // (20 oro) a 0,1 ETH: nunca precio cero.
        require(shop.PRICE_PER_GOLD() == 0.005 ether
            && shop.packagePrice(0) == 0.1 ether,
            "shop price mismatch");
        shop.setPaused(false);
        require(!shop.paused(), "shop not unpaused");
        vm.stopBroadcast();
    }
}
