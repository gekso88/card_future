/* Card Future — a standalone Home Assistant Lovelace card. */
(() => {
  "use strict";

  const CARD_TAG = "card-future";
  const EDITOR_TAG = "card-future-editor";
  const DEFAULT_COLOR = "#26d8f5";
  const DEFAULT_THRESHOLDS = [];

  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
  const color = (value, fallback = DEFAULT_COLOR) => /^#[0-9a-f]{6}$/i.test(value || "") ? value : fallback;
  const numberOr = (value, fallback) => value === "" || value === null || value === undefined ? fallback : Number.isFinite(Number(value)) ? Number(value) : fallback;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const isNumericEntity = (entityId) => /^(sensor|number|input_number)\./.test(entityId);

  function normalizeConfig(config) {
    if (!config || typeof config.entity !== "string" || !config.entity.trim()) throw new Error("Card Future: укажите entity датчика.");
    if (!Array.isArray(config.thresholds || DEFAULT_THRESHOLDS)) throw new Error("Card Future: thresholds должен быть списком.");
    const min = numberOr(config.min, 0);
    const max = numberOr(config.max, 100);
    if (max <= min) throw new Error("Card Future: max должен быть больше min.");
    const thresholds = (config.thresholds || DEFAULT_THRESHOLDS).map((threshold, index) => {
      if (!threshold || threshold.value === "" || threshold.value === null || threshold.value === undefined || !Number.isFinite(Number(threshold.value))) throw new Error(`Card Future: у порога ${index + 1} должно быть числовое value.`);
      return {
        value: Number(threshold.value),
        color: color(threshold.color, "#ffad43"),
        alert: Boolean(threshold.alert),
        message: String(threshold.message || ""),
      };
    });
    return {
      ...config,
      entity: config.entity.trim(),
      min,
      max,
      direction: config.direction === "above" ? "above" : "below",
      style: ["orbit", "ticks", "dots"].includes(config.style) ? config.style : "orbit",
      base_color: color(config.base_color),
      thresholds,
    };
  }

  function evaluate(config, rawState) {
    const value = Number(rawState);
    if (!Number.isFinite(value) || rawState === "" || rawState === null || rawState === undefined) return { available: false, value: null, percent: 0, threshold: null, color: config.base_color };
    const matches = config.thresholds.filter((threshold) => config.direction === "above" ? value >= threshold.value : value <= threshold.value);
    matches.sort((a, b) => config.direction === "above" ? b.value - a.value : a.value - b.value);
    const threshold = matches[0] || null;
    return {
      available: true,
      value,
      percent: Math.round((clamp(value, config.min, config.max) - config.min) / (config.max - config.min) * 100),
      threshold,
      color: threshold ? threshold.color : config.base_color,
    };
  }

  const CARD_CSS = `
    :host{display:block;box-sizing:border-box;container-type:inline-size}*{box-sizing:border-box}ha-card{display:block;position:relative;overflow:hidden;padding:20px;min-height:251px;color:#e8f7fc;background:linear-gradient(145deg,#0c1d27,#07121b 72%);border:1px solid #1c3d4b;border-radius:var(--ha-card-border-radius,12px);font-family:var(--primary-font-family,Arial,sans-serif);box-shadow:inset 0 0 35px #0ac2e10b}ha-card:before{content:"";position:absolute;top:0;left:0;width:85px;height:2px;background:var(--accent)}ha-card:after{content:"";position:absolute;right:0;bottom:0;width:26px;height:26px;border-right:2px solid var(--accent);border-bottom:2px solid var(--accent);opacity:.7}.top,.bottom{display:flex;align-items:center;justify-content:space-between}.top{font-size:10px;font-weight:700;letter-spacing:1.5px;color:#668b9a}.live{color:#93b7c3}.live i,.status i{display:inline-block;width:6px;height:6px;margin-right:7px;border-radius:50%;background:var(--accent);box-shadow:0 0 10px var(--accent);vertical-align:2px}.title{margin:18px 0 6px;font-size:20px;font-weight:700;line-height:1.2;overflow-wrap:anywhere}.main{display:flex;align-items:center;gap:16px}.gauge{width:150px;height:150px;position:relative;display:grid;place-items:center;flex:none;filter:drop-shadow(0 0 8px color-mix(in srgb,var(--accent) 22%,transparent))}.gauge:before{content:"";position:absolute;inset:0;border:1px solid color-mix(in srgb,var(--accent) 60%,transparent);border-radius:50%}.gauge:after{content:"";position:absolute;inset:15px;border:1px solid color-mix(in srgb,var(--accent) 25%,transparent);border-radius:50%}.track{position:absolute;inset:7px;border-radius:50%;background:conic-gradient(var(--accent) var(--progress),#193540 var(--progress));-webkit-mask:radial-gradient(transparent 62%,black 64%,black 69%,transparent 71%);mask:radial-gradient(transparent 62%,black 64%,black 69%,transparent 71%);transform:rotate(-90deg)}.ticks:before{border:0;background:repeating-conic-gradient(from -90deg,var(--accent) 0deg 1.6deg,transparent 1.6deg 8deg);-webkit-mask:radial-gradient(transparent 69%,black 71%,black 80%,transparent 82%);mask:radial-gradient(transparent 69%,black 71%,black 80%,transparent 82%)}.dots:before{border:0;background:repeating-conic-gradient(from -90deg,var(--accent) 0deg 2.5deg,transparent 2.5deg 12deg);-webkit-mask:radial-gradient(transparent 68%,black 69%,black 73%,transparent 75%);mask:radial-gradient(transparent 68%,black 69%,black 73%,transparent 75%)}.reading{position:relative;z-index:1;text-align:center;max-width:120px}.number{font-size:39px;font-weight:500;color:var(--accent);line-height:1;white-space:nowrap}.number small{font-size:19px;margin-left:2px}.caption{display:block;margin-top:8px;font-size:8px;font-weight:700;letter-spacing:1.8px;color:#658895}.detail{flex:1;min-width:0;display:flex;flex-direction:column;gap:5px}.detail-label{font-size:9px;font-weight:700;letter-spacing:1.4px;color:#73909e}.detail strong{font-size:29px;font-weight:600}.detail strong small{font-size:15px}.bar{height:6px;background:#193541;border:1px solid #29515e}.bar i{display:block;width:var(--progress);height:100%;background:var(--accent);box-shadow:0 0 9px var(--accent)}.range{font-size:9px;letter-spacing:.7px;color:#70909c;white-space:nowrap}.bottom{border-top:1px solid #1b3945;margin-top:8px;padding-top:12px}.status{font-size:9px;font-weight:700;letter-spacing:1.1px;color:#9db9c3}.arrow{color:#6fa8b8}.message{display:block;max-width:100%;margin-top:11px;color:var(--accent);font-size:11px;line-height:1.4;overflow-wrap:anywhere}.alert-message{padding:8px 10px;border:1px solid color-mix(in srgb,var(--accent) 60%,transparent);background:color-mix(in srgb,var(--accent) 12%,transparent);color:#ffe4e9;font-weight:700;animation:pulse 1.4s infinite}.alert{animation:card-pulse 2s infinite}.unavailable{color:#9cb2bc;font-size:11px}.clickable{cursor:pointer}.clickable:focus-visible{outline:2px solid var(--accent);outline-offset:-3px}@keyframes pulse{50%{opacity:.4}}@keyframes card-pulse{50%{box-shadow:0 0 20px color-mix(in srgb,var(--accent) 27%,transparent)}}@container(max-width:340px){ha-card{padding:15px}.gauge{width:120px;height:120px}.number{font-size:31px}.number small{font-size:15px}.detail strong{font-size:23px}.main{gap:10px}}@container(max-width:280px){.gauge{width:100px;height:100px}.number{font-size:25px}.detail strong{font-size:19px}.range{white-space:normal}}@media(prefers-reduced-motion:reduce){.alert,.alert-message{animation:none}}
  `;

  class CardFuture extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._config = null;
      this._hass = null;
    }

    static getStubConfig(hass, entities = [], entitiesFallback = []) {
      const candidates = [...entities, ...entitiesFallback, ...Object.keys(hass?.states || {})];
      return { entity: candidates.find(isNumericEntity) || "sensor.example", min: 0, max: 100, direction: "below", thresholds: [] };
    }

    static getConfigElement() { return document.createElement(EDITOR_TAG); }
    getCardSize() { return 3; }

    setConfig(config) {
      this._config = normalizeConfig(config);
      this._render();
    }

    set hass(hass) {
      this._hass = hass;
      this._render();
    }

    _render() {
      if (!this._config) return;
      const config = this._config;
      const entity = this._hass?.states?.[config.entity];
      const reading = evaluate(config, entity?.state);
      const active = reading.threshold;
      const alert = reading.available && Boolean(active?.alert);
      const unit = config.unit !== undefined && config.unit !== "" ? String(config.unit) : String(entity?.attributes?.unit_of_measurement || "");
      const name = config.name || entity?.attributes?.friendly_name || config.entity;
      const message = reading.available ? String(active?.message || (alert ? "Опасный порог достигнут" : "")) : "";
      const status = !reading.available ? "НЕТ ДАННЫХ" : alert ? "ТРЕБУЕТ ВНИМАНИЯ" : active ? "ПОРОГ ДОСТИГНУТ" : "В НОРМЕ";
      const displayValue = reading.available ? Number.isInteger(reading.value) ? String(reading.value) : String(Math.round(reading.value * 10) / 10) : "—";
      const canOpen = Boolean(this._hass && entity);
      this.shadowRoot.innerHTML = `<style>${CARD_CSS}</style><ha-card class="${alert ? "alert " : ""}${canOpen ? "clickable" : ""}" style="--accent:${reading.color};--progress:${reading.percent}%" ${canOpen ? 'tabindex="0" role="button"' : ""} aria-label="${escapeHtml(name)}: ${escapeHtml(displayValue)} ${escapeHtml(unit)}. ${status}">
        <div class="top"><span>${escapeHtml(config.label || "SENSOR / LIVE")}</span><span class="live"><i></i>LIVE</span></div>
        <div class="title">${escapeHtml(name)}</div>
        <div class="main"><div class="gauge ${config.style}"><div class="track"></div><div class="reading"><span class="number">${escapeHtml(displayValue)}<small>${escapeHtml(unit)}</small></span><span class="caption">ТЕКУЩЕЕ</span></div></div><div class="detail"><span class="detail-label">УРОВЕНЬ</span><strong>${reading.available ? reading.percent : "—"}<small>%</small></strong><span class="bar"><i></i></span><span class="range">${config.min} — ${config.max} ${escapeHtml(unit)}</span></div></div>
        <div class="bottom"><span class="status"><i></i>${status}</span><span class="arrow">↗</span></div>
        ${message ? `<div class="message ${alert ? "alert-message" : ""}" ${alert ? 'role="alert"' : ""}>${alert ? "⚠ " : ""}${escapeHtml(message)}</div>` : ""}
        ${!reading.available ? `<div class="message unavailable">${entity ? "Датчик недоступен или его значение не число" : "Сущность не найдена: " + escapeHtml(config.entity)}</div>` : ""}
      </ha-card>`;
      if (canOpen) {
        const card = this.shadowRoot.querySelector("ha-card");
        card.addEventListener("click", () => this._openMoreInfo());
        card.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); this._openMoreInfo(); } });
      }
    }

    _openMoreInfo() {
      this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: this._config.entity }, bubbles: true, composed: true }));
    }
  }

  const EDITOR_CSS = `
    :host{display:block;color:var(--primary-text-color,#eaf5fb);font-family:var(--primary-font-family,Arial,sans-serif)}*{box-sizing:border-box}.editor{display:grid;gap:14px;padding:8px 0 20px}.heading{font-size:14px;font-weight:700;margin:10px 0 0}.help{margin:0;color:var(--secondary-text-color,#8da5af);font-size:12px;line-height:1.5}.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}.field{display:flex;flex-direction:column;gap:6px;min-width:0;font-size:12px;font-weight:600}.field input,.field select{width:100%;height:38px;min-width:0;padding:0 10px;border:1px solid var(--divider-color,#425865);border-radius:7px;background:var(--card-background-color,#10222b);color:var(--primary-text-color,#eaf5fb);font:inherit;font-weight:400}.field input[type=color]{padding:3px;width:60px}.field input:focus,.field select:focus{outline:2px solid #26d8f5}.threshold{border:1px solid var(--divider-color,#425865);border-radius:8px;padding:12px;display:grid;gap:12px}.threshold-head{display:flex;justify-content:space-between;align-items:center;font-weight:700;font-size:12px}.threshold-head button,.add{border:1px solid #268fa5;color:#18b8d4;background:transparent;border-radius:6px;padding:7px 10px;font:inherit;font-size:12px;cursor:pointer}.threshold-head button:hover,.add:hover{background:#168eab22}.check{display:flex;align-items:center;gap:8px;font-size:12px}.check input{accent-color:#20bfdc}.add{width:100%;padding:10px}.note{font-size:11px;color:var(--secondary-text-color,#8da5af)}@media(max-width:400px){.grid{grid-template-columns:1fr}}
  `;

  class CardFutureEditor extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: "open" }); this._config = {}; this._hass = null; }
    setConfig(config) { this._config = { ...config, thresholds: (config.thresholds || []).map((item) => ({ ...item })) }; this._render(); }
    set hass(hass) { this._hass = hass; if (this.shadowRoot.querySelector("datalist")) this._renderEntities(); }

    _emit() {
      this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: { ...this._config, thresholds: this._config.thresholds.map((item) => ({ ...item })) } }, bubbles: true, composed: true }));
    }

    _renderEntities() {
      const list = this.shadowRoot.querySelector("datalist");
      if (!list) return;
      list.innerHTML = Object.keys(this._hass?.states || {}).filter(isNumericEntity).map((id) => `<option value="${escapeHtml(id)}"></option>`).join("");
    }

    _render() {
      const c = this._config;
      const field = (label, key, value, type = "text", extra = "") => `<label class="field">${label}<input data-field="${key}" type="${type}" value="${escapeHtml(value ?? "")}" ${extra}></label>`;
      this.shadowRoot.innerHTML = `<style>${EDITOR_CSS}</style><div class="editor">
        <p class="heading">Датчик</p>
        <label class="field">Сущность *<input data-field="entity" type="text" list="cf-entities" value="${escapeHtml(c.entity || "")}" placeholder="sensor.soil_moisture" required><datalist id="cf-entities"></datalist></label>
        ${field("Название (необязательно)", "name", c.name)}
        <div class="grid">${field("Единица (авто из датчика)", "unit", c.unit)}${field("Метка", "label", c.label || "SENSOR / LIVE")}</div>
        <div class="grid">${field("Минимум", "min", c.min ?? 0, "number", 'step="any"')}${field("Максимум", "max", c.max ?? 100, "number", 'step="any"')}</div>
        <div class="grid"><label class="field">Порог срабатывает<select data-field="direction"><option value="below" ${c.direction !== "above" ? "selected" : ""}>Ниже или равно</option><option value="above" ${c.direction === "above" ? "selected" : ""}>Выше или равно</option></select></label><label class="field">Стиль индикатора<select data-field="style"><option value="orbit" ${!c.style || c.style === "orbit" ? "selected" : ""}>Орбита</option><option value="ticks" ${c.style === "ticks" ? "selected" : ""}>Штрихи</option><option value="dots" ${c.style === "dots" ? "selected" : ""}>Точки</option></select></label></div>
        ${field("Обычный цвет", "base_color", color(c.base_color), "color")}
        <p class="heading">Пороги</p><p class="help">Цвет и сообщение меняются при достижении порога. Самый строгий достигнутый порог имеет приоритет.</p>
        ${(c.thresholds || []).map((threshold, index) => `<div class="threshold" data-index="${index}"><div class="threshold-head">Порог ${index + 1}<button type="button" data-action="remove">Удалить</button></div><div class="grid">${field("Значение", "value", threshold.value, "number", 'step="any"')}${field("Цвет", "color", color(threshold.color, "#ffad43"), "color")}</div>${field("Сообщение внутри карточки", "message", threshold.message, "text", 'maxlength="120"')}<label class="check"><input type="checkbox" data-field="alert" ${threshold.alert ? "checked" : ""}> Мигающее предупреждение</label></div>`).join("")}
        <button type="button" class="add" data-action="add">+ Добавить порог</button><p class="note">Состояние датчика обновляется автоматически из Home Assistant.</p>
      </div>`;
      this._renderEntities();
    }

    connectedCallback() {
      if (this._listenersAttached) return;
      this._listenersAttached = true;
      this.shadowRoot.addEventListener("change", (event) => this._change(event));
      this.shadowRoot.addEventListener("click", (event) => this._click(event));
    }

    _change(event) {
      const target = event.target;
      const key = target.dataset.field;
      if (!key) return;
      const row = target.closest("[data-index]");
      const value = target.type === "checkbox" ? target.checked : target.type === "number" ? (target.value === "" ? "" : Number(target.value)) : target.value;
      if (row) this._config.thresholds[Number(row.dataset.index)][key] = value;
      else this._config[key] = value;
      this._emit();
    }

    _click(event) {
      const button = event.target.closest("[data-action]");
      if (!button) return;
      if (button.dataset.action === "add") this._config.thresholds.push({ value: this._config.direction === "above" ? 70 : 30, color: "#ffad43", message: "", alert: false });
      if (button.dataset.action === "remove") this._config.thresholds.splice(Number(button.closest("[data-index]").dataset.index), 1);
      this._render();
      this._emit();
    }
  }

  if (!customElements.get(CARD_TAG)) customElements.define(CARD_TAG, CardFuture);
  if (!customElements.get(EDITOR_TAG)) customElements.define(EDITOR_TAG, CardFutureEditor);
  window.customCards = window.customCards || [];
  if (!window.customCards.some((entry) => entry.type === CARD_TAG)) window.customCards.push({
    type: CARD_TAG,
    name: "Card Future",
    description: "Футуристический датчик с цветными порогами и предупреждениями",
    preview: false,
    documentationURL: "https://github.com/gekso88/card_future",
    getEntitySuggestion: (hass, entityId) => isNumericEntity(entityId) ? { config: { type: `custom:${CARD_TAG}`, entity: entityId, thresholds: [] } } : null,
  });

  if (typeof module !== "undefined" && module.exports) module.exports = { normalizeConfig, evaluate };
})();
