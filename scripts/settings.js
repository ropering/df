export const optionPrefix = "dfTube.option.";
export const legacyKey = "dfYoutubeOptions";

const defaults = {
  active: true, alert: false, disableAutoplay: true, disablePlaylists: false, applyInstantly: true,
  visibility: {
    hideNotificationBell: false, hideRecommended: false, hideFeed: false,
    hideSidebar: true, hideSubBar: false, hideRelated: true, hideComments: false,
    hidePlaylist: false, hideLiveChat: false, hideShorts: false, hideShortVideos: false,
    hideMerch: false, hideNonLists: false, hideBannerAd: false, hideSponsoredAd: false,
  },
};

const fields = [
  ...Object.keys(defaults).filter(key => key !== "visibility"),
  ...Object.keys(defaults.visibility).map(key => "visibility." + key),
];
const storageKeys = [legacyKey, ...fields.map(field => optionPrefix + field)];

function readField(options, field) {
  const [group, key] = field.split(".");
  return key ? options?.[group]?.[key] : options?.[group];
}

function assignField(options, field, value) {
  const [group, key] = field.split(".");
  if (key) options[group][key] = value;
  else options[group] = value;
}

function decode(data) {
  const options = { visibility: {} };
  for (const field of fields) {
    const modern = data[optionPrefix + field];
    const legacy = readField(data[legacyKey], field);
    const value = typeof modern === "boolean" ? modern
      : typeof legacy === "boolean" ? legacy : readField(defaults, field);
    assignField(options, field, value);
  }
  return options;
}

export function settingsChanged(changes, area) {
  return area === "sync" && Object.keys(changes).some(key => storageKeys.includes(key));
}

const queries = new Set(["get options", "set active", "set alert", "set option", "set visibility", "set options"]);
export const isSettingsRequest = request => queries.has(request?.query);

function collectUpdates(request) {
  if (request.query === "set options") {
    if (!request.values || typeof request.values !== "object") throw new Error("Invalid setting");
    const pairs = [];
    for (const [field, value] of Object.entries(request.values)) {
      if (!fields.includes(field) || typeof value !== "boolean") throw new Error("Invalid setting");
      pairs.push([field, value]);
    }
    return pairs;
  }
  switch (request.query) {
    case "set visibility": return [["visibility." + request.component, request.value]];
    case "set active": return [["active", request.active]];
    case "set alert": return [["alert", request.alert]];
    case "set option":
      if (!Object.hasOwn(defaults, request.option) || request.option === "visibility") break;
      return [[request.option, request.value]];
  }
  throw new Error("Unknown setting");
}

export function createSettings(storage) {
  let queued = Promise.resolve();
  let revision = 0;

  async function read() {
    let started, data;
    do {
      started = revision;
      data = await storage.get(storageKeys);
    } while (started !== revision);
    return decode(data);
  }

  async function apply(request) {
    const current = await read();
    if (request.query === "get options") return current;
    const pairs = collectUpdates(request);
    const changes = {};
    const changed = [];
    for (const [field, value] of pairs) {
      if (!fields.includes(field) || typeof value !== "boolean") throw new Error("Invalid setting");
      if (readField(current, field) !== value) {
        changes[optionPrefix + field] = value;
        changed.push([field, value]);
      }
    }
    if (!changed.length) return current;
    await storage.set(changes);
    try {
      return await read();
    } catch {
      // The write already succeeded. Return the last confirmed snapshot with its saved values.
      for (const [field, value] of changed) assignField(current, field, value);
      return current;
    }
  }

  return {
    invalidate() { revision++; },
    request(request) {
      const result = queued.then(() => apply(request));
      queued = result.catch(() => {});
      return result;
    },
  };
}
