import { requireCaller } from "../_shared/auth.ts";
import { createMonthlyFinanceHandler } from "./handler.ts";
import { createMonthlyFinanceStore } from "./store.ts";

let store: ReturnType<typeof createMonthlyFinanceStore> | null = null;

Deno.serve(createMonthlyFinanceHandler({
  getCaller: requireCaller,
  getStore: () => {
    if (!store) store = createMonthlyFinanceStore();
    return store;
  },
}));
