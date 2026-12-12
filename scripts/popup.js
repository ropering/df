import { createPopupState } from "./popup-state.js";

const activeButton = document.getElementById("active");
const statusLine = document.getElementById("status");
const retryButton = document.getElementById("retry");
const stateBadge = document.getElementById("state-badge");
const stateHeading = document.getElementById("state-heading");
const stateNote = document.getElementById("state-note");
const details = document.getElementById("options");
const fieldset = details.querySelector("fieldset");
const inputs = Array.from(fieldset.querySelectorAll("input"));

const optionsStorageKey = "dfTube.popup.optionsOpen";

const optionNames = inputs.map((input) => ({
  name: input.name,
  visibility: input.hasAttribute("data-visibility"),
}));

if (globalThis.chrome?.tabs?.getCurrent) {
  chrome.tabs.getCurrent((tab) => {
    if (!chrome.runtime?.lastError && tab) {
      document.documentElement.setAttribute("data-fit-viewport", "");
    }
  });
} else {
  document.documentElement.setAttribute("data-fit-viewport", "");
}

try {
  const savedOpen = localStorage.getItem(optionsStorageKey);
  if (savedOpen === "false") details.open = false;
  else if (savedOpen === "true") details.open = true;
} catch {
  // Ignore storage access errors in restricted contexts.
}

details.addEventListener("toggle", () => {
  try {
    localStorage.setItem(optionsStorageKey, String(details.open));
  } catch {
    // Ignore storage access errors.
  }
});

let current;
let draft;
let clearAlert = false;
let errorMessage = "";

function cloneOptions(options) {
  return { ...options, visibility: { ...options.visibility } };
}

function countEnabledFilters(options) {
  let enabled = 0;
  for (const { name, visibility } of optionNames) {
    const source = visibility ? options.visibility : options;
    if (source[name]) enabled++;
  }
  return enabled;
}

function renderView(options) {
  const enabledCount = countEnabledFilters(options);
  document.body.dataset.active = String(options.active);

  activeButton.textContent = options.active ? "Pause Protection" : "Enable Protection";
  stateBadge.dataset.state = options.active ? "active" : "paused";
  stateBadge.textContent = options.active ? `Active · ${enabledCount} On` : "Paused";
  stateHeading.textContent = options.active ? "Distraction-free mode is active" : "Protection is paused";
  stateNote.textContent = options.active
    ? `${enabledCount} of ${optionNames.length} focus filters enabled on YouTube.`
    : "Toggles below are saved, but hidden elements remain visible until re-enabled.";

  for (const input of inputs) {
    const values = input.hasAttribute("data-visibility") ? options.visibility : options;
    input.checked = Boolean(values[input.name]);
  }
}

function setControlsReady(ready) {
  activeButton.disabled = !ready;
  fieldset.disabled = !ready;
}

const state = createPopupState({
  send: (message) => chrome.runtime.sendMessage(message),
  render(options) {
    if (!current && options.alert) {
      details.open = true;
      clearAlert = true;
    }
    current = options;
    draft = cloneOptions(options);
    renderView(options);
    setControlsReady(true);
  },
  setBusy(busy) {
    setControlsReady(Boolean(current));
    if (!busy && !errorMessage) statusLine.textContent = "";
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

activeButton.addEventListener("click", () => {
  if (!draft) return;
  const next = !draft.active;
  draft.active = next;
  renderView(draft);
  state.set({ query: "set active", active: next });
});

fieldset.addEventListener("change", ({ target: input }) => {
  if (!draft || !inputs.includes(input)) return;
  const visibility = input.hasAttribute("data-visibility");
  const value = input.checked;
  if (visibility) draft.visibility[input.name] = value;
  else draft[input.name] = value;
  renderView(draft);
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
