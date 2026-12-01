const defaultOptions = {
  active: true,
  disableAutoplay: true,
  alert: false,
  visibility: {
    hideNotificationBell: false,
    hideRecommended: false,
    hideFeed: false,
    hideSidebar: true,
    hideSubBar: false,
    hideRelated: true,
    hideComments: false,
    hidePlaylist: false,
    hideLiveChat: false,
    hideShorts: false,
    hideShortVideos: false,
    hideMerch: false,
    hideNonLists: false,
    hideBannerAd: false,
    hideSponsoredAd: false,
  },
  disablePlaylists: false,
  applyInstantly: true,
};

const changeLog = {
  notifyVersion: "1.20.3",
  changeLog: [
    "1、Add short videos hide , you can enable it in setting page.",
    "2、Fix subscription tab hide",
  ],
};

function readOptions(defaults, saved) {
  const options = {};
  for (const [key, fallback] of Object.entries(defaults)) {
    const value = saved?.[key];
    if (typeof fallback === "object") {
      options[key] = readOptions(fallback, value);
    } else {
      options[key] = typeof value === "boolean" ? value : fallback;
    }
  }
  return options;
}

function setIcon(state) {
  chrome.action.setIcon({
    path: chrome.runtime.getURL(`images/df_youtube_icon_${state}_32.png`),
  });
}

const optionsReady = chrome.storage.sync.get("dfYoutubeOptions").then((data) => {
  const options = readOptions(defaultOptions, data.dfYoutubeOptions);
  if (data.dfYoutubeOptions === undefined) {
    chrome.storage.sync.set({ dfYoutubeOptions: options });
  }
  setIcon(options.alert ? "alert" : options.active ? "active" : "inactive");
  return options;
});

function sendToTab(tabId, message) {
  if (tabId > 0) {
    chrome.tabs.sendMessage(tabId, message, () => {
      // Tabs without a YouTube content script have no receiver.
      void chrome.runtime.lastError;
    });
  }
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.url !== undefined) {
    optionsReady.then((options) => {
      sendToTab(tabId, { query: "page updated", options, url: changeInfo.url });
    });
  }
});

function changeOption(request, options) {
  switch (request.query) {
    case "set active":
      options.active = request.active;
      setIcon(options.active ? "active" : "inactive");
      break;
    case "set alert":
      options.alert = request.alert;
      setIcon(options.alert ? "alert" : options.active ? "active" : "inactive");
      break;
    case "set visibility":
      if (!Object.hasOwn(defaultOptions.visibility, request.component)) return;
      options.visibility[request.component] = request.value;
      break;
    case "set option":
      if (!Object.hasOwn(defaultOptions, request.option) || request.option === "visibility") return;
      options[request.option] = request.value;
      break;
    default:
      return;
  }
  chrome.storage.sync.set({ dfYoutubeOptions: options });
  chrome.tabs.query({}, (tabs) => {
    for (const tab of tabs) sendToTab(tab.id, { query: "update view", options });
  });
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.query === "get options") {
    optionsReady.then((options) => sendResponse({ options }));
    return true;
  }
  optionsReady.then((options) => changeOption(request, options));
});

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
