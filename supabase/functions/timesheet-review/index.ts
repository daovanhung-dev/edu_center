import { requireCaller } from "../_shared/auth.ts";
import { createTimesheetReviewHandler } from "./handler.ts";
import { createTimesheetReviewStore } from "./store.ts";

let store: ReturnType<typeof createTimesheetReviewStore> | null = null;

Deno.serve(createTimesheetReviewHandler({
  getCaller: requireCaller,
  getStore: () => {
    if (!store) store = createTimesheetReviewStore();
    return store;
  },
}));
