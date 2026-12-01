(() => {
  "use strict";

  const root = document.documentElement;
  let options;
  let savedLinks = [];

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
      setTimeout(() => {
        if (savedLinks.length) return;
        for (const anchor of document.querySelectorAll("a[href]")) {
          savedLinks.push([anchor, anchor.href]);
          const marker = anchor.href.indexOf("&list=");
          if (marker >= 0 && anchor.href.includes("watch?v=")) {
            anchor.href = anchor.href.slice(0, marker);
          }
        }
      }, 1500);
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

  function waitForPage() {
    setTimeout(() => {
      const progress = document.querySelector("yt-page-navigation-progress #progress");
      if (document.readyState === "complete" &&
          (progress ? ["", "scaleX(1)"].includes(progress.style.transform) : document.body.classList.contains("page-loaded"))) {
        if (options.active) {
          applyAutoplay();
          applyPlaylists();
        }
      } else {
        applyOptions(options);
      }
    }, 250);
  }

  function applyOptions(next) {
    options = next;
    applyStyles();
    if (options.active) {
      if (options.visibility.hideShortVideos) filterShorts();
      waitForPage();
    }
  }

  function refreshOptions() {
    chrome.runtime.sendMessage({ query: "get options" }, response => {
      if (!chrome.runtime.lastError && response?.options) applyOptions(response.options);
    });
  }

  chrome.runtime.onMessage.addListener(message => {
    if ((message.query === "update view" || message.query === "page updated") && message.options) {
      applyOptions(message.options);
    }
  });
  refreshOptions();
})();
