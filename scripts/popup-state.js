import {settingsChanged} from "./settings.js";

const readRequest = {query: "get options"};

export function createPopupState({send, render, setBusy, showError}) {
  let current, failed;
  let busy = false, closed = false, refreshPending = false;

  async function run(request, passive = false) {
    if (closed) return;
    if (busy) {
      if (request.query === "get options") refreshPending = true;
      return;
    }
    busy = true;
    setBusy(true);
    if (!passive) {
      failed = undefined;
      showError("");
    }
    try {
      do {
        refreshPending = false;
        try {
          const response = await send(request);
          if (!response?.options || response.error) {
            throw new Error(response?.error || "Could not reach the extension.");
          }
          if (closed) return;
          if (!refreshPending) {
            current = response.options;
            render(current);
          }
          if (failed?.query === "get options") {
            failed = undefined;
            showError("");
          }
        } catch (error) {
          if (closed) return;
          if (!passive || !failed) {
            failed = request;
            showError(error.message || String(error), request);
          }
          if (current) render(current);
        }
        // An event during the request can make its response stale. Read once
        // more before re-enabling input, without replaying a completed write.
        request = readRequest;
        passive = true;
      } while (refreshPending && !closed);
    } finally {
      busy = false;
      if (!closed) setBusy(false);
    }
  }

  return {
    refresh: () => run(readRequest),
    set: request => run(request),
    retry: () => run(failed || readRequest),
    storageChanged(changes, area) {
      if (settingsChanged(changes, area)) return run(readRequest, true);
    },
    dispose() { closed = true; },
  };
}
