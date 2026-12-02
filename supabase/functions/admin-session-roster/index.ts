import { requireCaller } from "../_shared/auth.ts";
import { createSessionRosterHandler } from "./handler.ts";
import { createSessionRosterStore } from "./store.ts";

let store: ReturnType<typeof createSessionRosterStore> | null = null;

Deno.serve(createSessionRosterHandler({
  getCaller: requireCaller,
  getStore: () => {
    if (!store) store = createSessionRosterStore();
    return store;
  },
}));
