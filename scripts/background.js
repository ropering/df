import { createSettings, isSettingsRequest, legacyKey, optionPrefix, settingsChanged } from "./settings.js";

const settings = createSettings(chrome.storage.sync);
const iconKeys = [legacyKey, optionPrefix + "active", optionPrefix + "alert"];
let displayedIcon;

async function updateIcon({ active, alert }) {
  const state = alert ? "alert" : active ? "active" : "inactive";
  if (state === displayedIcon) return;
  displayedIcon = state;
  try {
    await chrome.action.setIcon({ path: chrome.runtime.getURL(`images/df_youtube_icon_${state}_32.png`) });
  } catch (error) {
    if (displayedIcon === state) displayedIcon = undefined;
    throw error;
  }
}

function refreshIcon() {
  settings.request({ query: "get options" }).then(updateIcon).catch(console.error);
}

chrome.runtime.onMessage.addListener((request, _sender, respond) => {
  if (!isSettingsRequest(request)) return;
  settings.request(request).then(
    options => {
      updateIcon(options).catch(console.error);
      respond({ options });
    },
    error => respond({ error: error.message || String(error) }),
  );
  return true;
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (!settingsChanged(changes, area)) return;
  settings.invalidate();
  if (iconKeys.some(key => Object.hasOwn(changes, key))) refreshIcon();
});

refreshIcon();
