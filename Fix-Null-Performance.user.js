// ==UserScript==
// @name         Fix null window.performance
// @namespace    https://openuserjs.org/users/Carsso
// @version      1.0.0
// @description  Provides a minimal fallback when the browser returns null for window.performance
// @author       Carsso
// @updateURL    https://raw.githubusercontent.com/carsso/userscripts/master/Fix-Null-Performance.user.js
// @downloadURL  https://raw.githubusercontent.com/carsso/userscripts/master/Fix-Null-Performance.user.js
// @homepageURL  https://github.com/carsso/userscripts
// @match        *://*/*
// @run-at       document-start
// @grant        none
// @license      MIT
// ==/UserScript==

// ==OpenUserJS==
// @author Carsso
// ==/OpenUserJS==

(function () {
  "use strict";

  // Do nothing when the browser provides the real object.
  if (window.performance) return;

  const origin = Date.now();
  let last = 0;
  let entries = [];

  // Monotonic clock, even if the system clock moves backwards.
  const now = () => (last = Math.max(last, Date.now() - origin));

  const timing = {};
  for (const key of [
    "navigationStart", "fetchStart", "domainLookupStart", "domainLookupEnd",
    "connectStart", "connectEnd", "requestStart", "responseStart",
    "responseEnd", "domLoading", "domInteractive", "domContentLoadedEventStart",
    "domContentLoadedEventEnd", "domComplete", "loadEventStart", "loadEventEnd",
  ]) {
    timing[key] = origin;
  }
  // These are 0 when the matching event did not happen.
  for (const key of [
    "unloadEventStart", "unloadEventEnd", "redirectStart", "redirectEnd",
    "secureConnectionStart",
  ]) {
    timing[key] = 0;
  }
  timing.toJSON = () => ({ ...timing });

  const navigation = { type: 0, redirectCount: 0 };

  const addEntry = (name, entryType, startTime, duration, detail) => {
    const entry = { name: String(name), entryType, startTime, duration, detail };
    entry.toJSON = () => ({ name: entry.name, entryType, startTime, duration, detail });
    entries.push(entry);
    return entry;
  };

  // Resolve a mark name or a timestamp to a time.
  const resolveTime = (value, fallback) => {
    if (value === undefined || value === null) return fallback;
    if (typeof value === "number") return value;
    const mark = entries.findLast((e) => e.entryType === "mark" && e.name === String(value));
    if (mark) return mark.startTime;
    if (value in timing) return timing[value] ? timing[value] - origin : 0;
    throw new DOMException(`The mark '${value}' does not exist.`, "SyntaxError");
  };

  const clear = (type, name) => {
    entries = entries.filter(
      (e) => e.entryType !== type || (name !== undefined && e.name !== String(name))
    );
  };

  const sorted = (list) => [...list].sort((a, b) => a.startTime - b.startTime);
  const events = new EventTarget();

  const api = {
    timeOrigin: origin,
    timing,
    navigation,
    eventCounts: new Map(),
    onresourcetimingbufferfull: null,
    now,
    mark: (name, options = {}) =>
      addEntry(name, "mark", options?.startTime ?? now(), 0, options?.detail ?? null),
    measure: (name, startOrOptions, endMark) => {
      const isOptions = startOrOptions !== null && typeof startOrOptions === "object";
      const options = isOptions ? startOrOptions : { start: startOrOptions, end: endMark };
      const { duration, detail = null } = options;
      let start = resolveTime(options.start, undefined);
      let end = resolveTime(options.end, undefined);
      if (end === undefined) {
        end = start !== undefined && duration !== undefined ? start + duration : now();
      }
      if (start === undefined) start = duration !== undefined ? end - duration : 0;
      return addEntry(name, "measure", start, end - start, detail);
    },
    clearMarks: (name) => clear("mark", name),
    clearMeasures: (name) => clear("measure", name),
    clearResourceTimings: () => {},
    setResourceTimingBufferSize: () => {},
    getEntries: () => sorted(entries),
    getEntriesByType: (type) => sorted(entries.filter((e) => e.entryType === type)),
    getEntriesByName: (name, type) =>
      sorted(entries.filter((e) => e.name === name && (!type || e.entryType === type))),
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
    dispatchEvent: events.dispatchEvent.bind(events),
    toJSON: () => ({ timeOrigin: origin, timing: timing.toJSON(), navigation }),
  };

  // Keep `instanceof Performance` working. Own properties shadow native getters.
  const fallback = Object.create(window.Performance?.prototype ?? Object.prototype);
  for (const [key, value] of Object.entries(api)) {
    Object.defineProperty(fallback, key, {
      value, writable: true, configurable: true, enumerable: true,
    });
  }

  Object.defineProperty(window, "performance", {
    value: fallback, writable: true, configurable: true, enumerable: true,
  });

  console.info("[fix-null-performance] Fallback installed on", location.hostname);
})();
