const readRequest = {query: "get options"};

export function createPopupState({send, render, setBusy, showError}) {
  let current, failed, busy = false, closed = false;

  async function run(request) {
    if (closed || busy) return;
    busy = true;
    setBusy(true);
    showError("");
    try {
      const response = await send(request);
      if (!response?.options || response.error) {
        throw new Error(response?.error || "Could not reach the extension.");
      }
      if (!closed) {
        failed = undefined;
        current = response.options;
        render(current);
      }
    } catch (error) {
      if (!closed) {
        failed = request;
        if (current) render(current);
        showError(error.message || String(error));
      }
    } finally {
      busy = false;
      if (!closed) setBusy(false);
    }
  }

  return {
    refresh: () => run(readRequest),
    set: run,
    retry: () => run(failed || readRequest),
    dispose() { closed = true; },
  };
}
