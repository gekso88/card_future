(function (root) {
  "use strict";

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, Number(value) || 0));
  }

  function activeThreshold(card) {
    const value = Number(card.value);
    const matches = (card.thresholds || []).filter((threshold) => {
      const limit = Number(threshold.value);
      return Number.isFinite(limit) && (card.direction === "above" ? value >= limit : value <= limit);
    });
    matches.sort((a, b) => card.direction === "above" ? Number(b.value) - Number(a.value) : Number(a.value) - Number(b.value));
    return matches[0] || null;
  }

  function cardState(card) {
    const threshold = activeThreshold(card);
    const min = Number(card.min);
    const max = Number(card.max);
    const value = clamp(card.value, min, max);
    return {
      threshold,
      color: threshold ? threshold.color : card.baseColor,
      percent: max > min ? Math.round(((value - min) / (max - min)) * 100) : 0,
      alert: Boolean(threshold && threshold.alert),
      message: threshold && threshold.message ? threshold.message : "",
    };
  }

  const api = { activeThreshold, cardState, clamp };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.CardEngine = api;
})(typeof window !== "undefined" ? window : globalThis);
