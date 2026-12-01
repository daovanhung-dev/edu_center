import { requireCaller } from "../_shared/auth.ts";
import { createTimesheetSubmitHandler } from "./handler.ts";
import { createTimesheetSubmitStore } from "./store.ts";

let store: ReturnType<typeof createTimesheetSubmitStore> | null = null;

Deno.serve(createTimesheetSubmitHandler({
  getCaller: requireCaller,
  getStore: () => {
    if (!store) store = createTimesheetSubmitStore();
    return store;
  },
}));
