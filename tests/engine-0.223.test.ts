// Regresiones v0.223 (contrato Banco listo, sin desplegar):
// pestañas Comprar/Vender/Historial, aviso de pendiente,
// config dormida y anuncio exacto. El contrato se prueba en
// contracts/test/GhorzunBank.t.sol (Forge 18/18).
// Uso: bun tests/engine-0.223.test.ts
import { GAME_VERSION } from "../../ts-spaces/orc-shelter/client/src/game/version";
import { t } from "../../ts-spaces/orc-shelter/client/src/game/i18n";
import {
  BANK_SELECTORS, BANK_SPEND_CATEGORY, GOLD_PURCHASE_CONFIG,
  bankSpendCalldata, goldToWei,
} from "../../ts-spaces/orc-shelter/client/src/game/gold-config";
import { GOLD_BANK } from "../../ts-spaces/orc-shelter/client/src/game/economy";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error("FAIL: " + msg);
}

assert(GAME_VERSION === "0.223", "versión 0.223");
// Banco UI: Comprar / Vender / Historial (EN Buy/Sell/History).
assert(t("es", "bankTabDeposit") === "COMPRAR", "pestaña COMPRAR");
assert(t("es", "bankTabWithdraw") === "VENDER", "pestaña VENDER");
assert(t("es", "bankTabHistory") === "HISTORIAL", "pestaña HISTORIAL");
assert(t("en", "bankTabDeposit") === "BUY", "BUY tab");
assert(t("en", "bankTabWithdraw") === "SELL", "SELL tab");
assert(t("en", "bankTabHistory") === "HISTORY", "HISTORY tab");
// Historial: compra, venta, gasto, consumo y ganancia.
assert(t("es", "bankTxCompra") === "Compra", "historial compra");
assert(t("es", "bankTxRetiro") === "Venta", "historial venta");
assert(t("es", "bankTxConsumo") === "Consumo", "historial consumo");
assert(t("es", "bankTxGanancia") === "Oro ganado", "historial ganancia");
assert(t("en", "bankTxCompra") === "Purchase", "history purchase");
assert(t("en", "bankTxRetiro") === "Sale", "history sale");
// Aviso honesto: listo pero pendiente de despliegue.
assert(t("es", "bankPendingTitle") === "CONTRATO BANCO LISTO", "aviso título");
assert(
  t("es", "bankPendingBody").includes("pendiente de despliegue") &&
    t("es", "bankPendingBody").includes("Un solo saldo de oro en cadena"),
  "aviso cuerpo ES",
);
assert(
  t("en", "bankPendingBody").includes("pending deployment"),
  "pending notice EN",
);
// Dormido: sin desplegar, sin dirección, no activo.
assert(GOLD_PURCHASE_CONFIG.bankDeployed === false, "banco sin desplegar");
assert(GOLD_PURCHASE_CONFIG.bankActive === false, "banco no activo");
assert(GOLD_PURCHASE_CONFIG.bankAddress === "", "sin dirección inventada");
assert(GOLD_BANK.deployed === false && GOLD_BANK.active === false, "GOLD_BANK dormido");
assert(GOLD_BANK.sellDailyCapGold === 240, "tope venta jugador");
assert(GOLD_BANK.sellDailyCapGlobalGold === 240, "tope venta global");
assert(GOLD_BANK.smelteryClaimMinGold === 1, "claim fundición desde 1");
assert(GOLD_BANK.smelteryDailyCapGold === 12, "fundición 12/día");
assert(GOLD_BANK.earnedDailyCapGold === 15, "ganado 15/día");
assert(GOLD_BANK.earnedDailyCapGlobalGold === 500, "ganado 500 global");
assert(GOLD_BANK.maxItemsPerSpend === 5, "5 ítems por firma");
assert(GOLD_BANK.historyPageSize === 10, "historial 10/página");
// Selectores exactos del contrato compilado (cast sig).
assert(BANK_SELECTORS.spendGold === "0x90bcfb57", "selector spendGold");
assert(BANK_SELECTORS.goldBalanceOf === "0x864ca300", "selector goldBalanceOf");
assert(BANK_SELECTORS.migrateWalletGold === "0x1609af06", "selector migrateWalletGold");
assert(
  bankSpendCalldata(goldToWei(4), BANK_SPEND_CATEGORY.item, 2, "ab".repeat(32))
    .startsWith("0x90bcfb57"),
  "calldata spendGold",
);
console.log("OK engine-0.223.test.ts: contrato Banco listo sin desplegar, Comprar/Vender/Historial y config dormida");
