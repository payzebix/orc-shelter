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
    // deployCode: el script no incrusta el creation code de
    // la economía (run-9: script también bajo EIP-170).
    function deployCode(
        string calldata artifactPath,
        bytes calldata constructorArgs,
        uint256 value
    ) external returns (address);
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
/// SEED_WEI siembra liquidez real inicial (respaldo de
/// ventas) y es OBLIGATORIO > 0 (run-9).
/// Orden run-9: 1) pausar la economía anterior
/// (setPaused+setSellPaused), 2) leer el snapshot de saldos
/// DESPUÉS de pausar, 3) desplegar+sembrar, 4) registrar la
/// migración en pausa total, 5) post-checks, 6) despausar.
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
        // run-11: EconomyV5 nace operator=0; el operator se
        // propone en el broadcast (rige tras el timelock).
        address operator = vm.envOr("OPERATOR", address(0));
        require(operator != address(0), "OPERATOR env required");
        uint256 seedWei = vm.envOr("SEED_WEI", uint256(0));
        require(seedWei > 0, "SEED_WEI required > 0");
        require(treasury != address(0) && founder != address(0)
            && treasury != founder && operator != treasury
            && operator != founder, "roles must be distinct");
        require(block.chainid == 84532, "only Base Sepolia 84532");
        vm.startBroadcast();
        gold = new GhorzunGoldV5();
        economy = GhorzunGoldEconomyV5(payable(vm.deployCode(
            "GhorzunGoldEconomyV5.sol:GhorzunGoldEconomyV5",
            abi.encode(
                address(gold), treasury, founder,
                500 ether, 100_000 ether
            ),
            seedWei
        )));
        gold.setMinter(address(economy));
        require(address(economy).code.length > 0, "economy has no code");
        require(gold.minter() == address(economy), "minter not economy");
        require(economy.treasuryWallet() == treasury, "treasury mismatch");
        require(economy.founderWallet() == founder, "founder mismatch");
        // run-12: ningun rol (incl. operator pendiente)
        // es la propia economia.
        require(economy.owner() != address(economy)
            && treasury != address(economy)
            && founder != address(economy)
            && operator != address(economy), "role is economy");
        require(address(economy).balance >= seedWei, "seed missing");
        // run-10: nace pausada del todo; registrar la
        // migracion en pausa y abrir solo tras post-checks.
        require(economy.paused() && economy.sellPaused(),
            "economy must be born paused");
        // run-14: ancla hardcoded 500/100.000 -> spot
        // exacto 0,005 ETH/oro, nunca cero.
        require(economy.spotPriceWei() == 0.005 ether,
            "anchor spot mismatch");
        // run-11: proponer operator en el mismo broadcast y
        // verificar la propuesta registrada (aun no rige:
        // executeOperator tras el timelock de config).
        economy.proposeOperator(operator);
        (address pendingOp, uint256 pendingEta) =
            economy.pendingOperator();
        require(pendingOp == operator && pendingEta > block.timestamp,
            "operator proposal not registered");
        require(economy.operator() == address(0),
            "operator must not rule before timelock");
        vm.stopBroadcast();
    }
}
