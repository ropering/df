// https://github.com/doma-itachi/Youtube-shorts-block/tree/master/src/filter
// src/filter/reelShelf.ts
function reelShelfFilter() {
  const reels = document.querySelectorAll(
    "ytd-reel-shelf-renderer, ytm-reel-shelf-renderer"
  );
  for (const reel of reels) {
    reel.remove();
  }
}

// src/util/util.ts
function logf(message, style) {
  const composed = `[Youtube-shorts block] ${message}`;
  if (style === "error") {
    console.error(composed);
  } else {
    console.log(composed);
  }
}
async function querySelectorPromise(selectors, limit = 5, interval = 100) {
  let element;
  for (let i = 0; i < limit; i++) {
    element = document.querySelector(selectors);
    if (element) return element;
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
  return null;
}
async function querySelectorAllPromise(selectors, limit = 5, interval = 100) {
  let elements = document.querySelectorAll(selectors);
  if (elements.length !== 0) return elements;
  for (let i = 0; i < limit - 1; i++) {
    await new Promise((resolve) => setTimeout(resolve, interval));
    elements = document.querySelectorAll(selectors);
    if (elements.length !== 0) return elements;
  }
  return elements;
}

// src/filter/richShelf.ts
async function richShelfFilter() {
  const selectors = [
    "ytd-rich-shelf-renderer:has(h2>yt-icon:not([hidden]))",
    "grid-shelf-view-model:has(ytm-shorts-lockup-view-model)",
  ];
  for (const s of selectors) {
    const shelfs = await querySelectorAllPromise(s);
    for (const shelf of shelfs) {
      shelf.remove();
    }
  }
}

// src/filter/shorts.ts
function shortsFilter() {
  const shorts = document.querySelectorAll(
    "ytd-video-renderer ytd-thumbnail a, ytd-grid-video-renderer ytd-thumbnail a, ytm-video-with-context-renderer a.media-item-thumbnail-container"
  );
  const tags = [
    "YTD-VIDEO-RENDERER",
    "YTD-GRID-VIDEO-RENDERER",
    "YTM-VIDEO-WITH-CONTEXT-RENDERER",
  ];
  for (const i of shorts) {
    if (i.href.indexOf("shorts") != -1) {
      let node = i.parentNode;
      while (node) {
        if (tags.includes(node.nodeName)) {
          node.remove();
          break;
        }
        node = node.parentNode;
      }
    }
  }
}

export { shortsFilter, richShelfFilter, reelShelfFilter };
