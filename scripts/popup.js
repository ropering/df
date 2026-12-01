import { createPopupState } from "./popup-state.js";

const activeButton = document.getElementById("active");
const statusLine = document.getElementById("status");
const retryButton = document.getElementById("retry");
const details = document.getElementById("options");
const fieldset = details.querySelector("fieldset");
const inputs = Array.from(fieldset.querySelectorAll("input"));

let current;
let clearAlert = false;
let restoreFocus;
let errorMessage = "";

const state = createPopupState({
  send: (message) => chrome.runtime.sendMessage(message),
  render(options) {
    if (!current && options.alert) {
      details.open = true;
      clearAlert = true;
    }
    current = options;
    activeButton.textContent = options.active ? "Disable" : "Enable";
    for (const input of inputs) {
      const values = input.hasAttribute("data-visibility") ? options.visibility : options;
      input.checked = values[input.name];
    }
  },
  setBusy(busy) {
    if (busy && (fieldset.contains(document.activeElement) || document.activeElement === activeButton)) {
      restoreFocus = document.activeElement;
    }
    activeButton.disabled = !current || busy;
    fieldset.disabled = !current || busy;
    if (!busy && !errorMessage) statusLine.textContent = "";
    if (!busy && restoreFocus) {
      if (document.activeElement === document.body) restoreFocus.focus({ preventScroll: true });
      restoreFocus = undefined;
    }
    if (!busy && clearAlert) {
      clearAlert = false;
      state.set({ query: "set alert", alert: false });
    }
  },
  showError(message, request) {
    errorMessage = "";
    if (message) {
      if (request?.query === "get options") {
        errorMessage = current ? "Could not refresh settings." : "Could not load settings.";
      } else {
        errorMessage = "Could not save changes.";
      }
    }
    statusLine.textContent = errorMessage || (current ? "" : "Loading settings…");
    retryButton.hidden = !errorMessage;
  },
});

document.getElementById("version").textContent = "v" + chrome.runtime.getManifest().version;
activeButton.addEventListener("click", () => state.set({ query: "set active", active: !current.active }));
fieldset.addEventListener("change", ({ target: input }) => {
  if (!inputs.includes(input)) return;
  const visibility = input.hasAttribute("data-visibility");
  const value = input.checked;
  input.checked = visibility ? current.visibility[input.name] : current[input.name];
  state.set(visibility
    ? { query: "set visibility", component: input.name, value }
    : { query: "set option", option: input.name, value });
});
retryButton.addEventListener("click", () => state.retry());
chrome.storage.onChanged.addListener(state.storageChanged);
window.addEventListener("pagehide", (event) => {
  if (!event.persisted) {
    chrome.storage.onChanged.removeListener(state.storageChanged);
    state.dispose();
  }
});
state.refresh();
