import { useEffect } from "react";
import { getSyncState, subscribeSync } from "./sync.js";

/** Re-query a screen's local data after the encrypted remote snapshot is applied. */
export function useSyncRefresh(refresh: () => void | Promise<unknown>): void {
  useEffect(() => {
    let syncWasActive = getSyncState().status === "syncing";
    return subscribeSync((state) => {
      if (state.status === "syncing") {
        syncWasActive = true;
        return;
      }
      if (state.status === "idle" && syncWasActive) {
        syncWasActive = false;
        void Promise.resolve(refresh()).catch(() => window.dispatchEvent(new Event("ne0:app-error")));
      }
    });
  }, [refresh]);
}
