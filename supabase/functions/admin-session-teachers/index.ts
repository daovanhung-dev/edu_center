import { requireCaller } from "../_shared/auth.ts";
import { createSessionTeachersHandler } from "./handler.ts";
import { createSessionTeachersStore } from "./store.ts";

let store: ReturnType<typeof createSessionTeachersStore> | null = null;

Deno.serve(createSessionTeachersHandler({
  getCaller: requireCaller,
  getStore: () => {
    if (!store) store = createSessionTeachersStore();
    return store;
  },
}));
