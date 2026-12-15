/* Card Future — a standalone Home Assistant Lovelace card. */
(() => {
  "use strict";

  const CARD_TAG = "card-future";
  const EDITOR_TAG = "card-future-editor";
  const MIN_GRID_SIZE = 3;
  const MIN_GRID_ROWS = 2;
  const DEFAULT_COLOR = "#26d8f5";
  const DEFAULT_THRESHOLDS = [];
  const SOUND_REPEATS = [1, 3, 5, 10, "continuous"];
  const EXTRA_ICONS = {
    gauge: { label: "Шкала", path: '<path d="M4 16a8 8 0 1 1 16 0"/><path d="m12 16 4-5"/><circle cx="12" cy="16" r="1"/>' },
    bolt: { label: "Энергия", path: '<path d="m13 2-9 12h7l-1 8 10-13h-7z"/>' },
    thermometer: { label: "Температура", path: '<path d="M10 14V5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0Z"/><path d="M12 9v8"/>' },
    drop: { label: "Вода", path: '<path d="M12 2C9 7 5 11 5 15a7 7 0 0 0 14 0c0-4-4-8-7-13Z"/>' },
    sun: { label: "Солнце", path: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M19 5l-1.5 1.5m-11 11L5 19"/>' },
    fan: { label: "Вентилятор", path: '<circle cx="12" cy="12" r="2"/><path d="M12 10c-2-5-1-8 2-8 3 0 4 4 1 8m-1 3c5-1 8 1 7 4s-5 3-8 0m-3-3c-3 4-7 5-9 2s1-6 6-6"/>' },
    counter: { label: "Счётчик", path: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 10h2m2 0h2m2 0h2M7 14h10"/>' },
    battery: { label: "Батарея", path: '<rect x="2" y="7" width="18" height="10" rx="2"/><path d="M22 10v4M6 12h7"/>' },
    signal: { label: "Сигнал", path: '<path d="M3 9a14 14 0 0 1 18 0M6 13a9 9 0 0 1 12 0m-9 4a4.5 4.5 0 0 1 6 0m-3 4h.01"/>' },
  };
  const SOUNDS = {
    soft_chime: { label: "Мягкий колокольчик", notes: [[523, 0, 0.42, 0.12, "sine"], [784, 0.16, 0.55, 0.09, "sine"]] },
    soft_wave: { label: "Мягкая волна", notes: [[392, 0, 0.65, 0.11, "sine", 587], [587, 0.22, 0.5, 0.06, "sine", 784]] },
    future_ping: { label: "Футуристический сигнал", notes: [[740, 0, 0.22, 0.12, "triangle", 1100], [988, 0.24, 0.32, 0.08, "sine", 1320]] },
    sonar: { label: "Космический сонар", notes: [[620, 0, 0.3, 0.11, "sine", 430], [620, 0.29, 0.4, 0.055, "sine", 430], [620, 0.58, 0.45, 0.025, "sine", 430]] },
    cosmic_siren: { label: "Мягкая космическая сирена", notes: [[440, 0, 0.34, 0.09, "sine", 660], [660, 0.34, 0.34, 0.09, "sine", 440], [440, 0.68, 0.34, 0.07, "sine", 660]] },
    nebula_siren: { label: "Сирена туманности", notes: [[350, 0, 0.5, 0.08, "sine", 520], [520, 0.48, 0.5, 0.07, "sine", 350], [700, 0.12, 0.75, 0.025, "triangle", 520]] },
    orbital_echo: { label: "Орбитальное эхо", notes: [[784, 0, 0.23, 0.1, "sine", 620], [784, 0.29, 0.3, 0.06, "sine", 620], [784, 0.63, 0.4, 0.03, "sine", 620]] },
    starlight: { label: "Звёздный перелив", notes: [[523, 0, 0.43, 0.07, "sine"], [659, 0.14, 0.48, 0.07, "sine"], [988, 0.3, 0.62, 0.06, "sine"]] },
    pulse_beacon: { label: "Космический маяк", notes: [[460, 0, 0.22, 0.09, "triangle", 580], [580, 0.31, 0.22, 0.08, "triangle", 730], [730, 0.62, 0.45, 0.06, "sine", 920]] },
  };
  let audioContext;
  const soundCards = new Set();
  let audioGestureHookInstalled = false;

  function installAudioGestureHook() {
    if (audioGestureHookInstalled || typeof document === "undefined" || !document.addEventListener) return;
    audioGestureHookInstalled = true;
    const resume = () => {
      if (![...soundCards].some((card) => card._soundArmed && card._hasSoundConfigured())) return;
      void unlockAudio().then((ready) => {
        if (ready) for (const card of soundCards) card._resumePendingAlarm();
      });
    };
    document.addEventListener("pointerdown", resume, true);
    document.addEventListener("keydown", resume, true);
  }

  async function unlockAudio() {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return false;
    try {
      audioContext ||= new Context();
      if (audioContext.state !== "running") await audioContext.resume();
      return audioContext.state === "running";
    } catch (_) { return false; }
  }

  function playSound(name, activeOscillators) {
    if (!audioContext || audioContext.state !== "running" || !SOUNDS[name]) return false;
    const start = audioContext.currentTime + 0.015;
    for (const [frequency, offset, duration, volume, wave, endFrequency] of SOUNDS[name].notes) {
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      const at = start + offset;
      oscillator.type = wave;
      oscillator.frequency.setValueAtTime(frequency, at);
      if (endFrequency) oscillator.frequency.exponentialRampToValueAtTime(endFrequency, at + duration);
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(volume, at + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      if (activeOscillators) {
        activeOscillators.add(oscillator);
        oscillator.onended = () => activeOscillators.delete(oscillator);
      }
      oscillator.start(at);
      oscillator.stop(at + duration + 0.02);
    }
    return true;
  }

  function soundDuration(name) {
    return Math.max(...SOUNDS[name].notes.map(([, offset, duration]) => offset + duration)) * 1000;
  }

  function soundRepeats(value) {
    return SOUND_REPEATS.includes(value) ? value : SOUND_REPEATS.includes(Number(value)) ? Number(value) : 1;
  }

  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
  const color = (value, fallback = DEFAULT_COLOR) => /^#[0-9a-f]{6}$/i.test(value || "") ? value : fallback;
  const numberOr = (value, fallback) => value === "" || value === null || value === undefined ? fallback : Number.isFinite(Number(value)) ? Number(value) : fallback;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const isNumericEntity = (entityId) => /^(sensor|number|input_number)\./.test(entityId);
  const isLeakEntity = (entityId) => entityId.startsWith("binary_sensor.");
  const isBooleanMode = (config) => config?.mode === "boolean" || config?.mode === "leak";
  const isBooleanEntity = (entityId, entity) => /^(binary_sensor|input_boolean|switch)\./.test(entityId) ||
    (/^sensor\./.test(entityId) && ["on", "off", "true", "false", "0", "1"].includes(String(entity?.state ?? "").toLowerCase()));
  const isWaterSensor = (config, entity) => config.boolean_icon === "water" || config.boolean_icon !== "status" &&
    (entity?.attributes?.device_class === "moisture" || /(?:water|leak|moisture|flood|протеч)/i.test(config.entity));

  function leakState(rawState, invert = false) {
    const value = String(rawState ?? "").trim().toLowerCase();
    if (!["on", "off", "true", "false", "1", "0"].includes(value)) return "unavailable";
    const wet = ["on", "true", "1"].includes(value);
    return wet !== invert ? "wet" : "dry";
  }

  function telemetryIds(config) {
    const source = (config.mode === "leak" && config.state_entity) || config.entity;
    const radio = /\.(esp_receiver_[a-f0-9]+_\d+)_/.exec(source)?.[1];
    return {
      source,
      battery: config.battery_entity || (radio ? `sensor.${radio}_battery` : undefined),
      connection: config.connection_entity || (radio ? `binary_sensor.${radio}_connection` : undefined),
    };
  }

  function batteryBadge(value) {
    const level = value !== null && value >= 0 && value <= 100 ? Math.floor(value) : null;
    const modifier = level === null ? "unknown" : level < 20 ? "critical" : level < 30 ? "low" : "";
    const label = level === null ? "Заряд батареи неизвестен" : `Заряд батареи ${level}%${modifier === "critical" ? " · критически низкий" : modifier === "low" ? " · низкий" : ""}`;
    return `<span class="battery${modifier ? ` battery-${modifier}` : ""}" style="--battery-level:${level === null ? 0 : value}%" title="${label}" aria-label="${label}">${level === null ? "—" : `${level}%`}</span>`;
  }

  function extraBadge(entityId, entity, icon) {
    if (!entityId) return "";
    const value = numberOr(entity?.state, null);
    const unit = String(entity?.attributes?.unit_of_measurement ?? "");
    const name = String(entity?.attributes?.friendly_name ?? "Дополнительный показатель");
    const shown = value === null ? "—" : Number.isInteger(value) ? String(value) : String(Number(value.toFixed(1)));
    const label = `${name}: ${shown}${unit ? ` ${unit}` : ""}`;
    return `<span class="extra-indicator" role="img" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}"><svg viewBox="0 0 24 24" aria-hidden="true">${EXTRA_ICONS[icon].path}</svg><span class="extra-value">${escapeHtml(shown)}${unit ? `<small>${escapeHtml(unit)}</small>` : ""}</span></span>`;
  }

  function formatPacketAge(seconds) {
    if (!Number.isFinite(seconds)) return "—";
    if (seconds < 60) return `${seconds} с назад`;
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const major = hours ? hours : minutes;
    const minor = hours ? minutes % 60 : seconds % 60;
    return `${major}:${String(minor).padStart(2, "0")} ${hours ? "ч" : "мин."} назад`;
  }

  function sensorHealth(available, timestamp, now = Date.now()) {
    if (!available) return { level: "danger", label: "Датчик не передаёт значение" };
    if (!Number.isFinite(timestamp)) return { level: "unknown", label: "Время передачи датчика неизвестно" };
    const age = Math.max(0, now - timestamp);
    if (age >= 120000) return { level: "danger", label: "Нет данных от датчика более 2 минут" };
    if (age >= 60000) return { level: "warning", label: "Нет данных от датчика более 1 минуты" };
    return { level: "healthy", label: "Датчик передаёт данные" };
  }

  function renderSoundButton(armed) {
    const label = armed ? "Выключить звуковые оповещения" : "Включить звуковые оповещения";
    const waves = armed ? '<path d="M16 8a5 5 0 0 1 0 8M19 5a9 9 0 0 1 0 14"/>' : '<path d="m16 9 6 6m0-6-6 6"/>';
    return `<button class="sound-button" type="button" aria-pressed="${armed}" aria-label="${label}" title="${label}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3z"/>${waves}</svg></button>`;
  }

  function renderSoundRepeats(field, value) {
    return `<label class="field">Повторять звук<select data-field="${field}">${SOUND_REPEATS.map((count) => `<option value="${count}" ${soundRepeats(value) === count ? "selected" : ""}>${count === "continuous" ? "Постоянно, пока тревога активна" : count === 1 ? "1 раз" : `${count} раз`}</option>`).join("")}</select></label>`;
  }

  function layoutAttributes(config) {
    const { columns, rows } = config.grid_options || {};
    if (!Number.isFinite(rows)) return 'data-layout="full"';
    const width = Number.isFinite(columns) ? columns : 12;
    const layout = rows <= MIN_GRID_ROWS
      ? width <= MIN_GRID_SIZE ? "compact" : "summary"
      : rows <= MIN_GRID_SIZE
        ? width <= MIN_GRID_SIZE ? "compact" : width <= 6 ? "summary" : "scale"
      : width <= MIN_GRID_SIZE ? "vertical" : "full";
    return `data-layout="${layout}" data-fixed-rows data-grid-rows="${rows}"`;
  }

  function smallTitleAttribute(config) {
    const { columns, rows } = config.grid_options || {};
    return config.show_title && Number.isFinite(columns) && columns <= 6 && Number.isFinite(rows) && rows <= 3 ? " data-small-title" : "";
  }

  function circleLimit(config) {
    const { columns, rows } = config.grid_options || {};
    const width = Number.isFinite(columns) ? columns : 12;
    if (!Number.isFinite(rows)) return width <= 3 ? 116 : width <= 9 ? 142 : 240;
    if (rows <= 2) return width <= 3 ? 74 : 80;
    if (rows <= 3) return width <= 3 ? 118 : 120;
    if (width <= 3) return rows <= 4 ? 98 : 112;
    if (width <= 7 && rows <= 4) return 116;
    if (width <= 9) return 142;
    return Math.min(240, rows * 64 - 100);
  }

  function circleStyle(config) {
    const limit = circleLimit(config);
    const diameter = Math.min(config.circle_size, limit);
    return `--circle-size:${config.circle_size}px;--circle-cap:${limit}px;--circle-font-size:${clamp(Math.round(diameter * 0.25), 12, 48)}px;`;
  }

  function graphHeightLimit(config) {
    const rows = Number(config.grid_options?.rows);
    if (!Number.isFinite(rows)) return 280;
    if (rows <= 2) return 70;
    if (rows <= 3) return 112;
    if (rows <= 4) return 180;
    return Math.min(280, rows * 55 - 40);
  }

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
        blink_value: Boolean(threshold.blink_value),
        sound_enabled: Boolean(threshold.sound_enabled),
        sound: SOUNDS[threshold.sound] ? threshold.sound : "soft_chime",
        sound_repeats: soundRepeats(threshold.sound_repeats),
        message: String(threshold.message || ""),
      };
    });
    return {
      ...config,
      entity: config.entity.trim(),
      mode: isBooleanMode(config) ? "leak" : "numeric",
      min,
      max,
      direction: config.direction === "above" ? "above" : "below",
      style: ["orbit", "ticks", "dots", "arc", "radar", "halo", "ring", "turbine", "concentric", "spokes"].includes(config.style) ? config.style : config.mode === "leak" ? "dots" : "orbit",
      ring_thickness: clamp(Math.round(numberOr(config.ring_thickness, 2)), 0, 10),
      circle_size: clamp(Math.round(numberOr(config.circle_size, 188)), 48, 240),
      indicator_type: config.indicator_type === "graph" ? "graph" : "circle",
      boolean_icon: ["auto", "water", "status"].includes(config.boolean_icon) ? config.boolean_icon : "auto",
      graph_width: clamp(Math.round(numberOr(config.graph_width, 220)), 80, 480),
      graph_height: clamp(Math.round(numberOr(config.graph_height, 150)), 50, 280),
      graph_hours: [1, 3, 6, 12, 24, 48].includes(Number(config.graph_hours)) ? Number(config.graph_hours) : 24,
      graph_background: ["none", "grid", "diamonds", "dots"].includes(config.graph_background) ? config.graph_background : "grid",
      base_color: color(config.base_color),
      title_color: color(config.title_color, ""),
      show_title: config.show_title !== false,
      title_size: config.title_size === undefined || config.title_size === null ? null : clamp(Math.round(numberOr(config.title_size, 24)), 10, 48),
      title_position: config.title_position === "bottom" ? "bottom" : "top",
      leak_color: color(config.leak_color, "#ff536f"),
      dry_text: String(config.dry_text ?? ""),
      wet_text: String(config.wet_text ?? ""),
      dry_message: String(config.dry_message ?? ""),
      wet_message: String(config.wet_message ?? ""),
      state_entity: String(config.state_entity || "").trim(),
      battery_entity: String(config.battery_entity || "").trim(),
      connection_entity: String(config.connection_entity || "").trim(),
      show_indicators: config.show_indicators !== false,
      show_network_indicator: config.show_network_indicator === undefined ? config.show_indicators !== false : config.show_network_indicator !== false,
      show_sensor_indicator: config.show_sensor_indicator === undefined ? config.show_indicators !== false : config.show_sensor_indicator !== false,
      show_battery_indicator: config.show_battery_indicator === undefined ? config.show_indicators !== false : config.show_battery_indicator !== false,
      show_sound_indicator: config.show_sound_indicator === undefined ? config.show_indicators !== false : config.show_sound_indicator !== false,
      show_extra_indicator: config.show_extra_indicator === true,
      extra_entity: String(config.extra_entity || "").trim(),
      extra_icon: EXTRA_ICONS[config.extra_icon] ? config.extra_icon : "gauge",
      show_updates: config.show_updates !== false,
      show_linear_indicator: config.show_linear_indicator !== false,
      leak_invert: Boolean(config.leak_invert),
      leak_alert: config.leak_alert !== false,
      leak_blink_icon: Boolean(config.leak_blink_icon),
      leak_blink_message: Boolean(config.leak_blink_message),
      leak_sound_enabled: Boolean(config.leak_sound_enabled),
      leak_sound: SOUNDS[config.leak_sound] ? config.leak_sound : "soft_chime",
      leak_sound_repeats: soundRepeats(config.leak_sound_repeats),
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

  function parseGraphHistory(response) {
    const states = Array.isArray(response?.[0]) ? response[0] : [];
    return states.map((item) => ({ t: Date.parse(item.last_changed || item.last_updated), v: Number(item.state) }))
      .filter((point) => Number.isFinite(point.t) && Number.isFinite(point.v))
      .sort((a, b) => a.t - b.t);
  }

  function renderGraph(config, points, reading, displayValue, unit) {
    const width = 320, height = 150, pad = 7;
    const end = Date.now(), start = end - config.graph_hours * 3600000;
    const values = points.filter((point) => point.t >= start && point.t <= end && Number.isFinite(point.v));
    const sampled = values.length > 240 ? values.filter((_, index) => index % Math.ceil(values.length / 240) === 0 || index === values.length - 1) : values;
    const x = (time) => pad + (Math.max(start, Math.min(end, time)) - start) / (end - start) * (width - pad * 2);
    const y = (value) => height - pad - (clamp(value, config.min, config.max) - config.min) / (config.max - config.min) * (height - pad * 2);
    const xy = sampled.map((point) => ({ x: x(point.t), y: y(point.v), v: point.v }));
    const path = xy.map((point, index) => `${index ? "L" : "M"}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(" ");
    const area = xy.length > 1 ? `${path} L${xy.at(-1).x.toFixed(1)} ${height - pad} L${xy[0].x.toFixed(1)} ${height - pad} Z` : "";
    const thresholds = config.thresholds.filter((item) => item.value >= config.min && item.value <= config.max);
    const guides = thresholds.map((item) => `<line x1="${pad}" x2="${width - pad}" y1="${y(item.value).toFixed(1)}" y2="${y(item.value).toFixed(1)}" stroke="${item.color}" stroke-opacity="${reading.available && (config.direction === "above" ? reading.value >= item.value : reading.value <= item.value) ? ".5" : ".17"}" stroke-dasharray="3 5"/>`).join("");
    let segments = "", fills = "";
    for (let index = 1; index < xy.length; index++) {
      const first = xy[index - 1], last = xy[index];
      const cuts = [0, 1];
      if (last.v !== first.v) for (const threshold of config.thresholds) {
        const fraction = (threshold.value - first.v) / (last.v - first.v);
        if (fraction > 0 && fraction < 1) cuts.push(fraction);
      }
      cuts.sort((a, b) => a - b);
      for (let part = 1; part < cuts.length; part++) {
        const a = cuts[part - 1], b = cuts[part];
        const at = (fraction) => ({ x: first.x + (last.x - first.x) * fraction, y: first.y + (last.y - first.y) * fraction });
        const from = at(a), to = at(b);
        const lineColor = evaluate(config, first.v + (last.v - first.v) * ((a + b) / 2)).color;
        segments += `<path d="M${from.x.toFixed(1)} ${from.y.toFixed(1)} L${to.x.toFixed(1)} ${to.y.toFixed(1)}" stroke="${lineColor}"/>`;
        fills += `<path d="M${from.x.toFixed(1)} ${from.y.toFixed(1)} L${to.x.toFixed(1)} ${to.y.toFixed(1)} L${to.x.toFixed(1)} ${height - pad} L${from.x.toFixed(1)} ${height - pad} Z" fill="${lineColor}" fill-opacity=".11"/>`;
      }
    }
    const last = xy.at(-1);
    const lastColor = last ? evaluate(config, last.v).color : config.base_color;
    return `<div class="history-graph ${config.graph_background}${reading.threshold?.blink_value ? " blink-graph-value" : ""}" style="--graph-width:${config.graph_width}px;--graph-height:${Math.min(config.graph_height, graphHeightLimit(config))}px;--graph-color:${lastColor}">
      <svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="graph-area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${reading.color}" stop-opacity=".35"/><stop offset="1" stop-color="${config.base_color}" stop-opacity=".025"/></linearGradient></defs>${guides}${area ? `<path d="${area}" fill="url(#graph-area)"/>` : ""}${fills}<g class="graph-line" fill="none" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">${segments}</g>${last ? `<circle cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}" r="3.5" fill="${lastColor}"/>` : ""}</svg>
      <span class="graph-reading">${escapeHtml(displayValue)}<small>${escapeHtml(unit)}</small></span>${!xy.length ? '<span class="graph-empty">Нет истории</span>' : ""}
    </div>`;
  }

  const CARD_CSS = `
    :host{display:block;box-sizing:border-box;container-type:inline-size;height:100%;min-width:0}
    *{box-sizing:border-box}
    ha-card{display:block;position:relative;overflow:hidden;color:#e8f7fc;font-family:var(--primary-font-family,Arial,sans-serif);box-shadow:inset 0 0 35px #0ac2e10b}
    ha-card:before,ha-card:after{content:"";position:absolute}
    .main,.detail-head,.signal{display:flex}
    .gauge{position:relative;display:grid;place-items:center;flex:none}
    .gauge:before,.gauge:after{content:"";position:absolute;border-radius:50%}
    .track,.gauge-core{position:absolute;border-radius:50%}
    .reading{position:relative;z-index:1;text-align:center}
    .number{display:block;line-height:1;white-space:nowrap;color:var(--accent)}
    .caption{display:block;color:#658895;font-weight:700}
    .detail{flex:1;min-width:0;display:flex;flex-direction:column}
    .detail strong{color:#e8f7fc;font-weight:600}
    .bar{display:block;border-style:solid;border-width:1px}
    .bar i{display:block;width:var(--progress);height:100%;background:var(--accent)}
    .live i,.status i{display:inline-block;border-radius:50%;background:var(--accent);box-shadow:0 0 10px var(--accent)}
    .message{display:block;max-width:100%;overflow-wrap:anywhere;color:var(--accent)}
    .alert-message{animation:message-pulse 1.4s infinite}
    .alert{animation:card-pulse 2s infinite}
    .sound-button{display:inline-flex;align-items:center;margin-top:10px;padding:5px 9px;border:1px solid color-mix(in srgb,var(--accent) 45%,transparent);border-radius:6px;background:#072a38;color:#a8dbe6;font:600 10px var(--primary-font-family,Arial,sans-serif);letter-spacing:.4px;cursor:pointer}.sound-button:hover{background:#0b3949;color:#e6faff}.sound-button[aria-pressed=true]{color:var(--accent)}.sound-button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
    .clickable{cursor:pointer}.clickable:focus-visible{outline:2px solid var(--accent);outline-offset:-3px}
    @keyframes message-pulse{50%{opacity:.4}}
    @keyframes card-pulse{50%{box-shadow:0 0 20px color-mix(in srgb,var(--accent) 27%,transparent)}}
    ha-card{min-height:0;padding:22px 24px 10px;background:radial-gradient(circle at 22% 58%,#072434 0,#041824 34%,#01111c 76%);border-color:#08617a;border-radius:16px}
    ha-card:before{top:0;left:13px;width:94px;background:var(--accent)}
    ha-card:after{width:2px;height:25px;right:0;bottom:0;background:var(--accent);border:0}
    .title{font-size:24px;margin:0 0 4px;line-height:1.25;letter-spacing:-.25px}
    .main{gap:19px;align-items:center}
    .gauge{width:188px;height:188px;overflow:visible;filter:none}
    .gauge:before{inset:0;border:0;background:repeating-conic-gradient(from -90deg,var(--accent) 0deg 2.3deg,transparent 2.3deg 12deg);-webkit-mask:radial-gradient(transparent 67%,black 68%,black 70%,transparent 71%);mask:radial-gradient(transparent 67%,black 68%,black 70%,transparent 71%);opacity:.95}
    .gauge:after{inset:20px;border:1px solid color-mix(in srgb,var(--accent) 50%,transparent);box-shadow:inset 0 0 18px #082b39,0 0 11px color-mix(in srgb,var(--accent) 20%,transparent)}
    .track{inset:10px;background:conic-gradient(from -90deg,var(--accent) var(--progress),#173d4a var(--progress));transform:none;-webkit-mask:radial-gradient(transparent var(--ring-inner),black var(--ring-inner-solid),black 73%,transparent 74%);mask:radial-gradient(transparent var(--ring-inner),black var(--ring-inner-solid),black 73%,transparent 74%);filter:drop-shadow(0 0 4px var(--accent))}.ring-zero .track{display:none}
    .gauge-core{position:absolute;inset:23px;border-radius:50%;background:radial-gradient(circle,#062633 0,#00141d 65%,#041b26 100%)}
    .reading{max-width:none}.number{font-size:48px;font-weight:500;letter-spacing:-2px}.number small{font-size:19px;letter-spacing:0}.caption{font-size:9px;letter-spacing:2px;margin-top:12px}
    .history-graph{position:relative;flex:none;overflow:hidden;width:min(var(--graph-width),48%);height:var(--graph-height);min-width:0;max-height:100%;border:1px solid color-mix(in srgb,var(--accent) 35%,#082b39);border-radius:8px;background-color:#041b28;box-shadow:inset 0 0 18px #00131c,0 0 12px color-mix(in srgb,var(--accent) 10%,transparent)}
    .history-graph.grid{background-image:linear-gradient(#27c8e113 1px,transparent 1px),linear-gradient(90deg,#27c8e113 1px,transparent 1px);background-size:14px 14px}
    .history-graph.diamonds{background-image:repeating-linear-gradient(45deg,transparent 0 13px,#27c8e10f 13px 14px,transparent 14px 27px),repeating-linear-gradient(-45deg,transparent 0 13px,#27c8e10f 13px 14px,transparent 14px 27px)}
    .history-graph.dots{background-image:radial-gradient(#27c8e126 1px,transparent 1.5px);background-size:12px 12px}
    .history-graph svg{display:block;width:100%;height:100%;filter:drop-shadow(0 0 4px color-mix(in srgb,var(--accent) 50%,transparent))}
    @container(min-width:450px){[data-layout="full"] .history-graph{width:min(var(--graph-width),70%)}}
    .graph-reading{position:absolute;top:8px;left:10px;color:#e8f7fc;font-size:17px;font-weight:700;line-height:1;text-shadow:0 1px 5px #00131c}.graph-reading small{font-size:.6em;margin-left:1px}.graph-empty{position:absolute;left:10px;bottom:8px;color:#7bafbf;font-size:10px}.blink-graph-value .graph-reading{animation:value-pulse 1.1s steps(2,end) infinite}
    [data-layout="compact"] .history-graph,[data-layout="vertical"] .history-graph{align-self:center;width:min(var(--graph-width),calc(100cqw - 20px));height:min(var(--graph-height),45%)}
    [data-layout="compact"] .history-graph{height:min(var(--graph-height),55%)}
    :is([data-layout="summary"],[data-layout="scale"]) .history-graph{width:min(var(--graph-width),48%);height:min(var(--graph-height),90%)}
    [data-grid-rows="2"] .history-graph{height:min(var(--graph-height),70px)}
    [data-small-title][data-grid-rows="2"] .history-graph{height:min(var(--graph-height),55px)}
    [data-layout="compact"] .graph-reading{font-size:12px}
    .detail{align-self:stretch;justify-content:center;gap:0;padding:8px 0 0}.detail-head{display:flex;align-items:center;justify-content:space-between;gap:10px}.detail strong{font-size:34px;line-height:1.1;letter-spacing:-1px}.detail strong small{font-size:16px;letter-spacing:0}.signal{display:flex;align-items:center;gap:10px;white-space:nowrap;font-size:11px;letter-spacing:2px;color:#65a8b9}.signal-label{padding:5px 7px;background:#032330}.live{font-size:12px;letter-spacing:1px}.live i{width:8px;height:8px;margin:0 2px 0 0}
    .bar{margin-top:15px;height:8px;border-color:#095774;background:#01374a}.bar i{box-shadow:0 0 11px var(--accent)}.range{font-size:11px;margin-top:7px;color:#5790a1}.status-block{margin-top:22px;padding:10px 14px 12px;background:linear-gradient(90deg,#00121eaa,transparent);min-height:62px}.status{font-size:11px;letter-spacing:1.5px;color:#91bac5}.status i{width:7px;height:7px}.message{font-size:12px;margin-top:14px}.alert-message{border:0;background:none;padding:0;color:var(--accent)}.unavailable{margin-top:7px}.bottom{margin:10px 0 0;padding:0;height:1px;border-top:1px solid #0c5268}.arrow{display:none}
    .blink-value .number{animation:value-pulse 1.1s steps(2,end) infinite}@keyframes value-pulse{50%{opacity:.14;text-shadow:0 0 14px var(--accent)}}
    .gauge.ticks:before{background:repeating-conic-gradient(from -90deg,var(--accent) 0deg 2deg,transparent 2deg 7deg);-webkit-mask:radial-gradient(transparent 67%,black 68%,black 75%,transparent 76%);mask:radial-gradient(transparent 67%,black 68%,black 75%,transparent 76%)}
    .gauge.dots:before{background:repeating-conic-gradient(from -90deg,var(--accent) 0deg 3deg,transparent 3deg 10deg);-webkit-mask:radial-gradient(transparent 68%,black 69%,black 71%,transparent 72%);mask:radial-gradient(transparent 68%,black 69%,black 71%,transparent 72%)}
    .gauge.arc:before{background:conic-gradient(from -225deg,var(--accent) 0 270deg,transparent 270deg 360deg);-webkit-mask:radial-gradient(transparent 68%,black 69%,black 71%,transparent 72%);mask:radial-gradient(transparent 68%,black 69%,black 71%,transparent 72%)}
    .gauge.arc .track{background:conic-gradient(from -225deg,var(--accent) 0 var(--arc-progress),#173d4a var(--arc-progress) 270deg,transparent 270deg);-webkit-mask:radial-gradient(transparent var(--ring-inner),black var(--ring-inner-solid),black 74%,transparent 75%);mask:radial-gradient(transparent var(--ring-inner),black var(--ring-inner-solid),black 74%,transparent 75%)}
    .gauge.radar:before{background:repeating-conic-gradient(from -90deg,var(--accent) 0deg 1.5deg,transparent 1.5deg 30deg);-webkit-mask:radial-gradient(transparent 60%,black 61%,black 72%,transparent 73%);mask:radial-gradient(transparent 60%,black 61%,black 72%,transparent 73%)}
    .gauge.radar .gauge-core{background:linear-gradient(0deg,transparent 49.5%,color-mix(in srgb,var(--accent) 16%,transparent) 50%,transparent 50.5%),linear-gradient(90deg,transparent 49.5%,color-mix(in srgb,var(--accent) 16%,transparent) 50%,transparent 50.5%),radial-gradient(circle,#05212e,#00141d 72%)}
    .gauge.halo:before{background:conic-gradient(var(--accent),transparent 35%,var(--accent) 65%,transparent);-webkit-mask:radial-gradient(transparent 67%,black 68%,black 70%,transparent 71%);mask:radial-gradient(transparent 67%,black 68%,black 70%,transparent 71%)}
    .gauge.halo .gauge-core{box-shadow:0 0 0 7px color-mix(in srgb,var(--accent) 10%,transparent),0 0 0 13px color-mix(in srgb,var(--accent) 8%,transparent),inset 0 0 22px color-mix(in srgb,var(--accent) 14%,transparent)}
    .gauge.ring:before,.gauge.ring:after{display:none}.gauge.ring .gauge-core{box-shadow:inset 0 0 14px #082b39}
    .gauge.turbine:before{inset:2%;border:0;background:repeating-conic-gradient(from -90deg,transparent 0deg 14deg,#041b26 14deg 20deg),conic-gradient(from -90deg,var(--accent) 0 var(--progress),#0b3a47 var(--progress));-webkit-mask:radial-gradient(transparent 46%,black 47%,black 69%,transparent 70%);mask:radial-gradient(transparent 46%,black 47%,black 69%,transparent 70%);opacity:.92}
    .gauge.turbine:after{inset:25%;border:1px solid color-mix(in srgb,var(--accent) 70%,transparent);box-shadow:0 0 12px color-mix(in srgb,var(--accent) 25%,transparent)}
    .gauge.turbine .track{inset:0;-webkit-mask:radial-gradient(transparent 70%,black 71%,black 76%,transparent 77%);mask:radial-gradient(transparent 70%,black 71%,black 76%,transparent 77%)}
    .gauge.turbine .gauge-core{inset:28%;box-shadow:inset 0 0 20px color-mix(in srgb,var(--accent) 16%,transparent)}
    .gauge.concentric:before{inset:0;border:0;background:conic-gradient(from -90deg,var(--accent) 0 66deg,transparent 66deg 72deg,var(--accent) 72deg 180deg,transparent 180deg 186deg,var(--accent) 186deg 300deg,transparent 300deg 306deg,var(--accent) 306deg);-webkit-mask:radial-gradient(transparent 77%,black 78%,black 80%,transparent 81%);mask:radial-gradient(transparent 77%,black 78%,black 80%,transparent 81%)}
    .gauge.concentric:after{inset:14%;border:2px solid color-mix(in srgb,var(--accent) 50%,transparent);box-shadow:inset 0 0 0 7px #041b26,inset 0 0 0 9px color-mix(in srgb,var(--accent) 35%,transparent),0 0 10px color-mix(in srgb,var(--accent) 20%,transparent)}
    .gauge.concentric .track{inset:4%;-webkit-mask:radial-gradient(transparent 62%,black 63%,black 69%,transparent 70%);mask:radial-gradient(transparent 62%,black 63%,black 69%,transparent 70%)}
    .gauge.concentric .gauge-core{inset:27%;box-shadow:inset 0 0 16px color-mix(in srgb,var(--accent) 15%,transparent)}
    .gauge.spokes:before{inset:0;border:0;background:repeating-conic-gradient(from -90deg,transparent 0deg 1.5deg,#041b26 1.5deg 7.5deg),conic-gradient(from -90deg,var(--accent) 0 var(--progress),#0b3a47 var(--progress));-webkit-mask:radial-gradient(transparent 47%,black 48%,black 72%,transparent 73%);mask:radial-gradient(transparent 47%,black 48%,black 72%,transparent 73%);opacity:.9}
    .gauge.spokes:after{inset:25%;border:1px solid color-mix(in srgb,var(--accent) 75%,transparent);box-shadow:0 0 10px color-mix(in srgb,var(--accent) 30%,transparent)}
    .gauge.spokes .track{inset:0;-webkit-mask:radial-gradient(transparent 76%,black 77%,black 80%,transparent 81%);mask:radial-gradient(transparent 76%,black 77%,black 80%,transparent 81%)}
    .gauge.spokes .gauge-core{inset:26%;box-shadow:inset 0 0 14px color-mix(in srgb,var(--accent) 18%,transparent)}
    .leak-top{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}.leak-card .title{flex:1;min-width:0;font-style:italic;text-transform:uppercase;letter-spacing:.6px;color:var(--accent);margin-bottom:0}.leak-main{display:flex;align-items:center;gap:20px;margin-top:5px}.leak-gauge{width:188px;height:188px}.leak-gauge .track{display:none}.leak-gauge.ring .track,.leak-gauge.arc .track,.leak-gauge.orbit .track{display:block}.leak-card.ring-zero .track{display:none}.leak-gauge .gauge-core{inset:18px;background:radial-gradient(circle at 35% 30%,#08245a,#020d34 75%);box-shadow:inset 0 0 18px color-mix(in srgb,var(--accent) 14%,transparent)}.leak-icon{position:relative;z-index:1;width:103px;height:103px;color:var(--accent)}.leak-icon svg{width:100%;height:100%;fill:currentColor}.leak-gauge.blink-icon .leak-icon{animation:value-pulse 1.1s steps(2,end) infinite}.leak-detail{flex:1;min-width:0;display:flex;flex-direction:column;gap:13px}.leak-live{align-self:flex-end;font-size:11px;color:#a1c5ce;letter-spacing:1px}.leak-live i{display:inline-block;width:7px;height:7px;margin-right:7px;border-radius:50%;background:var(--accent);box-shadow:0 0 10px var(--accent)}.leak-state{font-size:20px;font-weight:700;font-style:italic;color:var(--accent);line-height:1.25;overflow-wrap:anywhere}.leak-state svg{width:22px;height:22px;vertical-align:-5px;margin-right:7px;fill:none;stroke:currentColor;stroke-width:2}.leak-segments{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:3px;border-top:2px solid var(--accent);padding-top:4px}.leak-segments i{height:17px;background:color-mix(in srgb,var(--accent) 21%,#00202a)}.leak-card.is-wet .leak-segments i{background:color-mix(in srgb,var(--accent) 80%,#00202a);box-shadow:0 0 7px color-mix(in srgb,var(--accent) 35%,transparent)}.leak-message{color:var(--accent);font-size:11px;overflow-wrap:anywhere}.leak-card .sound-button{align-self:flex-start;margin-top:0}.leak-card .bottom{margin-top:10px}
    .battery{--battery-color:#37d477;position:relative;display:inline-flex;justify-content:center;align-items:center;min-width:50px;height:25px;padding:0 5px;border:1px solid var(--battery-color);border-radius:3px;background:linear-gradient(90deg,color-mix(in srgb,var(--battery-color) 35%,#051824) var(--battery-level),color-mix(in srgb,var(--battery-color) 15%,#051824) var(--battery-level));color:var(--battery-color);font-size:10px;font-weight:700;box-shadow:0 0 8px color-mix(in srgb,var(--battery-color) 25%,transparent);white-space:nowrap}.battery:after{content:"";position:absolute;right:-4px;top:50%;transform:translateY(-50%);width:3px;height:9px;background:currentColor;border-radius:0 2px 2px 0}
    .battery-low{--battery-color:#ffad43}
    .battery-unknown{--battery-color:#91a6ad}
    .battery-critical{--battery-color:#ff536f;animation:battery-pulse 1s ease-in-out infinite}
    @keyframes battery-pulse{50%{opacity:.45;box-shadow:0 0 2px var(--battery-color)}}
    @container(max-width:420px){.leak-card .title{font-size:17px}.leak-main{gap:9px}.leak-gauge{width:138px;height:138px}.leak-icon{width:76px;height:76px}.leak-detail{gap:9px}.leak-state{font-size:15px}.leak-segments i{height:12px}.battery{min-width:42px;height:21px;font-size:9px}}
    @container(max-width:320px){.leak-gauge{width:112px;height:112px}.leak-icon{width:61px;height:61px}.leak-state{font-size:13px}.leak-live{font-size:9px}.leak-segments i{height:9px}}
    @container(max-width:420px){ha-card{padding:17px 17px 9px}.title{font-size:18px}.main{gap:10px}.gauge{width:142px;height:142px}.number{font-size:34px}.number small{font-size:14px}.caption{font-size:7px;margin-top:8px}.detail strong{font-size:26px}.detail strong small{font-size:12px}.signal{font-size:8px;letter-spacing:1px;gap:5px}.signal-label{padding:4px}.live{font-size:9px}.bar{margin-top:11px}.status-block{margin-top:14px;padding:8px 4px;min-height:54px}.status{font-size:9px}.message{font-size:10px;margin-top:9px}}
    @container(max-width:320px){.gauge{width:116px;height:116px}.number{font-size:28px}.signal-label{display:none}.detail strong{font-size:22px}.range{font-size:9px}.title{font-size:16px}}
    @media(prefers-reduced-motion:reduce){.blink-value .number,.blink-icon .leak-icon,.alert,.alert-message,.battery-critical{animation:none}}
    .telemetry{display:inline-flex;align-items:center;gap:9px;white-space:nowrap;padding-right:3px}.leak-detail>.telemetry{align-self:flex-end}.telemetry .battery{min-width:33px;height:15px;padding:0 3px;font-size:9px}.telemetry .battery:after{height:6px}
    .extra-indicator{display:inline-flex;align-items:center;gap:2px;min-width:0;max-width:110px;color:var(--accent);font-size:10px;font-weight:700;line-height:1.1}.extra-indicator svg{flex:none;width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}.extra-value{min-width:0;overflow:hidden;text-overflow:ellipsis}.extra-value small{font-size:.85em;margin-left:1px}
    .network{display:inline-flex;color:#38dc9c}.network.offline{color:#ff536f}.network svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round}
    .packet-age{display:block;margin-top:5px;color:#91bac5;font-size:10px;font-variant-numeric:tabular-nums;text-align:right}
    @container(max-width:360px){.detail-head{flex-wrap:wrap;gap:5px}}
    ha-card[data-fixed-rows]{height:100%;overflow:hidden}

    ha-card:is([data-layout="compact"],[data-layout="summary"],[data-layout="scale"]){
      display:flex;flex-direction:column;justify-content:center;padding:9px 12px 7px;
    }
    :is([data-layout="compact"],[data-layout="summary"],[data-layout="scale"]) :is(.title,.leak-top,.caption,.detail-head>strong,.signal-label){display:none}
    :is([data-layout="compact"],[data-layout="summary"],[data-layout="scale"]) .gauge{
      width:clamp(56px,43cqw,120px);height:auto;aspect-ratio:1;
    }
    :is([data-layout="compact"],[data-layout="summary"],[data-layout="scale"]) .gauge:after{inset:10%}
    :is([data-layout="compact"],[data-layout="summary"],[data-layout="scale"]) .gauge-core{inset:13%}
    :is([data-layout="compact"],[data-layout="summary"],[data-layout="scale"]) .track{inset:6%}
    :is([data-layout="compact"],[data-layout="summary"],[data-layout="scale"]) .number{font-size:clamp(14px,9cqw,29px);letter-spacing:-.6px}
    :is([data-layout="compact"],[data-layout="summary"],[data-layout="scale"]) .number small{font-size:.55em}
    :is([data-layout="compact"],[data-layout="summary"],[data-layout="scale"]) .leak-icon{display:block;width:55%;height:55%}
    :is([data-layout="compact"],[data-layout="summary"]) :is(.bar,.range,.status-block,.leak-state,.leak-segments,.leak-message){display:none}
    [data-layout="compact"] :is(.main,.leak-main){display:flex;flex-direction:column;align-items:center;gap:7px;margin:0}
    [data-layout="compact"] :is(.detail,.detail-head,.leak-detail){display:contents}
    [data-layout="compact"] .gauge{width:clamp(48px,calc(100cqw - 20px),118px)}
    [data-layout="compact"] .number{font-size:clamp(14px,18cqw,28px)}
    [data-layout="compact"] :is(.bottom,.packet-age){display:none}
    [data-layout="compact"] .leak-detail>.telemetry{align-self:center}
    :is([data-layout="summary"],[data-layout="scale"]) :is(.main,.leak-main){gap:8px;margin:0}
    :is([data-layout="summary"],[data-layout="scale"]) .detail{padding:0}
    :is([data-layout="summary"],[data-layout="scale"]) .detail-head{justify-content:flex-end}
    [data-layout="scale"] :is(.bar,.range,.status-block,.message){margin-top:5px}
    [data-layout="scale"] .status-block{min-height:0;padding:4px}
    [data-layout="scale"] :is(.status,.message,.leak-message){font-size:9px;letter-spacing:0}
    [data-layout="scale"] .leak-detail{gap:5px}
    [data-layout="scale"] .leak-segments i{height:8px}
    :is([data-layout="summary"],[data-layout="scale"]) .bottom{margin-top:5px}
    [data-layout="vertical"]{display:flex;flex-direction:column;padding:9px 10px 6px}
    [data-layout="vertical"] :is(.main,.leak-main){display:flex;flex-direction:column;align-items:stretch;gap:4px;margin:0;min-height:0}
    [data-layout="vertical"] .gauge{align-self:center;width:min(112px,calc(100cqw - 20px));height:auto;aspect-ratio:1}
    [data-layout="vertical"] .gauge:after{inset:10%}
    [data-layout="vertical"] .gauge-core{inset:13%}
    [data-layout="vertical"] .track{inset:6%}
    [data-layout="vertical"] .number{font-size:clamp(18px,17cqw,28px)}
    [data-layout="vertical"] .number small{font-size:.5em}
    [data-layout="vertical"] .caption{display:none}
    [data-layout="vertical"] .leak-icon{width:55%;height:55%}
    [data-layout="vertical"] .detail{padding:0}
    [data-layout="vertical"] .detail-head{justify-content:flex-end}
    [data-layout="vertical"] .detail-head>strong{display:none}
    [data-layout="vertical"] :is(.bar,.range,.status-block,.message,.bottom){margin-top:4px}
    [data-layout="vertical"] .status-block{min-height:0;padding:4px}
    [data-layout="vertical"] .leak-detail{gap:5px}
    [data-layout="vertical"] .leak-detail>.telemetry{align-self:flex-end}
    [data-layout="vertical"] .leak-state{font-size:13px}
    [data-layout="vertical"] .leak-segments i{height:8px}
    [data-layout="vertical"] .packet-age{margin-top:auto}
    [data-layout="vertical"][data-grid-rows="4"] :is(.title,.leak-top,.message,.leak-message,.signal-label){display:none}
    [data-layout="vertical"][data-grid-rows="4"] .gauge{width:min(98px,calc(100cqw - 20px))}
    [data-grid-rows="2"] .gauge{width:min(80px,calc(100cqw - 20px));height:auto;aspect-ratio:1}
    [data-grid-rows="2"] .number{font-size:clamp(14px,7cqw,20px)}
    [data-grid-rows="2"] :is(.bottom,.packet-age){display:none}
    [data-grid-rows="2"][data-layout="compact"] :is(.main,.leak-main){gap:3px}
    [data-grid-rows="2"][data-layout="compact"] .gauge{width:min(74px,calc(100cqw - 20px))}
    @container(max-width:320px){
      [data-layout="full"] :is(.main,.leak-main){flex-direction:column;align-items:stretch;gap:10px}
      [data-layout="full"] .gauge{align-self:center;max-width:100%;height:auto;aspect-ratio:1}
      [data-layout="full"] .detail{padding:0}
      [data-layout="full"] .detail-head>strong{display:none}
      [data-layout="full"] .detail-head{justify-content:flex-end}
      [data-layout="full"] .status-block{margin-top:7px;min-height:0}
      [data-layout="full"] .title{overflow-wrap:anywhere}
    }
    @container(max-width:150px){
      ha-card[data-layout="full"]{padding:8px}
      [data-layout="full"] :is(.main,.leak-main,.leak-detail){gap:5px}
      [data-layout="full"] .gauge{width:80px}
      [data-layout="full"] .gauge:after{inset:10%}
      [data-layout="full"] .gauge-core{inset:15%}
      [data-layout="full"] .track{inset:6%}
      [data-layout="full"] .leak-icon{width:42px;height:42px}
      [data-layout="full"] .number{font-size:20px}
      [data-layout="full"] .number small{font-size:10px}
      [data-layout="full"] .caption{display:none}
      [data-layout="full"] :is(.bar,.range,.bottom){margin-top:5px}
      [data-layout="full"] .status-block{padding:5px 3px}
    }
    ha-card[data-layout]{--layout-number-size:48px;--circle-width-cap:43cqi}
    ha-card:is([data-layout="compact"],[data-layout="vertical"]){--circle-width-cap:calc(100cqi - 20px)}
    ha-card:is([data-layout="compact"],[data-layout="summary"],[data-layout="scale"]){--layout-number-size:clamp(14px,9cqi,29px)}
    ha-card[data-layout="compact"]{--layout-number-size:clamp(14px,18cqi,28px)}
    ha-card[data-layout="vertical"]{--layout-number-size:clamp(18px,17cqi,28px)}
    ha-card[data-grid-rows="2"]{--layout-number-size:clamp(14px,7cqi,20px)}
    @container(max-width:420px){ha-card[data-layout="full"]{--layout-number-size:34px}}
    @container(max-width:320px){ha-card[data-layout="full"]{--layout-number-size:28px;--circle-width-cap:calc(100cqi - 20px)}}
    ha-card[data-layout] .gauge{width:min(var(--circle-size),var(--circle-cap),var(--circle-width-cap));height:auto;aspect-ratio:1}
    ha-card[data-layout] .reading{display:grid;place-items:center;width:100%;height:100%}
    ha-card[data-layout] .number{font-size:min(var(--circle-font-size),var(--layout-number-size))}
    ha-card[data-layout] .leak-icon{width:55%;height:55%}
    .sensor-health{display:inline-flex;color:#38dc9c}
    .sensor-health.warning{color:#ffad43}
    .sensor-health.danger{color:#ff536f;animation:sensor-pulse 1s ease-in-out infinite}
    .sensor-health.unknown{color:#91a6ad}
    .sensor-health svg{width:18px;height:18px;overflow:visible}
    .sensor-health rect{fill:currentColor}
    .sensor-health path{fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round}
    @keyframes sensor-pulse{50%{opacity:.25}}
    ha-card .sound-button{display:flex;align-items:center;justify-content:center;width:28px;height:28px;margin:8px 0 0 auto;padding:0}
    ha-card .sound-button svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
    ha-card .telemetry{gap:4px;padding-right:0;max-width:100%;align-self:flex-start;flex-wrap:wrap;row-gap:2px}
    ha-card .telemetry .sound-button{display:flex;flex:none;align-self:center;width:22px;height:22px;margin:0;padding:0}
    ha-card .telemetry .sound-button svg{width:15px;height:15px}
    ha-card .detail-head{justify-content:space-between}
    ha-card .detail-head>strong{margin-left:auto}
    ha-card[data-layout="compact"] .telemetry{align-self:flex-start}
    ha-card .leak-detail>.telemetry{align-self:flex-start}
    ha-card .title,ha-card.leak-card .title{color:var(--title-color);text-align:center}
    ha-card[data-custom-title-size] .title,ha-card.leak-card[data-custom-title-size] .title{font-size:var(--title-size)}
    ha-card[data-layout="vertical"][data-custom-title-size] .title{font-size:min(var(--title-size),18px)}
    ha-card.title-at-bottom{display:flex;flex-direction:column}
    ha-card.title-at-bottom .title-bottom{margin-top:auto;max-width:100%;overflow-wrap:anywhere}
    ha-card.leak-card .title-bottom{flex:none}
    ha-card[data-layout="vertical"].title-at-bottom .packet-age{margin-top:5px}
    ha-card.leak-card:not(.ring-zero) .leak-gauge:is(.turbine,.concentric,.spokes) .track{display:block}
    ha-card[data-small-title]{justify-content:flex-start}
    ha-card[data-small-title] .title{display:block;max-width:100%;font-size:clamp(10px,6cqi,16px);line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    ha-card[data-small-title] .leak-top{display:flex}
    ha-card[data-small-title][data-custom-title-size] .title{font-size:min(var(--title-size),clamp(10px,6cqi,16px))}
    ha-card[data-small-title][data-grid-rows="2"]{--circle-width-cap:60px}
    ha-card[data-small-title][data-grid-rows="3"]{--circle-width-cap:80px}
    ha-card[data-small-title][data-grid-rows="2"][data-layout="compact"]{--circle-width-cap:48px;padding:5px 8px 4px}
    ha-card[data-small-title][data-grid-rows="2"][data-layout="compact"] .gauge{width:48px}
    ha-card[data-small-title][data-grid-rows="2"][data-layout="compact"] .main{gap:2px}
    ha-card.graph-card[data-fixed-rows]{display:flex;flex-direction:column;justify-content:flex-start}
    ha-card.graph-card[data-fixed-rows] .title{flex:none}
    ha-card.graph-card[data-fixed-rows] .main{display:flex;flex:1;min-height:0;align-items:stretch;gap:10px}
    ha-card.graph-card[data-fixed-rows] .history-graph{flex:1 1 var(--graph-width);align-self:stretch;width:auto;height:100%;min-width:0;min-height:0;max-height:none}
    ha-card.graph-card[data-fixed-rows] .detail{flex:0 0 152px;align-self:stretch;justify-content:flex-start;min-width:0;overflow:hidden;padding:0}
    ha-card.graph-card[data-fixed-rows] .detail-head{display:flex;flex-direction:column;align-items:stretch;justify-content:flex-start;gap:6px;min-width:0}
    ha-card.graph-card[data-fixed-rows] .detail-head>strong{display:block;margin:0;max-width:100%;font-size:clamp(18px,3.5cqi,30px);line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    ha-card.graph-card[data-fixed-rows] .bar{width:100%;margin-top:9px}
    ha-card.graph-card[data-fixed-rows] .status-block{min-height:0;margin-top:12px;padding:6px 3px;overflow:hidden}
    ha-card.graph-card[data-fixed-rows] .message{margin-top:6px}
    ha-card.graph-card[data-fixed-rows] .bottom{flex:none;margin-top:6px}
    ha-card.graph-card[data-fixed-rows] .packet-age{flex:none;height:18px;margin-top:2px;font-size:13px;line-height:18px}
    ha-card.graph-card[data-grid-rows="2"] .main,ha-card.graph-card[data-layout="compact"] .main,ha-card.graph-card[data-layout="summary"] .main{flex-direction:column;align-items:stretch;gap:3px}
    ha-card.graph-card[data-grid-rows="2"] .history-graph,ha-card.graph-card[data-layout="compact"] .history-graph,ha-card.graph-card[data-layout="summary"] .history-graph{flex:1 1 auto;align-self:stretch;width:100%;height:auto;min-height:30px}
    ha-card.graph-card[data-grid-rows="2"] .detail,ha-card.graph-card[data-layout="compact"] .detail,ha-card.graph-card[data-layout="summary"] .detail{display:flex;flex:0 0 auto;align-self:stretch;overflow:visible}
    ha-card.graph-card[data-grid-rows="2"] .detail-head,ha-card.graph-card[data-layout="compact"] .detail-head,ha-card.graph-card[data-layout="summary"] .detail-head{display:flex;flex-direction:row;justify-content:center;align-items:center;width:100%;gap:0}
    ha-card.graph-card:is([data-layout="compact"],[data-layout="summary"],[data-layout="scale"]) .detail-head>strong{display:none}
    ha-card.graph-card[data-grid-rows="2"] .detail-head>strong{display:none}
    ha-card.graph-card[data-layout="compact"] .detail-head .telemetry,ha-card.graph-card[data-layout="summary"] .detail-head .telemetry{align-self:center}
    ha-card.graph-card[data-layout="compact"] .telemetry{gap:2px;justify-content:center}
    ha-card.graph-card[data-layout="compact"] .network svg,ha-card.graph-card[data-layout="compact"] .sensor-health svg{width:14px;height:14px}
    ha-card.graph-card[data-layout="compact"] .telemetry .battery{min-width:26px;height:13px;padding:0 2px;font-size:7px}
    ha-card.graph-card[data-layout="compact"] .telemetry .battery:after{height:5px}
    ha-card.graph-card[data-layout="compact"] .telemetry .sound-button{width:18px;height:18px}
    ha-card.graph-card[data-layout="compact"] .telemetry .sound-button svg{width:13px;height:13px}
    ha-card.graph-card[data-layout="compact"] .extra-indicator{font-size:8px;max-width:75px}
    ha-card.graph-card[data-layout="compact"] .extra-indicator svg{width:12px;height:12px}
    ha-card.graph-card[data-layout="scale"] .detail{flex-basis:148px}
    ha-card.graph-card[data-layout="scale"] .detail-head{flex-direction:column;align-items:stretch}
    ha-card.graph-card[data-layout="scale"] .bar{width:100%}
    @container(max-width:420px){ha-card.graph-card[data-layout="full"][data-fixed-rows] .main{flex-direction:column;gap:5px}ha-card.graph-card[data-layout="full"][data-fixed-rows] .detail{flex:0 0 auto;max-height:100px}ha-card.graph-card[data-layout="full"][data-fixed-rows] .history-graph{flex:1 1 auto;width:100%;height:auto;min-height:40px}}
    @media(prefers-reduced-motion:reduce){.sensor-health.danger{animation:none}}
  `;

  class CardFuture extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._config = null;
      this._hass = null;
      this._hasSeenHass = false;
      this._lastThresholdIndex = -1;
      this._lastLeakState = "unavailable";
      this._soundArmed = true;
      this._alarmTimer = null;
      this._alarmToken = 0;
      this._pendingAlarm = null;
      this._activeOscillators = new Set();
      this._sensorAt = NaN;
      this._sensorSource = null;
      this._sensorPacketCount = undefined;
      this._sensorAvailable = false;
      this._graphPoints = [];
      this._graphKey = "";
      this._graphFetchedAt = 0;
      this._graphRequest = null;
    }

    static getStubConfig(hass, entities = [], entitiesFallback = []) {
      const candidates = [...entities, ...entitiesFallback, ...Object.keys(hass?.states || {})];
      return { entity: candidates.find(isNumericEntity) || "sensor.example", min: 0, max: 100, direction: "below", thresholds: [] };
    }

    static getConfigElement() { return document.createElement(EDITOR_TAG); }
    getCardSize() { return 3; }
    getGridOptions() { return { columns: 12, rows: "auto", min_columns: MIN_GRID_SIZE, min_rows: MIN_GRID_ROWS }; }

    connectedCallback() {
      soundCards.add(this);
      installAudioGestureHook();
      this._updatePacketAge();
      this._ageTimer = setInterval(() => this._updatePacketAge(), 500);
      this._graphTimer = setInterval(() => this._loadGraphHistory(), 120000);
      this._loadGraphHistory();
    }

    disconnectedCallback() { soundCards.delete(this); clearInterval(this._ageTimer); clearInterval(this._graphTimer); this._stopAlarmSound(); }

    setConfig(config) {
      this._stopAlarmSound();
      this._config = normalizeConfig(config);
      this._hasSeenHass = false;
      this._lastThresholdIndex = -1;
      this._lastLeakState = "unavailable";
      this._sensorAt = NaN;
      this._sensorSource = null;
      this._sensorPacketCount = undefined;
      this._sensorAvailable = false;
      const graphKey = `${this._config.entity}:${this._config.graph_hours}`;
      if (graphKey !== this._graphKey) {
        this._graphKey = graphKey;
        this._graphPoints = [];
        this._graphFetchedAt = 0;
        this._graphRequest = null;
      }
      this._render();
      this._loadGraphHistory();
      if (this._hass) this.hass = this._hass;
    }

    set hass(hass) {
      const previousHass = this._hass;
      this._hass = hass;
      if (this._config) {
        const { entity } = this._config;
        const ids = telemetryIds(this._config);
        if (this._hasSeenHass && [entity, ids.source, ids.battery, ids.connection, this._config.extra_entity].every((id) => previousHass?.states?.[id] === hass?.states?.[id])) return;
        if (this._config.mode === "leak") {
          const state = leakState(hass?.states?.[this._config.state_entity || this._config.entity]?.state, this._config.leak_invert);
          if (state !== this._lastLeakState) {
            this._stopAlarmSound();
            if (state === "wet" && this._config.leak_sound_enabled) {
              this._startAlarmSound(this._config.leak_sound, this._config.leak_sound_repeats);
            }
          }
          this._lastLeakState = state;
        } else {
          const reading = evaluate(this._config, hass?.states?.[this._config.entity]?.state);
          const index = reading.threshold ? this._config.thresholds.indexOf(reading.threshold) : -1;
          if (index !== this._lastThresholdIndex) {
            this._stopAlarmSound();
            if (reading.threshold?.sound_enabled) {
              this._startAlarmSound(reading.threshold.sound, reading.threshold.sound_repeats);
            }
          }
          this._lastThresholdIndex = index;
        }
        this._hasSeenHass = true;
      }
      this._render();
      this._loadGraphHistory();
    }

    async _loadGraphHistory() {
      const config = this._config;
      if (config?.mode !== "numeric" || config.indicator_type !== "graph" || !this._hass?.callApi || this._graphRequest || Date.now() - this._graphFetchedAt < 120000) return;
      const key = `${config.entity}:${config.graph_hours}`;
      const end = new Date(), start = new Date(end.getTime() - config.graph_hours * 3600000);
      const path = `history/period/${encodeURIComponent(start.toISOString())}?filter_entity_id=${encodeURIComponent(config.entity)}&end_time=${encodeURIComponent(end.toISOString())}&minimal_response&no_attributes`;
      this._graphFetchedAt = Date.now();
      let request;
      try { request = Promise.resolve(this._hass.callApi("GET", path)); }
      catch (_) { return; }
      this._graphRequest = request;
      try {
        const history = await request;
        if (this._graphKey === key && this._graphRequest === request) {
          this._graphPoints = parseGraphHistory(history);
          this._render();
        }
      } catch (_) {
        // A disabled recorder or a temporary API error leaves the current value visible.
      } finally {
        if (this._graphRequest === request) this._graphRequest = null;
      }
    }

    _stopAlarmSound() {
      clearTimeout(this._alarmTimer);
      this._alarmTimer = null;
      this._alarmToken += 1;
      this._pendingAlarm = null;
      for (const oscillator of this._activeOscillators) {
        try { oscillator.stop(audioContext?.currentTime || 0); } catch (_) { /* Already stopped. */ }
      }
      this._activeOscillators.clear();
    }

    _hasSoundConfigured() {
      return Boolean(this._config && (this._config.mode === "leak" ? this._config.leak_sound_enabled : this._config.thresholds.some((threshold) => threshold.sound_enabled)));
    }

    _currentAlarm() {
      if (!this._config || !this._hass) return null;
      if (this._config.mode === "leak") {
        const state = leakState(this._hass.states?.[this._config.state_entity || this._config.entity]?.state, this._config.leak_invert);
        return state === "wet" && this._config.leak_sound_enabled ? { name: this._config.leak_sound, repeats: this._config.leak_sound_repeats } : null;
      }
      const threshold = evaluate(this._config, this._hass.states?.[this._config.entity]?.state).threshold;
      return threshold?.sound_enabled ? { name: threshold.sound, repeats: threshold.sound_repeats } : null;
    }

    _resumePendingAlarm() {
      const pending = this._pendingAlarm;
      if (pending && pending.token === this._alarmToken && this._soundArmed && audioContext?.state === "running") pending.start();
    }

    _startAlarmSound(name, repeats) {
      if (!this._soundArmed) return;
      this._stopAlarmSound();
      const token = this._alarmToken;
      let remaining = repeats === "continuous" ? Infinity : repeats;
      const playNext = () => {
        if (!this._soundArmed || token !== this._alarmToken || remaining <= 0) return;
        if (!playSound(name, this._activeOscillators)) {
          this._pendingAlarm = { token, start: playNext };
          void unlockAudio().then((ready) => { if (ready) this._resumePendingAlarm(); });
          return;
        }
        this._pendingAlarm = null;
        remaining -= 1;
        if (remaining > 0) this._alarmTimer = setTimeout(playNext, soundDuration(name) + 300);
      };
      playNext();
    }

    _telemetry(available) {
      const config = this._config;
      const ids = telemetryIds(config);
      const states = this._hass?.states;
      const source = states?.[ids.source];
      const link = states?.[ids.connection];
      const online = link || config.connection_entity ? link?.state === "on" : available;
      if (ids.source !== this._sensorSource) {
        this._sensorSource = ids.source;
        this._sensorAt = NaN;
        this._sensorPacketCount = undefined;
      }
      this._sensorAvailable = available;
      const sourceTime = Date.parse(source?.last_reported || source?.last_updated || "");
      if (Number.isFinite(sourceTime)) this._sensorAt = Math.max(Number.isFinite(this._sensorAt) ? this._sensorAt : 0, sourceTime);
      const packetCarrier = source?.attributes?.rf_packet_count !== undefined ? source : link;
      const sensorCount = packetCarrier?.attributes?.rf_packet_count;
      if (sensorCount > 0 && sensorCount !== this._sensorPacketCount) {
        this._sensorPacketCount = sensorCount;
        const reported = Date.parse(packetCarrier.last_updated || "");
        const packetAge = Number(packetCarrier.attributes.rf_packet_age_ms);
        const packetTime = reported - (Number.isFinite(packetAge) && packetAge >= 0 ? packetAge : 0);
        if (Number.isFinite(packetTime)) this._sensorAt = Math.max(Number.isFinite(this._sensorAt) ? this._sensorAt : 0, packetTime);
      }
      const health = sensorHealth(available, this._sensorAt);
      const battery = numberOr(states?.[ids.battery]?.state, null) ??
        numberOr(source?.attributes?.battery_level ?? source?.attributes?.battery, null);
      const packetSource = link || config.connection_entity ? ids.connection : ids.source;
      if (packetSource !== this._packetSource) {
        this._packetSource = packetSource;
        this._packetAt = NaN;
        this._packetCount = undefined;
      }
      const count = link?.attributes?.rf_packet_count;
      const age = link?.attributes?.rf_packet_age_ms;
      if (count !== undefined) {
        if (count === 0) this._packetCount = undefined;
        else if (count !== this._packetCount && count > 0 && typeof age === "number" && age >= 0) {
          this._packetCount = count;
          this._packetAt = Date.parse(link.last_updated) - age;
        }
      } else if (online && (link || available)) {
        const reading = link || source;
        this._packetAt = Date.parse(reading?.last_reported || reading?.last_updated || "");
      }
      const label = link || config.connection_entity ? online ? "Контроллер в сети" : "Нет связи с контроллером" : online ? "Связь доступна" : "Нет связи";
      const hasSound = config.show_sound_indicator && (config.mode === "leak" ? config.leak_sound_enabled : config.thresholds.some((threshold) => threshold.sound_enabled));
      const indicators = `${config.show_network_indicator ? `<span class="network${online ? "" : " offline"}" role="img" aria-label="${label}" title="${label}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9a14 14 0 0 1 18 0M6 13a9 9 0 0 1 12 0m-9 4a4.5 4.5 0 0 1 6 0m-3 4h.01"/>${online ? "" : '<path d="m3 3 18 18"/>'}</svg></span>` : ""}${config.show_sensor_indicator ? `<span class="sensor-health ${health.level}" role="img" aria-label="${health.label}" title="${health.label}"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="5" rx="2.5"/><path d="M9 11a4 4 0 0 0 6 0M6 14a8 8 0 0 0 12 0M3 17a12 12 0 0 0 18 0"/></svg></span>` : ""}${config.show_battery_indicator ? batteryBadge(battery) : ""}`;
      const soundButton = hasSound ? renderSoundButton(this._soundArmed) : "";
      const extra = config.show_extra_indicator ? extraBadge(config.extra_entity, states?.[config.extra_entity], config.extra_icon) : "";
      return indicators || soundButton || extra ? `<span class="telemetry">${indicators}${soundButton}${extra}</span>` : "";
    }

    _updatePacketAge() {
      const indicator = this.shadowRoot.querySelector(".sensor-health");
      if (indicator?.classList && indicator.setAttribute) {
        const health = sensorHealth(this._sensorAvailable, this._sensorAt);
        const className = `sensor-health ${health.level}`;
        if (indicator.className !== className) {
          indicator.className = className;
          indicator.setAttribute("aria-label", health.label);
          indicator.setAttribute("title", health.label);
        }
      }
      const element = this.shadowRoot.querySelector(".packet-age");
      if (!element) return;
      const seconds = Math.max(0, Math.floor((Date.now() - this._packetAt) / 1000));
      const text = `Обновлено ${formatPacketAge(seconds)}`;
      if (element.textContent !== text) element.textContent = text;
    }

    async _toggleSound() {
      if (this._soundArmed) {
        this._soundArmed = false;
        this._stopAlarmSound();
      } else {
        this._soundArmed = true;
        const alarm = this._currentAlarm();
        if (alarm) this._startAlarmSound(alarm.name, alarm.repeats);
        else void unlockAudio();
      }
      this._render();
    }

    _render() {
      if (!this._config) return;
      if (this._config.mode === "leak") { this._renderLeak(); return; }
      const config = this._config;
      const entity = this._hass?.states?.[config.entity];
      const reading = evaluate(config, entity?.state);
      const active = reading.threshold;
      const alert = reading.available && Boolean(active?.alert);
      const blinkValue = reading.available && Boolean(active?.blink_value);
      const unit = config.unit !== undefined && config.unit !== "" ? String(config.unit) : String(entity?.attributes?.unit_of_measurement || "");
      const name = config.name || entity?.attributes?.friendly_name || config.entity;
      const message = reading.available ? String(active?.message || (alert ? "Опасный порог достигнут" : "")) : "";
      const status = !reading.available ? "НЕТ ДАННЫХ" : alert ? "ТРЕБУЕТ ВНИМАНИЯ" : active ? "ПОРОГ ДОСТИГНУТ" : "";
      const displayValue = reading.available ? Number.isInteger(reading.value) ? String(reading.value) : String(Math.round(reading.value * 10) / 10) : "—";
      const graphPoints = [...this._graphPoints];
      const currentTime = Date.parse(entity?.last_changed || entity?.last_updated || "");
      if (reading.available && Number.isFinite(currentTime) && (!graphPoints.length || currentTime > graphPoints.at(-1).t)) graphPoints.push({ t: currentTime, v: reading.value });
      const indicator = config.indicator_type === "graph" ? renderGraph(config, graphPoints, reading, displayValue, unit) : `<div class="gauge ${config.style} ${blinkValue ? "blink-value" : ""}"><div class="track"></div><div class="gauge-core"></div><div class="reading"><span class="number">${escapeHtml(displayValue)}<small>${escapeHtml(unit)}</small></span></div></div>`;
      const canOpen = Boolean(this._hass && entity);
      const bottomTitle = config.show_title && config.title_position === "bottom";
      const title = config.show_title ? `<div class="title${bottomTitle ? " title-bottom" : ""}">${escapeHtml(name)}</div>` : "";
      const unavailableMessage = !reading.available ? `<div class="message unavailable">${entity ? "Датчик недоступен или его значение не число" : "Сущность не найдена: " + escapeHtml(config.entity)}</div>` : "";
      const statusBlock = status || message || unavailableMessage ? `<div class="status-block">${status ? `<span class="status"><i></i>${status}</span>` : ""}${message ? `<div class="message ${alert ? "alert-message" : ""}" ${alert ? 'role="alert"' : ""}>${escapeHtml(message)}</div>` : ""}${unavailableMessage}</div>` : "";
      const linearIndicator = config.show_linear_indicator ? `<span class="bar"><i></i></span><span class="range">${config.min} — ${config.max} ${escapeHtml(unit)}</span>` : "";
      const packetAge = config.show_updates ? '<small class="packet-age"></small>' : "";
      this.shadowRoot.innerHTML = `<style>${CARD_CSS}</style><ha-card ${layoutAttributes(config)}${smallTitleAttribute(config)}${config.title_size !== null ? " data-custom-title-size" : ""} class="${config.indicator_type === "graph" ? "graph-card " : ""}${alert ? "alert " : ""}${canOpen ? "clickable " : ""}${config.ring_thickness === 0 ? "ring-zero " : ""}${bottomTitle ? "title-at-bottom" : ""}" style="${circleStyle(config)}--accent:${reading.color};--title-color:${config.title_color || "#e8f7fc"};${config.title_size !== null ? `--title-size:${config.title_size}px;` : ""}--progress:${reading.percent}%;--arc-progress:${reading.percent * 2.7}deg;--ring-inner:${72 - config.ring_thickness * 2}%;--ring-inner-solid:${73 - config.ring_thickness * 2}%" ${canOpen ? 'tabindex="0" role="button"' : ""} aria-label="${escapeHtml(name)}: ${escapeHtml(displayValue)} ${escapeHtml(unit)}. ${status || "Данные получены"}">
        ${bottomTitle ? "" : title}
        <div class="main">${indicator}<div class="detail"><div class="detail-head">${this._telemetry(reading.available)}<strong>${escapeHtml(displayValue)}<small>${escapeHtml(unit)}</small></strong></div>${config.label && config.label !== "SENSOR / LIVE" ? `<span class="signal-label">${escapeHtml(config.label)}</span>` : ""}${linearIndicator}${statusBlock}</div></div><div class="bottom"></div>${packetAge}${bottomTitle ? title : ""}
      </ha-card>`;
      this._updatePacketAge();
      const soundButton = this.shadowRoot.querySelector(".sound-button");
      if (soundButton) {
        soundButton.addEventListener("click", (event) => { event.stopPropagation(); void this._toggleSound(); });
        soundButton.addEventListener("keydown", (event) => event.stopPropagation());
      }
      if (canOpen) {
        const card = this.shadowRoot.querySelector("ha-card");
        card.addEventListener("click", () => this._openMoreInfo());
        card.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); this._openMoreInfo(); } });
      }
    }

    _renderLeak() {
      const config = this._config;
      const entity = this._hass?.states?.[config.entity];
      const stateEntity = this._hass?.states?.[config.state_entity || config.entity];
      const state = leakState(stateEntity?.state, config.leak_invert);
      const wet = state === "wet";
      const water = isWaterSensor(config, entity) || isWaterSensor(config, stateEntity);
      const available = state !== "unavailable";
      const accent = wet ? config.leak_color : config.base_color;
      const alert = wet && config.leak_alert;
      const name = config.name || entity?.attributes?.friendly_name || config.entity;
      const status = !available ? "Нет данных" : wet ? config.wet_text || (water ? "Протечка обнаружена" : "Активно") : config.dry_text || (water ? "Сухо — протечки нет" : "Не активно");
      const message = available ? wet ? config.wet_message || (water ? "Обнаружена вода" : "Состояние активно") : config.dry_message : stateEntity ? `Состояние датчика: ${stateEntity.state}` : `Сущность не найдена: ${config.state_entity || config.entity}`;
      const canOpen = Boolean(this._hass && (stateEntity || entity));
      const bottomTitle = config.show_title && config.title_position === "bottom";
      const title = config.show_title ? `<div class="title${bottomTitle ? " title-bottom" : ""}">${escapeHtml(name)}</div>` : "";
      const segments = config.show_linear_indicator ? `<div class="leak-segments" aria-hidden="true">${"<i></i>".repeat(12)}</div>` : "";
      const packetAge = config.show_updates ? '<small class="packet-age"></small>' : "";
      const faucet = `<svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="43" cy="24" r="5"/><circle cx="60" cy="21" r="5"/><circle cx="77" cy="24" r="5"/><rect x="55" y="26" width="10" height="24" rx="3"/><rect x="43" y="45" width="35" height="11" rx="5"/><path d="M42 50H28c-12 0-20 9-20 21v8h17v-8c0-3 2-5 5-5h10c5 8 13 12 22 12 14 0 23-9 26-21h7v12h15V52H87c-4-5-11-8-19-8H42z"/><path d="M16 88c-6 9-10 15-10 20a10 10 0 0 0 20 0c0-5-4-11-10-20z"/></svg>`;
      const drop = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2C9 7 5 11 5 15a7 7 0 0 0 14 0c0-4-4-8-7-13z"/>${wet ? "" : '<path d="M3 3l18 18"/>'}</svg>`;
      const statusIcon = `<svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="44" fill="none" stroke="currentColor" stroke-width="5"/>${wet ? '<path d="M60 32v39" fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round"/><circle cx="60" cy="86" r="5"/>' : '<path d="M36 61l16 17 32-36" fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>'}</svg>`;
      const stateIcon = water ? drop : `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/>${wet ? '<path d="M12 6v8m0 4h.01"/>' : '<path d="m7 12 3 3 7-7"/>'}</svg>`;
      this.shadowRoot.innerHTML = `<style>${CARD_CSS}</style><ha-card ${layoutAttributes(config)}${smallTitleAttribute(config)}${config.title_size !== null ? " data-custom-title-size" : ""} class="leak-card ${wet ? "is-wet " : ""}${alert ? "alert " : ""}${canOpen ? "clickable " : ""}${config.ring_thickness === 0 ? "ring-zero " : ""}${bottomTitle ? "title-at-bottom" : ""}" style="${circleStyle(config)}--accent:${accent};--title-color:${config.title_color || accent};${config.title_size !== null ? `--title-size:${config.title_size}px;` : ""}--progress:${wet ? 100 : 0}%;--arc-progress:${wet ? 270 : 0}deg;--ring-inner:${72 - config.ring_thickness * 2}%;--ring-inner-solid:${73 - config.ring_thickness * 2}%;" ${canOpen ? 'tabindex="0" role="button"' : ""} aria-label="${escapeHtml(name)}: ${escapeHtml(status)}">
        ${bottomTitle || !title ? "" : `<div class="leak-top">${title}</div>`}
        <div class="leak-main"><div class="gauge leak-gauge ${config.style} ${wet && config.leak_blink_icon ? "blink-icon" : ""}"><div class="track"></div><div class="gauge-core"></div><span class="leak-icon">${water ? faucet : statusIcon}</span></div><div class="leak-detail">${this._telemetry(available)}<div class="leak-state" ${alert ? 'role="alert"' : ""}>${stateIcon}${escapeHtml(status)}</div>${segments}${message ? `<div class="leak-message ${wet && config.leak_blink_message ? "alert-message" : ""}" ${wet ? 'role="alert"' : ""}>${escapeHtml(message)}</div>` : ""}</div></div><div class="bottom"></div>${packetAge}${bottomTitle ? title : ""}
      </ha-card>`;
      this._updatePacketAge();
      const soundButton = this.shadowRoot.querySelector(".sound-button");
      if (soundButton) {
        soundButton.addEventListener("click", (event) => { event.stopPropagation(); void this._toggleSound(); });
        soundButton.addEventListener("keydown", (event) => event.stopPropagation());
      }
      if (canOpen) {
        const card = this.shadowRoot.querySelector("ha-card");
        card.addEventListener("click", () => this._openMoreInfo());
        card.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); this._openMoreInfo(); } });
      }
    }

    _openMoreInfo() {
      this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: this._config.mode === "leak" ? this._config.state_entity || this._config.entity : this._config.entity }, bubbles: true, composed: true }));
    }
  }

  const EDITOR_CSS = `
    :host{display:block;color:var(--primary-text-color,#eaf5fb);font-family:var(--primary-font-family,Arial,sans-serif)}*{box-sizing:border-box}.editor{display:grid;gap:14px;padding:8px 0 20px}.heading{font-size:14px;font-weight:700;margin:10px 0 0}.help{margin:0;color:var(--secondary-text-color,#8da5af);font-size:12px;line-height:1.5}.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}.name-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:12px;align-items:end}.field{display:flex;flex-direction:column;gap:6px;min-width:0;font-size:12px;font-weight:600}.field input,.field select{width:100%;height:38px;min-width:0;padding:0 10px;border:1px solid var(--divider-color,#425865);border-radius:7px;background:var(--card-background-color,#10222b);color:var(--primary-text-color,#eaf5fb);font:inherit;font-weight:400}.field input[type=color]{padding:3px;width:60px}.field input:focus,.field select:focus{outline:2px solid #26d8f5}.threshold{border:1px solid var(--divider-color,#425865);border-radius:8px;padding:12px;display:grid;gap:12px}.threshold-head{display:flex;justify-content:space-between;align-items:center;font-weight:700;font-size:12px}.threshold-head button,.add{border:1px solid #268fa5;color:#18b8d4;background:transparent;border-radius:6px;padding:7px 10px;font:inherit;font-size:12px;cursor:pointer}.threshold-head button:hover,.add:hover{background:#168eab22}.check{display:flex;align-items:center;gap:8px;font-size:12px}.check input{accent-color:#20bfdc}.add{width:100%;padding:10px}.note{font-size:11px;color:var(--secondary-text-color,#8da5af)}@media(max-width:400px){.grid{grid-template-columns:1fr}}
    .sound-choice{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:end}.sound-choice .field{margin:0}.sound-choice button{height:38px;padding:0 10px;border:1px solid #268fa5;border-radius:6px;background:transparent;color:#18b8d4;font:600 11px var(--primary-font-family,Arial,sans-serif);cursor:pointer}.sound-choice button:hover{background:#168eab22}.sound-choice button:focus-visible{outline:2px solid #26d8f5}@media(max-width:400px){.sound-choice{grid-template-columns:1fr}.sound-choice button{width:100%}}
    .ring-field{display:grid;grid-template-columns:1fr auto;align-items:center;gap:8px}.ring-field[hidden]{display:none}.ring-field output{font-weight:700;color:#26d8f5}.ring-field input[type=range]{grid-column:1/-1;width:100%;height:7px;padding:0;accent-color:#26d8f5;cursor:pointer}
    .numeric-settings,.leak-settings{display:grid;gap:14px}.numeric-settings[hidden]{display:none}.state-info{padding:8px 10px;border:1px solid var(--divider-color,#425865);border-radius:7px;color:var(--secondary-text-color,#8da5af);font-size:12px;overflow-wrap:anywhere}.state-debug{font-size:12px;color:var(--secondary-text-color,#8da5af)}.state-debug summary{cursor:pointer}.state-debug pre{white-space:pre-wrap;overflow-wrap:anywhere;font:11px/1.4 monospace}
  `;

  class CardFutureEditor extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: "open" }); this._config = {}; this._hass = null; }
    setConfig(config) { this._config = { ...config, thresholds: (config.thresholds || []).map((item) => ({ ...item })) }; this._render(); }
    set hass(hass) { this._hass = hass; if (this.shadowRoot.querySelector("datalist")) this._renderEntities(); this._renderStateInfo(); }

    _emit() {
      this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: { ...this._config, thresholds: this._config.thresholds.map((item) => ({ ...item })) } }, bubbles: true, composed: true }));
    }

    _renderEntities() {
      const list = this.shadowRoot.querySelector("datalist");
      if (!list) return;
      list.innerHTML = Object.keys(this._hass?.states || {}).filter(isBooleanMode(this._config) ? (id) => isBooleanEntity(id, this._hass.states[id]) : isNumericEntity).map((id) => `<option value="${escapeHtml(id)}"></option>`).join("");
      const batteryList = this.shadowRoot.querySelector("#cf-battery-entities");
      if (batteryList) batteryList.innerHTML = Object.keys(this._hass?.states || {}).filter(isNumericEntity).map((id) => `<option value="${escapeHtml(id)}"></option>`).join("");
      const stateList = this.shadowRoot.querySelector("#cf-state-entities");
      if (stateList) stateList.innerHTML = Object.keys(this._hass?.states || {}).filter((id) => isBooleanEntity(id, this._hass.states[id])).map((id) => `<option value="${escapeHtml(id)}"></option>`).join("");
    }

    _renderStateInfo() {
      const info = this.shadowRoot.querySelector("[data-state-info]");
      if (!info || !isBooleanMode(this._config)) return;
      const id = this._config.state_entity || this._config.entity;
      const entity = this._hass?.states?.[id];
      const state = leakState(entity?.state, this._config.leak_invert);
      const water = isWaterSensor(this._config, this._hass?.states?.[this._config.entity]) || isWaterSensor(this._config, entity);
      info.textContent = !this._hass ? "Ожидание данных Home Assistant" : !entity ? `Сущность не найдена: ${id}` : `Источник: ${id} · состояние: ${entity.state} · карточка: ${state === "wet" ? water ? "обнаружена вода" : "активно" : state === "dry" ? water ? "сухо" : "не активно" : "нет данных"}`;
      const attributes = this.shadowRoot.querySelector("[data-state-attributes]");
      if (attributes) {
        const battery = this._config.battery_entity ? this._hass?.states?.[this._config.battery_entity] : null;
        attributes.textContent = JSON.stringify({ entity: id, state: entity?.state ?? null, attributes: entity?.attributes ?? {}, last_updated: entity?.last_updated ?? null, battery_entity: this._config.battery_entity || null, battery_state: battery?.state ?? null }, null, 2);
      }
    }

    _renderBooleanSettings(c, field, styleOptions, water) {
      const offText = water ? "Сухо — протечки нет" : "Не активно";
      const onText = water ? "Протечка обнаружена" : "Активно";
      return `<div class="leak-settings">
        <p class="heading">Булевое состояние${water ? " · датчик протечки воды" : ""}</p>
        <p class="help">Основной датчик используется автоматически. Допустимы on/off, true/false и 1/0. При необходимости выберите отдельный источник состояния.</p>
        <label class="field">Источник состояния (необязательно)<input data-field="state_entity" type="text" list="cf-state-entities" value="${escapeHtml(c.state_entity || "")}" placeholder="${escapeHtml(c.entity || "binary_sensor.example")}"></label>
        <div class="state-info" data-state-info></div><details class="state-debug"><summary>Данные датчика и связь</summary><pre data-state-attributes></pre></details>
        <label class="field">Иконка состояния<select data-field="boolean_icon"><option value="auto" ${!c.boolean_icon || c.boolean_icon === "auto" ? "selected" : ""}>Автоматически</option><option value="water" ${c.boolean_icon === "water" ? "selected" : ""}>Датчик протечки воды</option><option value="status" ${c.boolean_icon === "status" ? "selected" : ""}>Универсальная</option></select></label>
        <div class="grid">${field("Надпись: 0 / off", "dry_text", c.dry_text || offText)}${field("Надпись: 1 / on", "wet_text", c.wet_text || onText)}</div>
        <div class="grid">${field("Текст при 0 / off", "dry_message", c.dry_message || "")}${field("Текст оповещения при 1 / on", "wet_message", c.wet_message ?? (water ? "Обнаружена вода" : "Состояние активно"))}</div>
        <div class="grid">${field("Цвет: 0 / off", "base_color", color(c.base_color), "color")}${field("Цвет: 1 / on", "leak_color", color(c.leak_color, "#ff536f"), "color")}</div>
        <label class="field">Стиль индикатора<select data-field="style">${styleOptions}</select></label>
        <label class="field ring-field">Толщина кольца (0–10)<output data-ring-output>${c.ring_thickness ?? 2}</output><input data-field="ring_thickness" type="range" min="0" max="10" step="1" value="${escapeHtml(c.ring_thickness ?? 2)}"></label>
        <label class="check"><input type="checkbox" data-field="leak_invert" ${c.leak_invert ? "checked" : ""}> Инвертировать состояние</label>
        <label class="check"><input type="checkbox" data-field="leak_alert" ${c.leak_alert !== false ? "checked" : ""}> Мигать карточкой при 1 / on</label>
        <label class="check"><input type="checkbox" data-field="leak_blink_icon" ${c.leak_blink_icon ? "checked" : ""}> Мигать иконкой при 1 / on</label>
        <label class="check"><input type="checkbox" data-field="leak_blink_message" ${c.leak_blink_message ? "checked" : ""}> Мигать текстом оповещения</label>
        <label class="check"><input type="checkbox" data-field="leak_sound_enabled" ${c.leak_sound_enabled ? "checked" : ""}> Звуковое оповещение при 1 / on</label>
        <div class="sound-choice"><label class="field">Звук<select data-field="leak_sound">${Object.entries(SOUNDS).map(([key, preset]) => `<option value="${key}" ${(c.leak_sound || "soft_chime") === key ? "selected" : ""}>${preset.label}</option>`).join("")}</select></label><button type="button" data-action="preview-leak-sound">▶ Прослушать</button></div>${renderSoundRepeats("leak_sound_repeats", c.leak_sound_repeats)}
      </div>`;
    }

    _render() {
      const c = this._config;
      const isLeak = isBooleanMode(c);
      const water = isWaterSensor(c, this._hass?.states?.[c.entity]) || isWaterSensor(c, this._hass?.states?.[c.state_entity]);
      const circleMax = circleLimit(c);
      const circleShown = clamp(Math.round(numberOr(c.circle_size, 188)), 48, circleMax);
      const field = (label, key, value, type = "text", extra = "") => `<label class="field">${label}<input data-field="${key}" type="${type}" value="${escapeHtml(value ?? "")}" ${extra}></label>`;
      const styleOptions = [["dots", "Точки"], ["orbit", "Орбита"], ["ring", "Простое кольцо"], ["ticks", "Штрихи"], ["arc", "Дуга"], ["radar", "Радар"], ["halo", "Сияние"], ["turbine", "Турбина"], ["concentric", "Концентрические кольца"], ["spokes", "Лучевой диск"]].map(([key, label]) => `<option value="${key}" ${(c.style || "dots") === key ? "selected" : ""}>${label}</option>`).join("");
      this.shadowRoot.innerHTML = `<style>${EDITOR_CSS}</style><div class="editor">
        <p class="heading">Датчик</p>
        <label class="field">Тип карточки<select data-field="mode"><option value="numeric" ${!isLeak ? "selected" : ""}>Числовой показатель</option><option value="boolean" ${isLeak ? "selected" : ""}>Булевый показатель</option></select></label>
        <label class="field">Сущность *<input data-field="entity" type="text" list="cf-entities" value="${escapeHtml(c.entity || "")}" placeholder="${isLeak ? "binary_sensor.water_leak" : "sensor.soil_moisture"}" required><datalist id="cf-entities"></datalist></label>
        <div class="name-row">${field("Название (необязательно)", "name", c.name)}${field("Цвет названия", "title_color", color(c.title_color, isLeak ? color(c.base_color) : "#e8f7fc"), "color")}</div>
        <label class="check"><input type="checkbox" data-field="show_title" ${c.show_title !== false ? "checked" : ""}> Показывать название</label>
        <div class="grid">${field("Размер шрифта названия (10–48 px)", "title_size", c.title_size ?? 24, "number", 'min="10" max="48" step="1"')}<label class="field">Расположение названия<select data-field="title_position"><option value="top" ${c.title_position !== "bottom" ? "selected" : ""}>Сверху</option><option value="bottom" ${c.title_position === "bottom" ? "selected" : ""}>Снизу</option></select></label></div>
        <label class="field ring-field" ${!isLeak && c.indicator_type === "graph" ? "hidden" : ""}>Диаметр круга (48–${circleMax} px)<output data-circle-output>${circleShown}</output><input data-field="circle_size" type="range" min="48" max="${circleMax}" step="1" value="${circleShown}"></label>
        <label class="field">Датчик батареи (необязательно)<input data-field="battery_entity" type="text" list="cf-battery-entities" value="${escapeHtml(c.battery_entity || "")}" placeholder="Автоматически"><datalist id="cf-battery-entities"></datalist></label>
        ${field("Датчик связи (необязательно)", "connection_entity", c.connection_entity, "text", 'list="cf-state-entities" placeholder="Автоматически"')}<datalist id="cf-state-entities"></datalist>
        <p class="heading">Индикаторы</p>
        <div class="grid"><label class="check"><input type="checkbox" data-field="show_network_indicator" ${c.show_network_indicator ?? c.show_indicators ?? true ? "checked" : ""}> Связь</label><label class="check"><input type="checkbox" data-field="show_sensor_indicator" ${c.show_sensor_indicator ?? c.show_indicators ?? true ? "checked" : ""}> Передача данных датчика</label><label class="check"><input type="checkbox" data-field="show_battery_indicator" ${c.show_battery_indicator ?? c.show_indicators ?? true ? "checked" : ""}> Батарея</label><label class="check"><input type="checkbox" data-field="show_sound_indicator" ${c.show_sound_indicator ?? c.show_indicators ?? true ? "checked" : ""}> Динамик</label></div>
        <label class="check"><input type="checkbox" data-field="show_extra_indicator" ${c.show_extra_indicator ? "checked" : ""}> Дополнительный показатель</label>
        <div class="grid"><label class="field">Дополнительный датчик<input data-field="extra_entity" type="text" list="cf-battery-entities" value="${escapeHtml(c.extra_entity || "")}" placeholder="sensor.power"></label><label class="field">Иконка показателя<select data-field="extra_icon">${Object.entries(EXTRA_ICONS).map(([key, icon]) => `<option value="${key}" ${(c.extra_icon || "gauge") === key ? "selected" : ""}>${icon.label}</option>`).join("")}</select></label></div>
        <label class="check"><input type="checkbox" data-field="show_updates" ${c.show_updates !== false ? "checked" : ""}> Показывать время обновления</label>
        <label class="check"><input type="checkbox" data-field="show_linear_indicator" ${c.show_linear_indicator !== false ? "checked" : ""}> Линейный индикатор</label>
        <div class="numeric-settings" ${isLeak ? "hidden" : ""}>
        <label class="field">Тип индикатора<select data-field="indicator_type"><option value="circle" ${c.indicator_type !== "graph" ? "selected" : ""}>Круговой</option><option value="graph" ${c.indicator_type === "graph" ? "selected" : ""}>График</option></select></label>
        ${c.indicator_type === "graph" ? `<div class="grid">${field("Ширина графика (80–480 px)", "graph_width", c.graph_width ?? 220, "number", 'min="80" max="480" step="1"')}${field("Высота графика (50–280 px)", "graph_height", c.graph_height ?? 150, "number", 'min="50" max="280" step="1"')}</div><div class="grid"><label class="field">Фон графика<select data-field="graph_background"><option value="none" ${c.graph_background === "none" ? "selected" : ""}>Без узора</option><option value="grid" ${!c.graph_background || c.graph_background === "grid" ? "selected" : ""}>Мелкая сетка</option><option value="diamonds" ${c.graph_background === "diamonds" ? "selected" : ""}>Ромбики</option><option value="dots" ${c.graph_background === "dots" ? "selected" : ""}>Точки</option></select></label><label class="field">История<select data-field="graph_hours">${[1, 3, 6, 12, 24, 48].map((hours) => `<option value="${hours}" ${Number(c.graph_hours || 24) === hours ? "selected" : ""}>${hours} ч</option>`).join("")}</select></label></div><p class="help">График показывает историю выбранного датчика из Home Assistant. Линия меняет цвет на участках достигнутых порогов.</p>` : ""}
        <div class="grid">${field("Единица (авто из датчика)", "unit", c.unit)}${field("Метка", "label", c.label || "")}</div>
        <div class="grid">${field("Минимум", "min", c.min ?? 0, "number", 'step="any"')}${field("Максимум", "max", c.max ?? 100, "number", 'step="any"')}</div>
        <div class="grid"><label class="field">Порог срабатывает<select data-field="direction"><option value="below" ${c.direction !== "above" ? "selected" : ""}>Ниже или равно</option><option value="above" ${c.direction === "above" ? "selected" : ""}>Выше или равно</option></select></label>${c.indicator_type === "graph" ? "" : `<label class="field">Стиль индикатора<select data-field="style"><option value="orbit" ${!c.style || c.style === "orbit" ? "selected" : ""}>Орбита</option><option value="ring" ${c.style === "ring" ? "selected" : ""}>Простое кольцо</option><option value="ticks" ${c.style === "ticks" ? "selected" : ""}>Штрихи</option><option value="dots" ${c.style === "dots" ? "selected" : ""}>Точки</option><option value="arc" ${c.style === "arc" ? "selected" : ""}>Дуга</option><option value="radar" ${c.style === "radar" ? "selected" : ""}>Радар</option><option value="halo" ${c.style === "halo" ? "selected" : ""}>Сияние</option><option value="turbine" ${c.style === "turbine" ? "selected" : ""}>Турбина</option><option value="concentric" ${c.style === "concentric" ? "selected" : ""}>Концентрические кольца</option><option value="spokes" ${c.style === "spokes" ? "selected" : ""}>Лучевой диск</option></select></label>`}</div>
        ${field("Обычный цвет", "base_color", color(c.base_color), "color")}
        ${c.indicator_type === "graph" ? "" : `<label class="field ring-field">Толщина заполнения круга (0–10)<output data-ring-output>${c.ring_thickness ?? 2}</output><input data-field="ring_thickness" type="range" min="0" max="10" step="1" value="${escapeHtml(c.ring_thickness ?? 2)}"></label>`}
        <p class="heading">Пороги</p><p class="help">Цвет и сообщение меняются при достижении порога. Самый строгий достигнутый порог имеет приоритет.</p>
        ${(c.thresholds || []).map((threshold, index) => `<div class="threshold" data-index="${index}"><div class="threshold-head">Порог ${index + 1}<button type="button" data-action="remove">Удалить</button></div><div class="grid">${field("Значение", "value", threshold.value, "number", 'step="any"')}${field("Цвет", "color", color(threshold.color, "#ffad43"), "color")}</div>${field("Сообщение внутри карточки", "message", threshold.message, "text", 'maxlength="120"')}<label class="check"><input type="checkbox" data-field="alert" ${threshold.alert ? "checked" : ""}> Мигающее предупреждение</label><label class="check"><input type="checkbox" data-field="blink_value" ${threshold.blink_value ? "checked" : ""}> Мигать ${c.indicator_type === "graph" ? "значению на графике" : "значению внутри круга"}</label><label class="check"><input type="checkbox" data-field="sound_enabled" ${threshold.sound_enabled ? "checked" : ""}> Звуковое оповещение</label><div class="sound-choice"><label class="field">Звук<select data-field="sound">${Object.entries(SOUNDS).map(([key, preset]) => `<option value="${key}" ${(threshold.sound || "soft_chime") === key ? "selected" : ""}>${preset.label}</option>`).join("")}</select></label><button type="button" data-action="preview-sound" aria-label="Прослушать выбранный звук">▶ Прослушать</button></div>${renderSoundRepeats("sound_repeats", threshold.sound_repeats)}</div>`).join("")}
        <button type="button" class="add" data-action="add">+ Добавить порог</button><p class="note">Состояние датчика обновляется автоматически из Home Assistant.</p>
        </div>
        ${isLeak ? this._renderBooleanSettings(c, field, styleOptions, water) : ""}
      </div>`;
      this._renderEntities();
      this._renderStateInfo();
    }

    connectedCallback() {
      if (this._listenersAttached) return;
      this._listenersAttached = true;
      this.shadowRoot.addEventListener("change", (event) => this._change(event));
      this.shadowRoot.addEventListener("click", (event) => this._click(event));
      this.shadowRoot.addEventListener("input", (event) => {
        if (event.target.dataset.field === "ring_thickness") {
          const output = this.shadowRoot.querySelector("[data-ring-output]");
          if (output) output.textContent = event.target.value;
        }
        if (event.target.dataset.field === "circle_size") {
          const output = this.shadowRoot.querySelector("[data-circle-output]");
          if (output) output.textContent = event.target.value;
        }
      });
    }

    _change(event) {
      const target = event.target;
      const key = target.dataset.field;
      if (!key) return;
      const row = target.closest("[data-index]");
      let value = target.type === "checkbox" ? target.checked : ["number", "range"].includes(target.type) ? (target.value === "" ? "" : Number(target.value)) : target.value;
      if (key === "circle_size") value = clamp(numberOr(value, 188), 48, circleLimit(this._config));
      if (key === "graph_width") value = clamp(numberOr(value, 220), 80, 480);
      if (key === "graph_height") value = clamp(numberOr(value, 150), 50, 280);
      if (row) this._config.thresholds[Number(row.dataset.index)][key] = value;
      else this._config[key] = value;
      if (key === "mode") {
        this._config.entity = Object.keys(this._hass?.states || {}).find(value === "boolean" ? (id) => isBooleanEntity(id, this._hass.states[id]) : isNumericEntity) || this._config.entity;
        this._render();
      }
      if (key === "indicator_type") this._render();
      if (["entity", "state_entity", "boolean_icon"].includes(key) && isBooleanMode(this._config)) this._render();
      else if (["battery_entity", "leak_invert"].includes(key)) this._renderStateInfo();
      this._emit();
    }

    _click(event) {
      const button = event.target.closest("[data-action]");
      if (!button) return;
      if (button.dataset.action === "preview-sound") {
        const threshold = this._config.thresholds[Number(button.closest("[data-index]").dataset.index)];
        void unlockAudio().then((ready) => { if (ready) playSound(SOUNDS[threshold.sound] ? threshold.sound : "soft_chime"); });
        return;
      }
      if (button.dataset.action === "preview-leak-sound") {
        void unlockAudio().then((ready) => { if (ready) playSound(SOUNDS[this._config.leak_sound] ? this._config.leak_sound : "soft_chime"); });
        return;
      }
      if (button.dataset.action === "add") this._config.thresholds.push({ value: this._config.direction === "above" ? 70 : 30, color: "#ffad43", message: "", alert: false, blink_value: false, sound_enabled: false, sound: "soft_chime", sound_repeats: 1 });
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
    description: "Футуристические карточки числовых и булевых датчиков",
    preview: false,
    documentationURL: "https://github.com/gekso88/card_future",
    getEntitySuggestion: (hass, entityId) => {
      const state = String(hass?.states?.[entityId]?.state ?? "").toLowerCase();
      if (isBooleanEntity(entityId, hass?.states?.[entityId]) && (!isNumericEntity(entityId) || ["on", "off", "true", "false"].includes(state))) return { config: { type: `custom:${CARD_TAG}`, entity: entityId, mode: "boolean" } };
      if (isNumericEntity(entityId)) return { config: { type: `custom:${CARD_TAG}`, entity: entityId, thresholds: [] } };
      return null;
    },
  });

  if (typeof module !== "undefined" && module.exports) module.exports = { normalizeConfig, evaluate, leakState, sensorHealth };
})();
