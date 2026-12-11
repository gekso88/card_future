(function () {
  "use strict";

  const { cardState, clamp } = window.CardEngine;
  const storageKey = "card-future-v1";
  const defaults = [
    { id: "humidity", name: "Влажность почвы", code: "SENSOR / 001", unit: "%", value: 48, min: 0, max: 100, direction: "below", baseColor: "#26d8f5", style: "orbit", thresholds: [
      { id: "humidity-low", value: 30, color: "#ffad43", alert: false, message: "Низкая влажность" },
      { id: "humidity-danger", value: 10, color: "#ff536f", alert: true, message: "Опасно: требуется полив" },
    ] },
    { id: "temperature", name: "Температура", code: "SENSOR / 002", unit: "°C", value: 26, min: -20, max: 60, direction: "above", baseColor: "#26d8f5", style: "ticks", thresholds: [
      { id: "temperature-warm", value: 30, color: "#ffad43", alert: false, message: "Повышенная температура" },
      { id: "temperature-hot", value: 40, color: "#ff536f", alert: true, message: "Опасно: перегрев" },
    ] },
    { id: "battery", name: "Заряд батареи", code: "SYSTEM / 003", unit: "%", value: 72, min: 0, max: 100, direction: "below", baseColor: "#26d8f5", style: "dots", thresholds: [
      { id: "battery-low", value: 35, color: "#ffad43", alert: false, message: "Заряд снижается" },
      { id: "battery-critical", value: 15, color: "#ff536f", alert: true, message: "Опасно: зарядите батарею" },
    ] },
  ];

  const cardsEl = document.querySelector("#cards");
  const editorEl = document.querySelector("#editor-content");
  const countEl = document.querySelector("#card-count");
  const alertCountEl = document.querySelector("#alert-count");
  let cards = loadCards();
  let selectedId = cards[0]?.id || null;

  function loadCards() {
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey));
      if (Array.isArray(stored)) return stored.filter(isCard);
    } catch (error) { /* Use example cards if saved data is invalid. */ }
    return structuredClone(defaults);
  }

  function isCard(card) {
    return card && typeof card.id === "string" && typeof card.name === "string" && Array.isArray(card.thresholds);
  }

  function save() {
    try { localStorage.setItem(storageKey, JSON.stringify(cards)); } catch (error) { /* The dashboard still works when storage is unavailable. */ }
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  }

  function safeColor(value) {
    return /^#[0-9a-f]{6}$/i.test(value) ? value : "#26d8f5";
  }

  function selectedCard() { return cards.find((card) => card.id === selectedId); }

  function renderCards() {
    countEl.textContent = cards.length;
    const alerts = cards.filter((card) => cardState(card).alert).length;
    alertCountEl.textContent = `${alerts} ${plural(alerts, "предупреждение", "предупреждения", "предупреждений")}`;
    cardsEl.innerHTML = cards.length ? cards.map((card) => {
      const state = cardState(card);
      const color = safeColor(state.color);
      const percent = clamp(state.percent, 0, 100);
      const value = Number(card.value);
      const status = state.alert ? "ТРЕБУЕТ ВНИМАНИЯ" : state.threshold ? "ПОРОГ ДОСТИГНУТ" : "В НОРМЕ";
      return `<button class="sensor-card ${card.id === selectedId ? "selected" : ""} ${state.alert ? "is-alert" : ""}" type="button" data-card-id="${escapeHtml(card.id)}" style="--accent:${color};--progress:${percent}%" aria-label="Настроить: ${escapeHtml(card.name)}">
        <span class="card-top"><span>${escapeHtml(card.code || "SENSOR")}</span><span class="card-live"><i></i> LIVE</span></span>
        <span class="card-title">${escapeHtml(card.name)}</span>
        <span class="gauge-row"><span class="gauge ${["orbit", "ticks", "dots"].includes(card.style) ? card.style : "orbit"}"><span class="gauge-track"></span><span class="gauge-inner"><span class="gauge-number">${Number.isFinite(value) ? value : 0}<small>${escapeHtml(card.unit)}</small></span><span class="gauge-caption">ТЕКУЩЕЕ</span></span></span><span class="gauge-detail"><span class="detail-label">УРОВЕНЬ</span><strong>${percent}<small>%</small></strong><span class="detail-bar"><i></i></span><span class="detail-range">${escapeHtml(card.min)} — ${escapeHtml(card.max)} ${escapeHtml(card.unit)}</span></span></span>
        <span class="card-bottom"><span class="status ${state.alert ? "status-alert" : ""}"><i></i>${status}</span><span class="card-arrow">↗</span></span>
        ${state.alert ? `<span class="alert-banner" role="alert">⚠ ${escapeHtml(state.message || "Опасный порог достигнут")}</span>` : state.threshold && state.message ? `<span class="threshold-message">${escapeHtml(state.message)}</span>` : ""}
      </button>`;
    }).join("") : `<div class="empty-state"><span>◇</span><h3>Карточек пока нет</h3><p>Добавьте карточку, чтобы начать мониторинг.</p></div>`;
  }

  function plural(n, one, few, many) {
    const mod10 = n % 10, mod100 = n % 100;
    return mod10 === 1 && mod100 !== 11 ? one : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14) ? few : many;
  }

  function field(label, key, value, type = "text", attrs = "") {
    return `<label class="field"><span>${label}</span><input type="${type}" data-field="${key}" value="${escapeHtml(value)}" ${attrs}></label>`;
  }

  function renderEditor() {
    const card = selectedCard();
    if (!card) { editorEl.innerHTML = `<div class="editor-empty">Выберите или добавьте карточку.</div>`; return; }
    const state = cardState(card);
    editorEl.innerHTML = `<div class="editor-body">
      <div class="editor-section"><div class="editor-section-title"><span>01</span> ОСНОВНЫЕ ДАННЫЕ</div>
        ${field("Название", "name", card.name, "text", 'maxlength="40"')}
        <div class="field-grid">${field("Единица", "unit", card.unit, "text", 'maxlength="8"')}${field("Значение", "value", card.value, "number", `min="${escapeHtml(card.min)}" max="${escapeHtml(card.max)}" step="any"`)}</div>
        <label class="field slider-field"><span>Проверка показателя <b id="slider-value">${escapeHtml(card.value)} ${escapeHtml(card.unit)}</b></span><input type="range" data-field="value" min="${escapeHtml(card.min)}" max="${escapeHtml(card.max)}" value="${escapeHtml(card.value)}" step="1" style="--slider-progress:${state.percent}%"></label>
        <div class="field-grid">${field("Минимум", "min", card.min, "number", 'step="any"')}${field("Максимум", "max", card.max, "number", 'step="any"')}</div>
        <div class="field-grid"><label class="field"><span>Направление порога</span><select data-field="direction"><option value="below" ${card.direction === "below" ? "selected" : ""}>Ниже значения</option><option value="above" ${card.direction === "above" ? "selected" : ""}>Выше значения</option></select></label><label class="field"><span>Стиль индикатора</span><select data-field="style"><option value="orbit" ${card.style === "orbit" ? "selected" : ""}>Орбита</option><option value="ticks" ${card.style === "ticks" ? "selected" : ""}>Штрихи</option><option value="dots" ${card.style === "dots" ? "selected" : ""}>Точки</option></select></label></div>
        <label class="field color-field"><span>Обычный цвет</span><span class="color-control"><input type="color" data-field="baseColor" value="${safeColor(card.baseColor)}"><code>${safeColor(card.baseColor).toUpperCase()}</code></span></label>
      </div>
      <div class="editor-section"><div class="editor-section-title"><span>02</span> ПОРОГИ <button id="add-threshold" type="button" class="text-button">+ Добавить</button></div><p class="section-help">При пересечении порога цвет карточки меняется. Более строгий порог имеет приоритет.</p>
        <div class="threshold-list">${card.thresholds.map((threshold, index) => `<div class="threshold-item" data-threshold-id="${escapeHtml(threshold.id)}"><div class="threshold-top"><span class="threshold-index">${String(index + 1).padStart(2, "0")}</span><strong>Порог ${index + 1}</strong><button class="icon-button remove-threshold" type="button" title="Удалить порог" aria-label="Удалить порог ${index + 1}">×</button></div><div class="threshold-fields">${field("Значение", "threshold-value", threshold.value, "number", 'step="any"')}<label class="field color-field"><span>Цвет</span><span class="color-control"><input type="color" data-field="threshold-color" value="${safeColor(threshold.color)}"><code>${safeColor(threshold.color).toUpperCase()}</code></span></label></div><label class="field"><span>Сообщение внутри карточки</span><input data-field="threshold-message" type="text" value="${escapeHtml(threshold.message || "")}" maxlength="80" placeholder="Например: требуется полив"></label><label class="check-field"><input type="checkbox" data-field="threshold-alert" ${threshold.alert ? "checked" : ""}><span class="check-box"></span><span>Мигающее предупреждение</span></label></div>`).join("")}</div>
      </div><button id="delete-card" class="button button-delete" type="button">Удалить карточку</button>
    </div>`;
  }

  function render() { renderCards(); renderEditor(); }

  function updateCardField(target) {
    const card = selectedCard();
    if (!card) return;
    const key = target.dataset.field;
    if (["value", "min", "max"].includes(key)) {
      const number = Number(target.value);
      if (!Number.isFinite(number)) return;
      card[key] = number;
      if (card.max <= card.min) card.max = card.min + 1;
      card.value = clamp(card.value, card.min, card.max);
    } else if (["name", "unit", "direction", "style", "baseColor"].includes(key)) {
      card[key] = target.value;
    }
    save();
    if (key === "value" && target.type === "range") {
      const numberInput = editorEl.querySelector('input[type="number"][data-field="value"]');
      if (numberInput) numberInput.value = card.value;
      const label = editorEl.querySelector("#slider-value");
      if (label) label.textContent = `${card.value} ${card.unit}`;
      target.style.setProperty("--slider-progress", `${cardState(card).percent}%`);
      renderCards();
    } else if (key === "name" || key === "unit") {
      renderCards();
    } else render();
  }

  function updateThreshold(target) {
    const card = selectedCard();
    const wrapper = target.closest("[data-threshold-id]");
    const threshold = card?.thresholds.find((item) => item.id === wrapper?.dataset.thresholdId);
    if (!threshold) return;
    const key = target.dataset.field;
    if (key === "threshold-value") {
      if (!Number.isFinite(Number(target.value))) return;
      threshold.value = Number(target.value);
    } else if (key === "threshold-color") threshold.color = target.value;
    else if (key === "threshold-message") threshold.message = target.value;
    else if (key === "threshold-alert") threshold.alert = target.checked;
    save();
    if (key === "threshold-value" || key === "threshold-alert" || key === "threshold-color") render();
    else renderCards();
  }

  cardsEl.addEventListener("click", (event) => {
    const card = event.target.closest("[data-card-id]");
    if (card) { selectedId = card.dataset.cardId; render(); }
  });

  editorEl.addEventListener("change", (event) => {
    if (event.target.closest("[data-threshold-id]")) updateThreshold(event.target);
    else if (event.target.dataset.field) updateCardField(event.target);
  });
  editorEl.addEventListener("input", (event) => {
    if (event.target.type === "range") updateCardField(event.target);
    else if (event.target.dataset.field === "threshold-message") updateThreshold(event.target);
    else if (["name", "unit"].includes(event.target.dataset.field)) updateCardField(event.target);
  });
  editorEl.addEventListener("click", (event) => {
    const card = selectedCard();
    if (!card) return;
    if (event.target.closest("#add-threshold")) {
      card.thresholds.push({ id: crypto.randomUUID(), value: card.direction === "above" ? card.max : card.min, color: "#ffad43", alert: false, message: "" });
      save(); render();
    } else if (event.target.closest(".remove-threshold")) {
      const id = event.target.closest("[data-threshold-id]").dataset.thresholdId;
      card.thresholds = card.thresholds.filter((item) => item.id !== id);
      save(); render();
    } else if (event.target.closest("#delete-card")) {
      cards = cards.filter((item) => item.id !== card.id);
      selectedId = cards[0]?.id || null;
      save(); render();
    }
  });

  document.querySelector("#add-card").addEventListener("click", () => {
    const id = crypto.randomUUID();
    cards.push({ id, name: "Новый показатель", code: `SENSOR / ${String(cards.length + 1).padStart(3, "0")}`, unit: "%", value: 50, min: 0, max: 100, direction: "below", baseColor: "#26d8f5", style: "orbit", thresholds: [
      { id: crypto.randomUUID(), value: 30, color: "#ffad43", alert: false, message: "Ниже нормы" },
      { id: crypto.randomUUID(), value: 10, color: "#ff536f", alert: true, message: "Опасный порог достигнут" },
    ] });
    selectedId = id; save(); render();
    document.querySelector(".editor")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  render();
})();
