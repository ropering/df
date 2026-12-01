(() => {
  "use strict";

  const root = document.documentElement;
  let options;
  let savedLinks = [];
  let observer = null;
  let frame = null;
  let paused = false;
  let optionsVersion = 0;
  const pendingNodes = new Set();

  function setFilter(name, enabled) {
    root.toggleAttribute("data-dftube-" + name, Boolean(enabled));
  }

  function applyStyles() {
    const active = options.active;
    const flags = options.visibility;
    setFilter("active", active);
    setFilter("show-feed", !active || !flags.hideFeed);
    setFilter("hide-feed", active && flags.hideFeed);
    setFilter("hide-sidebar", active && flags.hideSidebar);
    setFilter("hide-playlist", active && flags.hidePlaylist);
    setFilter("hide-chat", active && flags.hideLiveChat);
    setFilter("hide-subbar", active && flags.hideSubBar);
    setFilter("hide-comments", active && flags.hideComments);
    setFilter("hide-shorts-tab", active && flags.hideShorts);
    setFilter("hide-related", active && flags.hideRelated);
    setFilter("hide-merch", active && flags.hideMerch);
    setFilter("hide-bell", active && flags.hideNotificationBell);
    setFilter("hide-non-lists", active && flags.hideNonLists);

    if (active && flags.hideNotificationBell) {
      document.title = document.title.replace(/ *\([0-9]+\)/, "");
    }
    if (active && flags.hideRecommended && !flags.hideFeed && location.href === "https://www.youtube.com/") {
      for (const title of document.querySelectorAll("span#title")) {
        if (title.innerHTML === "Recommended") {
          title.closest(".ytd-item-section-renderer")?.classList.add("dfyoutube_hidden");
        }
      }
    } else {
      for (const section of document.querySelectorAll(".dfyoutube_hidden")) {
        section.classList.remove("dfyoutube_hidden");
      }
    }
  }

  function applyAutoplay() {
    const trigger = document.querySelector('.ytp-button[data-tooltip-target-id="ytp-autonav-toggle-button"]');
    const state = document.querySelector(".ytp-autonav-toggle-button");
    if (trigger && state && (state.getAttribute("aria-checked") === "true") === options.disableAutoplay) {
      trigger.click();
    }
  }

  function applyPlaylists() {
    if (options.disablePlaylists) {
      if (savedLinks.length) return;
      for (const anchor of document.querySelectorAll("a[href]")) {
        savedLinks.push([anchor, anchor.href]);
        const marker = anchor.href.indexOf("&list=");
        if (marker >= 0 && anchor.href.includes("watch?v=")) {
          anchor.href = anchor.href.slice(0, marker);
        }
      }
    } else {
      for (const [anchor, href] of savedLinks) anchor.href = href;
      savedLinks = [];
    }
  }

  function filterShorts() {
    for (const shelf of document.querySelectorAll("ytd-reel-shelf-renderer, ytm-reel-shelf-renderer, ytd-rich-shelf-renderer:has(h2>yt-icon:not([hidden])), grid-shelf-view-model:has(ytm-shorts-lockup-view-model)")) {
      shelf.remove();
    }
    for (const thumbnail of document.querySelectorAll("ytd-video-renderer ytd-thumbnail a, ytd-grid-video-renderer ytd-thumbnail a, ytm-video-with-context-renderer a.media-item-thumbnail-container")) {
      if (thumbnail.href.includes("shorts")) {
        thumbnail.closest("ytd-video-renderer, ytd-grid-video-renderer, ytm-video-with-context-renderer")?.remove();
      }
    }
  }

  function cancelWork() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    pendingNodes.clear();
  }

  function schedule(node) {
    if (!options?.active || paused) return;
    if (node === document) pendingNodes.clear();
    if (!pendingNodes.has(document)) pendingNodes.add(node);
    if (frame !== null) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      const nodes = [...pendingNodes];
      pendingNodes.clear();
      if (!options?.active || paused) return;
      if (options.visibility.hideShortVideos) filterShorts();
      applyAutoplay();
      applyPlaylists(nodes);
    });
  }

  function reconcilePage() {
    if (!options || paused) return;
    cancelWork();
    applyStyles();
    if (options.active) schedule(document);
  }

  function observePage() {
    if (observer || paused || !options?.active) return;
    observer = new MutationObserver(records => {
      for (const record of records) {
        if (record.type === "attributes") {
          schedule(record.target);
        } else {
          for (const node of record.addedNodes) {
            if (node.nodeType === 1) schedule(node);
          }
        }
      }
    });
    observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["href"] });
  }

  function stopObserving() {
    observer?.disconnect();
    observer = null;
    cancelWork();
  }

  function applyOptions(next) {
    options = next;
    if (options.active) observePage();
    else stopObserving();
    reconcilePage();
  }

  function refreshOptions() {
    const version = ++optionsVersion;
    chrome.runtime.sendMessage({ query: "get options" }, response => {
      if (chrome.runtime.lastError || version !== optionsVersion || !response?.options) return;
      applyOptions(response.options);
    });
  }

  document.addEventListener("yt-navigate-finish", reconcilePage);
  window.addEventListener("popstate", reconcilePage);
  window.addEventListener("pagehide", () => {
    paused = true;
    stopObserving();
  });
  window.addEventListener("pageshow", () => {
    paused = false;
    observePage();
    reconcilePage();
  });

  chrome.runtime.onMessage.addListener(message => {
    if ((message.query === "update view" || message.query === "page updated") && message.options) {
      optionsVersion++;
      applyOptions(message.options);
    }
  });
  refreshOptions();
})();
