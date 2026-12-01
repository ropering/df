(() => {
  "use strict";

  const root = document.documentElement;
  let options;
  const savedLinks = new Map();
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
    setFilter("hide-short-videos", active && flags.hideShortVideos);
    setFilter("hide-shorts-tab", active && flags.hideShorts);
    setFilter("hide-related", active && flags.hideRelated);
    setFilter("hide-merch", active && flags.hideMerch);
    setFilter("hide-bell", active && flags.hideNotificationBell);
    setFilter("hide-non-lists", active && flags.hideNonLists);

    reconcileTitle();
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

  let titleChange = null;

  function reconcileTitle() {
    const current = document.title;
    if (titleChange && (current !== titleChange.visible || location.href !== titleChange.url)) {
      titleChange = null;
    }
    if (!options?.active || !options.visibility.hideNotificationBell) {
      if (titleChange) document.title = titleChange.original;
      titleChange = null;
      return;
    }
    if (titleChange) return;
    const visible = current.replace(/^\(\d+\+?\)\s+/, "");
    if (visible !== current) {
      titleChange = { original: current, visible, url: location.href };
      document.title = visible;
    }
  }

  function changesTitle(record) {
    return record.target?.nodeName === "TITLE" || record.target?.parentNode?.nodeName === "TITLE" ||
      (record.target === document.head && [...(record.addedNodes || [])].some(node => node.nodeName === "TITLE"));
  }

  const autoplaySelector = '.ytp-button[data-tooltip-target-id="ytp-autonav-toggle-button"]';
  let autoplay = null;

  function autoplayControls() {
    const player = document.querySelector("#movie_player");
    const button = player?.querySelector(autoplaySelector);
    if (!button) return null;
    const state = button.hasAttribute("aria-checked") ? button :
      button.querySelector(".ytp-autonav-toggle-button[aria-checked]");
    return state ? { button, state } : null;
  }

  function recordAutoplayChoice(event) {
    if (!event.isTrusted || !autoplay) return;
    if (event.type === "keydown" && !["Enter", " "].includes(event.key)) return;
    if (event.composedPath().includes(autoplay.button)) autoplay.userChanged = true;
  }

  function applyAutoplay(nodes) {
    if (!options.disableAutoplay || !nodes.some(node => node === document ||
        node.closest?.("#movie_player") || node.querySelector?.("#movie_player"))) return;
    const controls = autoplayControls();
    if (!controls) return;
    if (autoplay?.button !== controls.button || autoplay.state !== controls.state) {
      autoplay = { ...controls, changed: false, userChanged: false };
    }
    if (!autoplay.userChanged && !autoplay.changed && autoplay.state.getAttribute("aria-checked") === "true") {
      autoplay.changed = true;
      autoplay.button.click();
    }
  }

  function releaseAutoplay() {
    const entry = autoplay;
    autoplay = null;
    if (entry?.changed && !entry.userChanged && entry.button.isConnected &&
        autoplayControls()?.state === entry.state && entry.state.getAttribute("aria-checked") === "false") {
      entry.button.click();
    }
  }

  function withoutPlaylist(raw) {
    let url;
    try {
      url = new URL(raw, document.baseURI);
    } catch {
      return null;
    }
    if (url.origin !== location.origin || url.pathname !== "/watch" ||
        !url.searchParams.get("v") || !url.searchParams.has("list")) return null;
    for (const name of ["list", "index", "start_radio"]) url.searchParams.delete(name);
    return url.href;
  }

  function patchAnchor(anchor) {
    const current = anchor.getAttribute("href");
    const previous = savedLinks.get(anchor);
    if (previous && current === previous.replacement) return true;
    savedLinks.delete(anchor);
    const replacement = current && withoutPlaylist(current);
    if (!replacement) return false;
    savedLinks.set(anchor, { original: current, replacement });
    anchor.setAttribute("href", replacement);
    return true;
  }

  function restoreAnchor(anchor, entry) {
    if (anchor.getAttribute("href") === entry.replacement) {
      anchor.setAttribute("href", entry.original);
    }
    savedLinks.delete(anchor);
  }

  function restorePlaylists() {
    for (const [anchor, entry] of savedLinks) restoreAnchor(anchor, entry);
  }

  function applyPlaylists(nodes) {
    if (!options.disablePlaylists) return;
    for (const node of nodes) {
      if (node.matches?.("a")) patchAnchor(node);
      for (const anchor of node.querySelectorAll?.("a[href]") || []) patchAnchor(anchor);
    }
  }

  // YouTube can navigate using its cached playlist command even after href changes.
  // Let the browser handle the corrected link, including keyboard and new-tab gestures.
  function useNativePlaylistLink(event) {
    if (!options?.active || !options.disablePlaylists || paused) return;
    if (event.type.startsWith("key") && event.key !== "Enter") return;
    if (event.type === "click" && event.button !== 0) return;
    if (event.type === "auxclick" && event.button !== 1) return;
    const anchor = event.composedPath().find(node => node.matches?.("a[href]"));
    if (anchor && patchAnchor(anchor)) event.stopImmediatePropagation();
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
      applyAutoplay(nodes);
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
      if (savedLinks.size && records.some(record => record.removedNodes?.length)) {
        for (const [anchor, entry] of savedLinks) {
          if (!anchor.isConnected) restoreAnchor(anchor, entry);
        }
      }
      for (const record of records) {
        if (changesTitle(record)) {
          reconcileTitle();
          continue;
        }
        if (record.type === "attributes") {
          schedule(record.target);
        } else {
          for (const node of record.addedNodes) {
            if (node.nodeType === 1) schedule(node);
          }
        }
      }
    });
    if (document.head) observer.observe(document.head, { subtree: true, childList: true, characterData: true });
    observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["href", "aria-checked", "data-tooltip-target-id"] });
  }

  function stopObserving() {
    observer?.disconnect();
    observer = null;
    cancelWork();
  }

  function applyOptions(next) {
    options = next;
    if (!options.active || !options.disableAutoplay) releaseAutoplay();
    if (!options.active || !options.disablePlaylists) restorePlaylists();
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

  window.addEventListener("click", recordAutoplayChoice, true);
  window.addEventListener("keydown", recordAutoplayChoice, true);
  for (const type of ["click", "auxclick", "keydown", "keyup"]) {
    window.addEventListener(type, useNativePlaylistLink, true);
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
