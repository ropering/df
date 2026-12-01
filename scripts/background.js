import { createSettings, isSettingsRequest, settingsChanged } from "./settings.js";

const settings = createSettings(chrome.storage.sync);
const getOptions = () => settings.request({ query: "get options" });
let iconState;

function updateIcon(options) {
  const state = options.alert ? "alert" : options.active ? "active" : "inactive";
  if (state !== iconState) {
    iconState = state;
    chrome.action.setIcon({path: chrome.runtime.getURL(`images/df_youtube_icon_${state}_32.png`)});
  }
}

function sendToTab(tabId, message) {
  if (tabId > 0) {
    chrome.tabs.sendMessage(tabId, message, () => {
      // Tabs without a YouTube content script have no receiver.
      void chrome.runtime.lastError;
    });
  }
}

chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.url !== undefined) {
    getOptions().then(options => sendToTab(tabId, {query: "page updated", options, url: change.url})).catch(console.error);
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (!settingsChanged(changes, area)) return;
  settings.invalidate();
  getOptions().then(options => {
    updateIcon(options);
    chrome.tabs.query({}, tabs => {
      for (const tab of tabs) sendToTab(tab.id, {query: "update view", options});
    });
  }).catch(console.error);
});

getOptions().then(updateIcon).catch(console.error);

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (!isSettingsRequest(request)) return;
  settings.request(request).then(
    options => sendResponse({options}),
    error => sendResponse({error: error.message || String(error)}),
  );
  return true;
});

const changeLog = {
  notifyVersion: "1.20.3",
  changeLog: [
    "1、Add short videos hide , you can enable it in setting page.",
    "2、Fix subscription tab hide",
  ],
};

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason !== "update") return;
  const version = chrome.runtime.getManifest().version;
  if (version === changeLog.notifyVersion) {
    chrome.notifications.create(`update_${version}`, {
      type: "basic",
      iconUrl: chrome.runtime.getURL("images/icon_128.png"),
      title: "DF Tube New ChangeLog",
      message: changeLog.changeLog.join("\n"),
    }).catch((error) => console.error(error));
  }
  console.log("extension updated");
});
