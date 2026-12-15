const test = require('node:test');
const assert = require('node:assert/strict');

const elements = new Map();
global.HTMLElement = class {
  attachShadow() {
    this.shadowRoot = { innerHTML: '', querySelector: () => ({ addEventListener() {} }) };
    return this.shadowRoot;
  }
  dispatchEvent(event) { this.lastEvent = event; return true; }
};
global.customElements = { get: (tag) => elements.get(tag), define: (tag, klass) => elements.set(tag, klass) };
global.window = { customCards: [] };
const { normalizeConfig, evaluate, leakState, sensorHealth } = require('../card-future.js');

const config = normalizeConfig({ entity: 'sensor.soil_moisture', min: 0, max: 100, direction: 'below', thresholds: [
  { value: 30, color: '#ffad43', message: 'Низкая влажность' },
  { value: 10, color: '#ff536f', message: 'Требуется полив', alert: true },
] });

test('graph mode loads sensor history and colors threshold crossings', async () => {
  const Card = elements.get('card-future');
  const card = new Card();
  const now = Date.now();
  const timestamp = (minutes) => new Date(now - minutes * 60000).toISOString();
  let requestPath = '';
  const hass = {
    states: { 'sensor.humidity': { state: '42', last_changed: timestamp(0), attributes: { unit_of_measurement: '%' } } },
    callApi: async (method, path) => {
      assert.equal(method, 'GET'); requestPath = path;
      return [[
        { state: '60', last_changed: timestamp(50) },
        { state: '25', last_changed: timestamp(35) },
        { state: 'unknown', last_changed: timestamp(20) },
        { state: '10', last_changed: timestamp(10) },
      ]];
    },
  };
  card.setConfig({ entity: 'sensor.humidity', indicator_type: 'graph', graph_hours: 3, graph_background: 'diamonds', graph_width: 260, graph_height: 120, thresholds: [
    { value: 30, color: '#ffad43' }, { value: 10, color: '#ff536f' },
  ] });
  card.hass = hass;
  await new Promise(setImmediate);
  const html = card.shadowRoot.innerHTML;
  assert.match(requestPath, /history\/period\/.*filter_entity_id=sensor.humidity/);
  assert.match(html, /class="history-graph diamonds/);
  assert.match(html, /--graph-width:260px;--graph-height:120px/);
  assert.match(html, /stroke="#ffad43"/);
  assert.match(html, /stroke="#ff536f"/);
  assert.match(html, /class="graph-reading">42<small>%<\/small>/);
  assert.doesNotMatch(html, /class="gauge orbit/);
  assert.equal(card._graphPoints.length, 3);
});

test('graph options appear in editor and normal circle remains the default', () => {
  const Card = elements.get('card-future');
  const Editor = elements.get('card-future-editor');
  const card = new Card();
  card.setConfig({ entity: 'sensor.one' });
  assert.match(card.shadowRoot.innerHTML, /class="gauge orbit/);
  assert.equal(normalizeConfig({ entity: 'sensor.one', graph_width: 1000, graph_height: 1 }).graph_width, 480);
  assert.equal(normalizeConfig({ entity: 'sensor.one', graph_width: 1000, graph_height: 1 }).graph_height, 50);
  const editor = new Editor();
  editor.setConfig({ entity: 'sensor.one', indicator_type: 'graph' });
  assert.match(editor.shadowRoot.innerHTML, /data-field="graph_background"/);
  assert.match(editor.shadowRoot.innerHTML, /data-field="graph_hours"/);
  editor._change({ target: { dataset: { field: 'graph_width' }, type: 'number', value: '250', closest: () => null } });
  assert.equal(editor.lastEvent.detail.config.graph_width, 250);
  card.setConfig({ entity: 'sensor.one', indicator_type: 'graph', graph_height: 280, grid_options: { columns: 6, rows: 2 } });
  assert.match(card.shadowRoot.innerHTML, /--graph-height:70px/);
});

test('registers a Lovelace custom card and visual editor', () => {
  assert.ok(elements.has('card-future'));
  assert.ok(elements.has('card-future-editor'));
  assert.equal(window.customCards[0].type, 'card-future');
  assert.equal(typeof elements.get('card-future').getConfigElement, 'function');
});

test('both card modes share the Sections grid limits and follow the selected dimensions', () => {
  const Card = elements.get('card-future');
  for (const mode of ['numeric', 'leak']) {
    const card = new Card();
    assert.deepEqual(card.getGridOptions(), { columns: 12, rows: 'auto', min_columns: 3, min_rows: 2 });
    for (const [columns, rows, expected] of [
      [3, 2, 'compact'], [4, 2, 'summary'], [12, 2, 'summary'],
      [3, 3, 'compact'], [4, 3, 'summary'], [6, 3, 'summary'],
      [7, 3, 'scale'], [9, 3, 'scale'], [12, 3, 'scale'],
      [3, 4, 'vertical'], [3, 5, 'vertical'], [3, 6, 'vertical'],
      [9, 4, 'full'], [3, 'auto', 'full'],
    ]) {
      card.setConfig({ entity: 'sensor.example', mode, grid_options: { columns, rows } });
      assert.match(card.shadowRoot.innerHTML, new RegExp(`<ha-card data-layout="${expected}"${rows === 'auto' ? ' class' : ' data-fixed-rows'}`));
    }
  }
});

test('reads a Home Assistant sensor state and selects the strictest threshold', () => {
  assert.equal(evaluate(config, '30').threshold.color, '#ffad43');
  const danger = evaluate(config, '10');
  assert.equal(danger.threshold.color, '#ff536f');
  assert.equal(danger.threshold.alert, true);
  assert.equal(danger.percent, 10);
});

test('sensor health changes from green to orange and blinking red', () => {
  const now = 1000000;
  assert.equal(sensorHealth(true, now, now).level, 'healthy');
  assert.equal(sensorHealth(true, now - 59999, now).level, 'healthy');
  assert.equal(sensorHealth(true, now - 60000, now).level, 'warning');
  assert.equal(sensorHealth(true, now - 120000, now).level, 'danger');
  assert.equal(sensorHealth(false, now, now).level, 'danger');
  assert.equal(sensorHealth(true, NaN, now).level, 'unknown');
});

test('sensor icon updates on the age timer without a new Home Assistant state', (context) => {
  const card = new (elements.get('card-future'))();
  const indicator = { classList: {}, setAttribute(name, value) { this[name] = value; } };
  card.shadowRoot.querySelector = (selector) => selector === '.sensor-health' ? indicator : null;
  card._sensorAvailable = true;
  context.mock.method(Date, 'now', () => 1000000);
  card._sensorAt = 940000;
  card._updatePacketAge();
  assert.equal(indicator.className, 'sensor-health warning');
  card._sensorAt = 880000;
  card._updatePacketAge();
  assert.equal(indicator.className, 'sensor-health danger');
  assert.equal(indicator['aria-label'], 'Нет данных от датчика более 2 минут');
});

test('controller may be online while the selected sensor has stopped reporting', () => {
  const Card = elements.get('card-future');
  const card = new Card();
  const now = Date.now();
  card.setConfig({ entity: 'sensor.humidity', connection_entity: 'binary_sensor.receiver_connection' });
  card.hass = { states: {
    'sensor.humidity': { state: '42', attributes: {}, last_reported: new Date(now - 130000).toISOString() },
    'binary_sensor.receiver_connection': { state: 'on', attributes: {}, last_updated: new Date(now).toISOString() },
  } };
  assert.match(card.shadowRoot.innerHTML, /class="network"[^>]*Контроллер в сети/);
  assert.match(card.shadowRoot.innerHTML, /class="sensor-health danger"/);
  assert.doesNotMatch(card.shadowRoot.innerHTML, /В НОРМЕ/);
  assert.doesNotMatch(card.shadowRoot.innerHTML, /<div class="status-block/);
});

test('higher thresholds work and normal readings use the base color', () => {
  assert.equal(evaluate(config, '48').color, '#26d8f5');
  const hot = normalizeConfig({ entity: 'sensor.temperature', direction: 'above', thresholds: [
    { value: 30, color: '#ffad43' }, { value: 40, color: '#ff536f', alert: true },
  ] });
  assert.equal(evaluate(hot, '42').threshold.value, 40);
});

test('unavailable, unknown, and non-numeric states do not activate thresholds', () => {
  for (const state of [undefined, 'unavailable', 'unknown', '']) {
    const result = evaluate(config, state);
    assert.equal(result.available, false);
    assert.equal(result.threshold, null);
  }
});

test('invalid configuration is rejected', () => {
  assert.throws(() => normalizeConfig({}), /entity/);
  assert.throws(() => normalizeConfig({ entity: 'sensor.one', min: 10, max: 10 }), /max/);
  assert.throws(() => normalizeConfig({ entity: 'sensor.one', thresholds: [{ value: 'oops' }] }), /value/);
});

test('card reacts to hass state changes and keeps warning text inside the card', () => {
  const Card = elements.get('card-future');
  const card = new Card();
  card.setConfig(config);
  card.hass = { states: { 'sensor.soil_moisture': { state: '48', attributes: { unit_of_measurement: '%', friendly_name: 'Влажность' } } } };
  assert.match(card.shadowRoot.innerHTML, /Влажность/);
  assert.doesNotMatch(card.shadowRoot.innerHTML, /class="message alert-message"/);
  card.hass = { states: { 'sensor.soil_moisture': { state: '10', attributes: { unit_of_measurement: '%' } } } };
  assert.match(card.shadowRoot.innerHTML, /Требуется полив/);
  assert.match(card.shadowRoot.innerHTML, /class="message alert-message"/);
  card.hass = { states: { 'sensor.soil_moisture': { state: 'unavailable', attributes: {} } } };
  assert.match(card.shadowRoot.innerHTML, /НЕТ ДАННЫХ/);
});

test('the active threshold alone controls blinking of the value in the circle', () => {
  const Card = elements.get('card-future');
  const card = new Card();
  card.setConfig({ entity: 'sensor.soil_moisture', style: 'radar', thresholds: [
    { value: 30, color: '#ffad43', message: 'Низкая влажность', blink_value: true },
    { value: 10, color: '#ff536f', message: 'Срочно полить', blink_value: false },
  ] });
  card.hass = { states: { 'sensor.soil_moisture': { state: '25', attributes: {} } } };
  assert.match(card.shadowRoot.innerHTML, /class="gauge radar blink-value"/);
  assert.match(card.shadowRoot.innerHTML, /Низкая влажность/);
  card.hass = { states: { 'sensor.soil_moisture': { state: '8', attributes: {} } } };
  assert.match(card.shadowRoot.innerHTML, /class="gauge radar "/);
  assert.doesNotMatch(card.shadowRoot.innerHTML, /class="gauge radar blink-value"/);
  assert.match(card.shadowRoot.innerHTML, /Срочно полить/);
});

test('all ten gauge styles are accepted', () => {
  for (const style of ['orbit', 'ring', 'ticks', 'dots', 'arc', 'radar', 'halo', 'turbine', 'concentric', 'spokes']) {
    assert.equal(normalizeConfig({ entity: 'sensor.one', style }).style, style);
  }
});

test('new circular styles are selectable for numeric and leak cards', () => {
  const Card = elements.get('card-future');
  const Editor = elements.get('card-future-editor');
  for (const mode of ['numeric', 'leak']) {
    const entity = mode === 'leak' ? 'binary_sensor.leak' : 'sensor.one';
    const editor = new Editor();
    editor.setConfig({ entity, mode });
    for (const [style, label] of [['turbine', 'Турбина'], ['concentric', 'Концентрические кольца'], ['spokes', 'Лучевой диск']]) {
      assert.match(editor.shadowRoot.innerHTML, new RegExp(`<option value="${style}"[^>]*>${label}</option>`));
      const card = new Card();
      card.setConfig({ entity, mode, style });
      card.hass = { states: { [entity]: { state: mode === 'leak' ? 'on' : '42', attributes: {} } } };
      assert.match(card.shadowRoot.innerHTML.split('</style>')[1], new RegExp(`class="gauge ${mode === 'leak' ? 'leak-gauge ' : ''}${style}`));
      if (mode === 'numeric') assert.match(card.shadowRoot.innerHTML, /--progress:42%/);
      if (mode === 'leak') assert.match(card.shadowRoot.innerHTML, /--progress:100%/);
    }
  }
});

test('simple ring style appears in the card and visual editor', () => {
  const Card = elements.get('card-future');
  const card = new Card();
  card.setConfig({ entity: 'sensor.one', style: 'ring' });
  assert.match(card.shadowRoot.innerHTML, /class="gauge ring /);
  const Editor = elements.get('card-future-editor');
  const editor = new Editor();
  editor.setConfig({ entity: 'sensor.one', style: 'ring' });
  assert.match(editor.shadowRoot.innerHTML, /Простое кольцо/);
});

test('visual editor saves blink_value independently for each threshold', () => {
  const Editor = elements.get('card-future-editor');
  const editor = new Editor();
  editor.setConfig({ entity: 'sensor.one', thresholds: [
    { value: 30, color: '#ffad43' },
    { value: 10, color: '#ff536f', alert: true },
  ] });
  assert.match(editor.shadowRoot.innerHTML, /Мигать значению внутри круга/);
  editor._change({ target: { dataset: { field: 'blink_value' }, type: 'checkbox', checked: true, closest: () => ({ dataset: { index: '0' } }) } });
  assert.equal(editor.lastEvent.detail.config.thresholds[0].blink_value, true);
  assert.equal(editor.lastEvent.detail.config.thresholds[1].blink_value, undefined);
  assert.equal(editor.lastEvent.detail.config.thresholds[1].alert, true);
});

test('enabled threshold sound starts automatically, stops outside the threshold, and can be muted', async () => {
  const starts = [];
  const audioParam = () => ({ setValueAtTime() {}, exponentialRampToValueAtTime() {} });
  window.AudioContext = class {
    constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; window._testAudioContext = this; }
    async resume() { this.state = 'running'; }
    createOscillator() { return { frequency: audioParam(), connect() {}, start: () => starts.push('start'), stop() {} }; }
    createGain() { return { gain: audioParam(), connect() {} }; }
  };
  const Card = elements.get('card-future');
  const card = new Card();
  card.setConfig({ entity: 'sensor.one', thresholds: [{ value: 30, sound_enabled: true, sound: 'soft_chime' }] });
  card.hass = { states: { 'sensor.one': { state: '50', attributes: {} } } };
  assert.match(card.shadowRoot.innerHTML, /Выключить звуковые оповещения/);
  assert.match(card.shadowRoot.innerHTML, /class="telemetry">.*class="network.*class="sensor-health.*class="battery.*class="sound-button"/);
  assert.equal(card._soundArmed, true);
  assert.match(card.shadowRoot.innerHTML, /aria-pressed="true" aria-label="Выключить звуковые оповещения"/);
  assert.match(card.shadowRoot.innerHTML, /M16 8a5 5 0 0 1 0 8/);
  card.hass = { states: { 'sensor.one': { state: '25', attributes: {} } } };
  await new Promise(setImmediate);
  assert.equal(starts.length, 2);
  card.hass = { states: { 'sensor.one': { state: '24', attributes: {} } } };
  assert.equal(starts.length, 2);
  card.hass = { states: { 'sensor.one': { state: '50', attributes: {} } } };
  card.hass = { states: { 'sensor.one': { state: '29', attributes: {} } } };
  assert.equal(starts.length, 4);
  await card._toggleSound();
  assert.equal(card._soundArmed, false);
  card.hass = { states: { 'sensor.one': { state: '50', attributes: {} } } };
  card.hass = { states: { 'sensor.one': { state: '20', attributes: {} } } };
  assert.equal(starts.length, 4);
  await card._toggleSound();
  assert.equal(starts.length, 6);
});

test('numeric alarm repeats the selected count and cancels immediately when the threshold clears', async () => {
  const pending = new Map();
  const originalSetTimeout = global.setTimeout;
  const originalClearTimeout = global.clearTimeout;
  let nextId = 0;
  global.setTimeout = (callback) => { const id = ++nextId; pending.set(id, callback); return id; };
  global.clearTimeout = (id) => pending.delete(id);
  const tick = () => {
    const [id, callback] = pending.entries().next().value;
    pending.delete(id);
    callback();
  };
  const card = new (elements.get('card-future'))();
  try {
    card.setConfig({ entity: 'sensor.one', thresholds: [{ value: 30, sound_enabled: true, sound_repeats: 3 }] });
    card.hass = { states: { 'sensor.one': { state: '50', attributes: {} } } };
    card.hass = { states: { 'sensor.one': { state: '25', attributes: {} } } };
    assert.equal(card._activeOscillators.size, 2);
    assert.equal(pending.size, 1);
    tick();
    assert.equal(card._activeOscillators.size, 4);
    tick();
    assert.equal(card._activeOscillators.size, 6);
    assert.equal(pending.size, 0);
    card.hass = { states: { 'sensor.one': { state: '50', attributes: {} } } };
    card.hass = { states: { 'sensor.one': { state: '25', attributes: {} } } };
    assert.equal(pending.size, 1);
    card.hass = { states: { 'sensor.one': { state: '50', attributes: {} } } };
    assert.equal(card._activeOscillators.size, 0);
    assert.equal(pending.size, 0);
  } finally {
    card._stopAlarmSound();
    global.setTimeout = originalSetTimeout;
    global.clearTimeout = originalClearTimeout;
  }
});

test('ten repeats run without pressing the speaker, including an active state on first load', () => {
  const pending = new Map();
  const originalSetTimeout = global.setTimeout;
  const originalClearTimeout = global.clearTimeout;
  let nextId = 0;
  global.setTimeout = (callback) => { const id = ++nextId; pending.set(id, callback); return id; };
  global.clearTimeout = (id) => pending.delete(id);
  const card = new (elements.get('card-future'))();
  try {
    card.setConfig({ entity: 'sensor.one', thresholds: [{ value: 30, sound_enabled: true, sound_repeats: 10 }] });
    card.hass = { states: { 'sensor.one': { state: '25', attributes: {} } } };
    assert.equal(card._activeOscillators.size, 2);
    for (let count = 1; count < 10; count++) {
      assert.equal(pending.size, 1);
      const [id, callback] = pending.entries().next().value;
      pending.delete(id);
      callback();
    }
    assert.equal(card._activeOscillators.size, 20);
    assert.equal(pending.size, 0);
    card.hass = { states: { 'sensor.one': { state: '50', attributes: {} } } };
    assert.equal(card._activeOscillators.size, 0);
  } finally {
    card._stopAlarmSound();
    global.setTimeout = originalSetTimeout;
    global.clearTimeout = originalClearTimeout;
  }
});

test('a blocked browser alarm starts after audio unlock only while its threshold remains active', async () => {
  const context = window._testAudioContext;
  const originalResume = context.resume;
  const resolvers = [];
  context.resume = () => new Promise((resolve) => resolvers.push(resolve));
  context.state = 'suspended';
  const card = new (elements.get('card-future'))();
  try {
    card.setConfig({ entity: 'sensor.one', thresholds: [{ value: 30, sound_enabled: true }] });
    card.hass = { states: { 'sensor.one': { state: '25', attributes: {} } } };
    assert.ok(card._pendingAlarm);
    context.state = 'running';
    resolvers.shift()();
    await new Promise(setImmediate);
    assert.equal(card._activeOscillators.size, 2);
    card.hass = { states: { 'sensor.one': { state: '50', attributes: {} } } };
    context.state = 'suspended';
    card.hass = { states: { 'sensor.one': { state: '20', attributes: {} } } };
    assert.ok(card._pendingAlarm);
    card.hass = { states: { 'sensor.one': { state: '50', attributes: {} } } };
    context.state = 'running';
    resolvers.shift()();
    await new Promise(setImmediate);
    assert.equal(card._activeOscillators.size, 0);
  } finally {
    card._stopAlarmSound();
    context.resume = originalResume;
    context.state = 'running';
  }
});

test('a normal click on the Home Assistant page unlocks a pending alarm', async () => {
  const listeners = {};
  const previousDocument = global.document;
  global.document = { addEventListener: (type, listener) => { listeners[type] = listener; } };
  const context = window._testAudioContext;
  const originalResume = context.resume;
  let attempts = 0;
  context.state = 'suspended';
  context.resume = () => {
    attempts += 1;
    if (attempts === 1) return new Promise(() => {});
    context.state = 'running';
    return Promise.resolve();
  };
  const card = new (elements.get('card-future'))();
  try {
    card.setConfig({ entity: 'sensor.one', thresholds: [{ value: 30, sound_enabled: true }] });
    card.connectedCallback();
    card.hass = { states: { 'sensor.one': { state: '20', attributes: {} } } };
    assert.ok(card._pendingAlarm);
    assert.equal(card._activeOscillators.size, 0);
    listeners.pointerdown();
    await new Promise(setImmediate);
    assert.equal(card._activeOscillators.size, 2);
  } finally {
    card.disconnectedCallback();
    context.resume = originalResume;
    context.state = 'running';
    global.document = previousDocument;
  }
});

test('continuous leak alarm stops on dry state and when sound is muted', async () => {
  const pending = new Map();
  const originalSetTimeout = global.setTimeout;
  const originalClearTimeout = global.clearTimeout;
  let nextId = 0;
  global.setTimeout = (callback) => { const id = ++nextId; pending.set(id, callback); return id; };
  global.clearTimeout = (id) => pending.delete(id);
  const tick = () => {
    const [id, callback] = pending.entries().next().value;
    pending.delete(id);
    callback();
  };
  const card = new (elements.get('card-future'))();
  try {
    card.setConfig({ entity: 'binary_sensor.leak', mode: 'leak', leak_sound_enabled: true, leak_sound_repeats: 'continuous' });
    card.hass = { states: { 'binary_sensor.leak': { state: 'off', attributes: {} } } };
    card.hass = { states: { 'binary_sensor.leak': { state: 'on', attributes: {} } } };
    tick();
    tick();
    assert.equal(pending.size, 1);
    card.hass = { states: { 'binary_sensor.leak': { state: 'off', attributes: {} } } };
    assert.equal(card._activeOscillators.size, 0);
    assert.equal(pending.size, 0);
    card.hass = { states: { 'binary_sensor.leak': { state: 'on', attributes: {} } } };
    assert.equal(pending.size, 1);
    await card._toggleSound();
    assert.equal(card._soundArmed, false);
    assert.equal(pending.size, 0);
    assert.equal(card._activeOscillators.size, 0);
  } finally {
    card._stopAlarmSound();
    global.setTimeout = originalSetTimeout;
    global.clearTimeout = originalClearTimeout;
  }
});

test('repeat settings are normalized and editable for each card mode', () => {
  assert.equal(normalizeConfig({ entity: 'sensor.one', thresholds: [{ value: 30 }] }).thresholds[0].sound_repeats, 1);
  assert.equal(normalizeConfig({ entity: 'sensor.one', thresholds: [{ value: 30, sound_repeats: '10' }] }).thresholds[0].sound_repeats, 10);
  assert.equal(normalizeConfig({ entity: 'binary_sensor.leak', mode: 'leak', leak_sound_repeats: 'continuous' }).leak_sound_repeats, 'continuous');
  assert.equal(normalizeConfig({ entity: 'binary_sensor.leak', mode: 'leak', leak_sound_repeats: 7 }).leak_sound_repeats, 1);
  const editor = new (elements.get('card-future-editor'))();
  editor.setConfig({ entity: 'sensor.one', thresholds: [{ value: 30 }] });
  assert.match(editor.shadowRoot.innerHTML, /data-field="sound_repeats"/);
  editor._change({ target: { dataset: { field: 'sound_repeats' }, type: 'select-one', value: '5', closest: () => ({ dataset: { index: '0' } }) } });
  assert.equal(editor.lastEvent.detail.config.thresholds[0].sound_repeats, '5');
  editor.setConfig({ entity: 'binary_sensor.leak', mode: 'leak' });
  assert.match(editor.shadowRoot.innerHTML, /data-field="leak_sound_repeats"/);
});

test('editor exposes nine sound choices and stores selection per threshold', () => {
  const Editor = elements.get('card-future-editor');
  const editor = new Editor();
  editor.setConfig({ entity: 'sensor.one', thresholds: [{ value: 30 }] });
  for (const sound of ['soft_chime', 'soft_wave', 'future_ping', 'sonar', 'cosmic_siren', 'nebula_siren', 'orbital_echo', 'starlight', 'pulse_beacon']) {
    assert.match(editor.shadowRoot.innerHTML, new RegExp(`value="${sound}"`));
  }
  editor._change({ target: { dataset: { field: 'sound' }, type: 'select-one', value: 'sonar', closest: () => ({ dataset: { index: '0' } }) } });
  assert.equal(editor.lastEvent.detail.config.thresholds[0].sound, 'sonar');
});

test('progress ring thickness defaults to 2 and stays within 0 to 10', () => {
  assert.equal(normalizeConfig({ entity: 'sensor.one' }).ring_thickness, 2);
  assert.equal(normalizeConfig({ entity: 'sensor.one', ring_thickness: -5 }).ring_thickness, 0);
  assert.equal(normalizeConfig({ entity: 'sensor.one', ring_thickness: 15 }).ring_thickness, 10);
  const Card = elements.get('card-future');
  const card = new Card();
  card.setConfig({ entity: 'sensor.one', ring_thickness: 0 });
  assert.match(card.shadowRoot.innerHTML, /ring-zero/);
  card.setConfig({ entity: 'sensor.one', ring_thickness: 10 });
  assert.match(card.shadowRoot.innerHTML, /--ring-inner:52%/);
});

test('visual editor stores ring thickness as a number', () => {
  const Editor = elements.get('card-future-editor');
  const editor = new Editor();
  editor.setConfig({ entity: 'sensor.one', thresholds: [] });
  assert.match(editor.shadowRoot.innerHTML, /Толщина заполнения круга/);
  editor._change({ target: { dataset: { field: 'ring_thickness' }, type: 'range', value: '7', closest: () => null } });
  assert.equal(editor.lastEvent.detail.config.ring_thickness, 7);
});

test('circle diameter is configurable, capped by the grid, and the value has no caption', () => {
  const Card = elements.get('card-future');
  const card = new Card();
  card.setConfig({ entity: 'sensor.power', circle_size: 240, grid_options: { columns: 3, rows: 2 } });
  card.hass = { states: { 'sensor.power': { state: '42', attributes: { unit_of_measurement: 'W' } } } };
  assert.match(card.shadowRoot.innerHTML, /--circle-size:240px;--circle-cap:74px/);
  assert.doesNotMatch(card.shadowRoot.innerHTML, /ТЕКУЩЕЕ/);
  assert.match(card.shadowRoot.innerHTML, /<span class="number">42<small>W<\/small><\/span>/);
  assert.equal(normalizeConfig({ entity: 'sensor.power', circle_size: 1000 }).circle_size, 240);
  const Editor = elements.get('card-future-editor');
  const editor = new Editor();
  editor.setConfig({ entity: 'sensor.power', circle_size: 240, grid_options: { columns: 3, rows: 2 } });
  assert.match(editor.shadowRoot.innerHTML, /Диаметр круга \(48–74 px\)/);
  assert.match(editor.shadowRoot.innerHTML, /data-field="circle_size"[^>]*max="74"[^>]*value="74"/);
  editor._change({ target: { dataset: { field: 'circle_size' }, type: 'range', value: '240', closest: () => null } });
  assert.equal(editor.lastEvent.detail.config.circle_size, 74);
});

test('temperature detail shows sensor value and Celsius instead of scale percent', () => {
  const Card = elements.get('card-future');
  const card = new Card();
  card.setConfig({ entity: 'sensor.room_temperature', min: 0, max: 60 });
  card.hass = { states: { 'sensor.room_temperature': { state: '25', attributes: { unit_of_measurement: '°C' } } } };
  assert.match(card.shadowRoot.innerHTML, /--progress:42%/);
  assert.match(card.shadowRoot.innerHTML, /<div class="detail-head"><span class="telemetry">.*<strong>25<small>°C<\/small><\/strong>/);
  assert.doesNotMatch(card.shadowRoot.innerHTML, /<strong>42<small>%<\/small><\/strong>/);
});

test('moisture binary sensor maps off to dry and on to wet', () => {
  assert.equal(leakState('off'), 'dry');
  assert.equal(leakState('on'), 'wet');
  assert.equal(leakState('0'), 'dry');
  assert.equal(leakState('1'), 'wet');
  assert.equal(leakState(false), 'dry');
  assert.equal(leakState(true), 'wet');
  assert.equal(leakState('False'), 'dry');
  assert.equal(leakState('TRUE'), 'wet');
  assert.equal(leakState('unknown'), 'unavailable');
  assert.equal(leakState('on', true), 'dry');
});

test('leak card keeps the design and changes status color on water detection', () => {
  const Card = elements.get('card-future');
  const card = new Card();
  card.setConfig({ entity: 'binary_sensor.kitchen_leak', mode: 'leak', battery_entity: 'sensor.kitchen_leak_battery' });
  const hass = (state) => ({ states: {
    'binary_sensor.kitchen_leak': { state, attributes: { friendly_name: 'Датчик протечки' } },
    'sensor.kitchen_leak_battery': { state: '82', attributes: {} },
  } });
  card.hass = hass('off');
  assert.match(card.shadowRoot.innerHTML, /Сухо — протечки нет/);
  assert.match(card.shadowRoot.innerHTML, /--accent:#26d8f5/);
  assert.match(card.shadowRoot.innerHTML, /Заряд батареи 82%/);
  assert.match(card.shadowRoot.innerHTML, /class="gauge leak-gauge dots/);
  card.hass = hass('on');
  assert.match(card.shadowRoot.innerHTML, /Протечка обнаружена/);
  assert.match(card.shadowRoot.innerHTML, /Обнаружена вода/);
  assert.match(card.shadowRoot.innerHTML, /--accent:#ff536f/);
  assert.match(card.shadowRoot.innerHTML, /leak-card is-wet alert/);
  card.hass = hass('unavailable');
  assert.match(card.shadowRoot.innerHTML, /Нет данных/);
  assert.doesNotMatch(card.shadowRoot.innerHTML, /leak-card is-wet/);
});

test('compact leak card keeps the sound control next to the telemetry icons', () => {
  const Card = elements.get('card-future');
  const card = new Card();
  card.setConfig({ entity: 'binary_sensor.leak', mode: 'leak', leak_sound_enabled: true, grid_options: { columns: 3, rows: 2 } });
  card.hass = { states: { 'binary_sensor.leak': { state: 'off', attributes: {} } } };
  assert.match(card.shadowRoot.innerHTML, /data-layout="compact"/);
  assert.match(card.shadowRoot.innerHTML, /class="telemetry">.*class="network.*class="sensor-health.*class="battery.*class="sound-button"/);
});

test('telemetry icons can be shown independently in both card modes, with legacy hidden setting preserved', () => {
  const toggles = ['show_network_indicator', 'show_sensor_indicator', 'show_battery_indicator', 'show_sound_indicator'];
  for (const key of toggles) assert.equal(normalizeConfig({ entity: 'sensor.one' })[key], true);
  const Editor = elements.get('card-future-editor');
  const editor = new Editor();
  editor.setConfig({ entity: 'sensor.one' });
  for (const key of toggles) assert.match(editor.shadowRoot.innerHTML, new RegExp(`data-field="${key}" checked`));
  editor._change({ target: { dataset: { field: 'show_network_indicator' }, type: 'checkbox', checked: false, closest: () => null } });
  assert.equal(editor.lastEvent.detail.config.show_network_indicator, false);

  const Card = elements.get('card-future');
  for (const mode of ['numeric', 'leak']) {
    const card = new Card();
    const entity = mode === 'leak' ? 'binary_sensor.leak' : 'sensor.one';
    const config = mode === 'leak'
      ? { entity, mode, leak_sound_enabled: true, show_indicators: false }
      : { entity, mode, thresholds: [{ value: 30, sound_enabled: true }], show_indicators: false };
    card.setConfig(config);
    card.hass = { states: { [entity]: { state: mode === 'leak' ? 'off' : '50', attributes: { battery_level: 82 } } } };
    const markup = card.shadowRoot.innerHTML.split('</style>')[1];
    assert.doesNotMatch(markup, /class="telemetry"|class="sound-button"/);
    card.setConfig({ ...config, show_indicators: true });
    const withIndicators = card.shadowRoot.innerHTML.split('</style>')[1];
    assert.match(withIndicators, /class="telemetry">.*class="network.*class="sensor-health.*class="battery.*class="sound-button"/);
    for (const [key, marker] of [['show_network_indicator', 'class="network'], ['show_sensor_indicator', 'class="sensor-health'], ['show_battery_indicator', 'class="battery'], ['show_sound_indicator', 'class="sound-button']]) {
      card.setConfig({ ...config, [key]: true });
      const single = card.shadowRoot.innerHTML.split('</style>')[1];
      assert.match(single, new RegExp(marker));
    }
  }
});

test('optional numeric indicator follows its own sensor and escapes its metadata', () => {
  const editor = new (elements.get('card-future-editor'))();
  editor.setConfig({ entity: 'sensor.one', show_extra_indicator: true, extra_entity: 'sensor.power', extra_icon: 'bolt' });
  assert.match(editor.shadowRoot.innerHTML, /data-field="show_extra_indicator" checked/);
  assert.match(editor.shadowRoot.innerHTML, /data-field="extra_entity"/);
  assert.match(editor.shadowRoot.innerHTML, /<option value="bolt" selected>/);

  const card = new (elements.get('card-future'))();
  card.setConfig({ entity: 'sensor.one', show_extra_indicator: true, extra_entity: 'sensor.power', extra_icon: 'bolt', show_indicators: false });
  const main = { state: '42', attributes: {} };
  card.hass = { states: { 'sensor.one': main, 'sensor.power': { state: '1000', attributes: { unit_of_measurement: 'W', friendly_name: 'Нагрузка' } } } };
  assert.match(card.shadowRoot.innerHTML, /class="extra-indicator"[^>]*Нагрузка: 1000 W/);
  assert.match(card.shadowRoot.innerHTML, /class="extra-value">1000<small>W<\/small>/);
  card.hass = { states: { 'sensor.one': main, 'sensor.power': { state: '725.46', attributes: { unit_of_measurement: '<W>', friendly_name: '<script>' } } } };
  assert.match(card.shadowRoot.innerHTML, /class="extra-value">725\.5<small>&lt;W&gt;<\/small>/);
  assert.doesNotMatch(card.shadowRoot.innerHTML.split('</style>')[1], /<script>/);
  card.hass = { states: { 'sensor.one': main, 'sensor.power': { state: 'unavailable', attributes: {} } } };
  assert.match(card.shadowRoot.innerHTML, /class="extra-value">—<\/span>/);
  assert.equal(normalizeConfig({ entity: 'sensor.one', extra_icon: 'bad' }).extra_icon, 'gauge');
});

test('updates, linear scale and centered title color can be configured in both modes', () => {
  const defaults = normalizeConfig({ entity: 'sensor.one' });
  assert.equal(defaults.show_updates, true);
  assert.equal(defaults.show_linear_indicator, true);
  assert.equal(defaults.title_color, '');
  const editor = new (elements.get('card-future-editor'))();
  editor.setConfig({ entity: 'sensor.one' });
  assert.match(editor.shadowRoot.innerHTML, /class="name-row".*data-field="title_color"/);
  assert.match(editor.shadowRoot.innerHTML, /data-field="show_updates" checked/);
  assert.match(editor.shadowRoot.innerHTML, /data-field="show_linear_indicator" checked/);
  editor._change({ target: { dataset: { field: 'show_updates' }, type: 'checkbox', checked: false, closest: () => null } });
  assert.equal(editor.lastEvent.detail.config.show_updates, false);
  editor._change({ target: { dataset: { field: 'title_color' }, type: 'color', value: '#ffad43', closest: () => null } });
  assert.equal(editor.lastEvent.detail.config.title_color, '#ffad43');

  for (const mode of ['numeric', 'leak']) {
    const entity = mode === 'leak' ? 'binary_sensor.leak' : 'sensor.one';
    const card = new (elements.get('card-future'))();
    card.setConfig({ entity, mode, name: 'Тест', title_color: '#ffad43', show_updates: false, show_linear_indicator: false });
    card.hass = { states: { [entity]: { state: mode === 'leak' ? 'off' : '42', attributes: {} } } };
    const markup = card.shadowRoot.innerHTML.split('</style>')[1];
    assert.match(markup, /--title-color:#ffad43/);
    assert.match(markup, /<div class="title">Тест<\/div>/);
    assert.doesNotMatch(markup, /class="packet-age"|class="bar"|class="range"|class="leak-segments"/);
    assert.match(card.shadowRoot.innerHTML, /ha-card\.leak-card \.title\{color:var\(--title-color\);text-align:center\}/);
  }
});

test('title visibility, font size and top or bottom position work in both card modes', () => {
  const defaults = normalizeConfig({ entity: 'sensor.one' });
  assert.equal(defaults.show_title, true);
  assert.equal(defaults.title_size, null);
  assert.equal(defaults.title_position, 'top');
  assert.equal(normalizeConfig({ entity: 'sensor.one', title_size: 5 }).title_size, 10);
  assert.equal(normalizeConfig({ entity: 'sensor.one', title_size: 90 }).title_size, 48);

  const editor = new (elements.get('card-future-editor'))();
  editor.setConfig({ entity: 'sensor.one' });
  assert.match(editor.shadowRoot.innerHTML, /data-field="show_title" checked/);
  assert.match(editor.shadowRoot.innerHTML, /data-field="title_size" type="number" value="24" min="10" max="48"/);
  assert.match(editor.shadowRoot.innerHTML, /data-field="title_position"/);
  assert.match(editor.shadowRoot.innerHTML, /data-field="title_color"/);
  editor._change({ target: { dataset: { field: 'title_position' }, type: 'select-one', value: 'bottom', closest: () => null } });
  assert.equal(editor.lastEvent.detail.config.title_position, 'bottom');
  editor._change({ target: { dataset: { field: 'title_size' }, type: 'number', value: '32', closest: () => null } });
  assert.equal(editor.lastEvent.detail.config.title_size, 32);

  for (const mode of ['numeric', 'leak']) {
    const entity = mode === 'leak' ? 'binary_sensor.leak' : 'sensor.one';
    const card = new (elements.get('card-future'))();
    const base = { entity, mode, name: 'Мой датчик', title_color: '#ffad43', show_updates: false };
    card.setConfig({ ...base, title_position: 'bottom', title_size: 32 });
    card.hass = { states: { [entity]: { state: mode === 'leak' ? 'off' : '42', attributes: {} } } };
    let markup = card.shadowRoot.innerHTML.split('</style>')[1];
    assert.match(markup, /class="[^"]*title-at-bottom/);
    assert.match(markup, /--title-color:#ffad43;--title-size:32px/);
    assert.ok(markup.indexOf('class="title title-bottom"') > markup.indexOf(mode === 'leak' ? 'class="leak-main"' : 'class="main"'));
    card.setConfig({ ...base, show_title: false, title_position: 'bottom' });
    markup = card.shadowRoot.innerHTML.split('</style>')[1];
    assert.doesNotMatch(markup, /class="title/);
    assert.doesNotMatch(markup, /title-at-bottom/);
    card.setConfig(base);
    markup = card.shadowRoot.innerHTML.split('</style>')[1];
    assert.ok(markup.indexOf('class="title"') < markup.indexOf(mode === 'leak' ? 'class="leak-main"' : 'class="main"'));
  }
});

test('enabled title remains visible in card sizes up to six columns and three rows', () => {
  const Card = elements.get('card-future');
  for (const mode of ['numeric', 'leak']) {
    const entity = mode === 'leak' ? 'binary_sensor.leak' : 'sensor.one';
    for (const [columns, rows] of [[3, 2], [3, 3], [6, 2], [6, 3]]) {
      const card = new Card();
      card.setConfig({ entity, mode, name: 'Название датчика', show_title: true, grid_options: { columns, rows } });
      const markup = card.shadowRoot.innerHTML.split('</style>')[1];
      assert.match(markup, /data-small-title/);
      assert.match(markup, /<div class="title">Название датчика<\/div>/);
      card.setConfig({ entity, mode, name: 'Название датчика', show_title: false, grid_options: { columns, rows } });
      assert.doesNotMatch(card.shadowRoot.innerHTML.split('</style>')[1], /data-small-title|class="title"/);
    }
  }
});

test('editor offers a boolean card and suggests binary sensors', () => {
  const Editor = elements.get('card-future-editor');
  const editor = new Editor();
  editor.setConfig({ entity: 'binary_sensor.kitchen_leak', mode: 'leak' });
  assert.match(editor.shadowRoot.innerHTML, /Датчик протечки воды/);
  assert.match(editor.shadowRoot.innerHTML, /Датчик батареи/);
  assert.match(editor.shadowRoot.innerHTML, /Инвертировать состояние/);
  assert.match(editor.shadowRoot.innerHTML, /Булевый показатель/);
  assert.match(editor.shadowRoot.innerHTML, /Источник состояния/);
  assert.match(editor.shadowRoot.innerHTML, /Текст оповещения/);
  assert.match(editor.shadowRoot.innerHTML, /Стиль индикатора/);
  assert.match(editor.shadowRoot.innerHTML, /Толщина кольца/);
  const Card = elements.get('card-future');
  const suggestion = window.customCards[0].getEntitySuggestion({ states: {
    'binary_sensor.kitchen_leak': { attributes: { device_class: 'moisture' } },
  } }, 'binary_sensor.kitchen_leak');
  assert.equal(suggestion.config.mode, 'boolean');
});

test('boolean card accepts generic binary sensors and retains water styling for moisture sensors', () => {
  const Card = elements.get('card-future');
  const Editor = elements.get('card-future-editor');
  const generic = new Card();
  generic.setConfig({ entity: 'binary_sensor.front_door', mode: 'boolean', thresholds: [] });
  generic.hass = { states: { 'binary_sensor.front_door': { state: 'on', attributes: { device_class: 'door' } } } };
  assert.match(generic.shadowRoot.innerHTML, /Активно/);
  assert.doesNotMatch(generic.shadowRoot.innerHTML, /Протечка обнаружена|circle cx="43" cy="24"/);
  const water = new Card();
  water.setConfig({ entity: 'binary_sensor.kitchen_water', mode: 'boolean' });
  water.hass = { states: { 'binary_sensor.kitchen_water': { state: 'on', attributes: { device_class: 'moisture' } } } };
  assert.match(water.shadowRoot.innerHTML, /Протечка обнаружена/);
  assert.match(water.shadowRoot.innerHTML, /circle cx="43" cy="24"/);
  const editor = new Editor();
  editor.setConfig({ entity: 'binary_sensor.front_door', mode: 'boolean' });
  assert.match(editor.shadowRoot.innerHTML, /data-field="boolean_icon"/);
  assert.match(editor.shadowRoot.innerHTML, /Надпись: 0 \/ off/);
  assert.doesNotMatch(editor.shadowRoot.innerHTML, /data-field="graph_background"/);
  assert.equal(normalizeConfig({ entity: 'binary_sensor.front_door', mode: 'boolean' }).mode, 'leak');
  const suggestion = window.customCards[0].getEntitySuggestion;
  assert.equal(suggestion({ states: { 'switch.boiler': { state: 'on' } } }, 'switch.boiler').config.mode, 'boolean');
  assert.equal(suggestion({ states: { 'sensor.flag': { state: 'true' } } }, 'sensor.flag').config.mode, 'boolean');
  assert.equal(suggestion({ states: { 'sensor.level': { state: '1' } } }, 'sensor.level').config.mode, undefined);
});

test('leak battery warns below 30%, blinks below 20%, and handles zero and unknown', () => {
  const Card = elements.get('card-future');
  const card = new Card();
  const leakId = 'binary_sensor.kitchen_leak';
  const batteryId = 'sensor.kitchen_leak_battery';
  card.setConfig({ entity: leakId, mode: 'leak', battery_entity: batteryId });
  const leak = { state: 'off', attributes: {} };
  const setBattery = (state) => {
    card.hass = { states: { [leakId]: leak, [batteryId]: { state } } };
    return card.shadowRoot.innerHTML;
  };
  assert.match(setBattery('30'), /<span class="battery"[^>]*>30%<\/span>/);
  assert.match(setBattery('29.9'), /<span class="battery battery-low"/);
  assert.match(setBattery('20'), /<span class="battery battery-low"[^>]*>20%<\/span>/);
  assert.match(setBattery('19.9'), /<span class="battery battery-critical"/);
  assert.match(setBattery('0'), /<span class="battery battery-critical"[^>]*>0%<\/span>/);
  assert.match(setBattery('unavailable'), /<span class="battery battery-unknown"[^>]*>—<\/span>/);
  card.hass = { states: { [leakId]: { state: 'off', attributes: { battery_level: 18 } } } };
  assert.match(card.shadowRoot.innerHTML, /<span class="battery battery-critical"[^>]*>18%<\/span>/);

  let renders = 0;
  card._render = () => { renders += 1; };
  card.hass = { ...card._hass, states: { ...card._hass.states, 'sensor.unrelated': { state: 'on' } } };
  assert.equal(renders, 0, 'unrelated updates do not reset the animation');
});

test('packet age switches from seconds to minutes and hours at exact boundaries', (context) => {
  const card = new (elements.get('card-future'))();
  const ageLabel = { textContent: '' };
  card.shadowRoot.querySelector = () => ageLabel;
  context.mock.method(Date, 'now', () => 10000000);
  for (const [age, expected] of [
    [NaN, '—'], [0, '0 с назад'], [59, '59 с назад'],
    [60, '1:00 мин. назад'], [61, '1:01 мин. назад'], [3599, '59:59 мин. назад'],
    [3600, '1:00 ч назад'], [3660, '1:01 ч назад'],
  ]) {
    card._packetAt = Date.now() - age * 1000;
    card._updatePacketAge();
    assert.equal(ageLabel.textContent, `Обновлено ${expected}`);
  }
});

test('numeric radio card uses the matching battery and connection, and tracks repeated packets', () => {
  const Card = elements.get('card-future');
  const card = new Card();
  const temperature = 'sensor.esp_receiver_49341f_2_temperature';
  const battery = 'sensor.esp_receiver_49341f_2_battery';
  const connection = 'binary_sensor.esp_receiver_49341f_2_connection';
  const ageLabel = { textContent: '' };
  card.shadowRoot.querySelector = (selector) => selector === '.packet-age' ? ageLabel : { addEventListener() {} };
  card.setConfig({ entity: temperature });
  const initial = Date.now();
  const reading = { state: '21' };
  const receive = (state, count, time, age = 0) => {
    card.hass = { states: {
      [temperature]: reading,
      [battery]: { state: '21' },
      [connection]: { state, attributes: { rf_packet_count: count, rf_packet_age_ms: age }, last_updated: new Date(time).toISOString() },
    } };
  };
  receive('on', 10, initial - 11000, 1000);
  assert.match(card.shadowRoot.innerHTML, /class="network"[^>]*Контроллер в сети/);
  assert.match(card.shadowRoot.innerHTML, /class="sensor-health healthy"/);
  assert.match(card.shadowRoot.innerHTML, /<span class="battery battery-low"[^>]*>21%<\/span>/);
  assert.match(ageLabel.textContent, /12 с назад/);
  receive('on', 11, initial);
  assert.match(ageLabel.textContent, /0 с назад/);
  receive('off', 11, initial + 1000, 1000);
  assert.match(card.shadowRoot.innerHTML, /class="network offline"/);
  assert.equal(card._packetAt, initial);
});

test('leak card reads a selected boolean source and applies its own alert settings', () => {
  const Card = elements.get('card-future');
  const card = new Card();
  card.setConfig({ entity: 'binary_sensor.kitchen_leak', state_entity: 'binary_sensor.remote_leak', mode: 'leak', style: 'ring', ring_thickness: 8, wet_message: 'Вода у пола', leak_blink_icon: true, leak_blink_message: true });
  card.hass = { states: {
    'binary_sensor.kitchen_leak': { state: 'unavailable', attributes: { friendly_name: 'Протечка' } },
    'binary_sensor.remote_leak': { state: '1', attributes: {} },
  } };
  assert.match(card.shadowRoot.innerHTML, /leak-card is-wet alert/);
  assert.match(card.shadowRoot.innerHTML, /class="gauge leak-gauge ring blink-icon"/);
  assert.match(card.shadowRoot.innerHTML, /class="leak-message alert-message"/);
  assert.match(card.shadowRoot.innerHTML, /Вода у пола/);
  assert.match(card.shadowRoot.innerHTML, /--ring-inner:56%/);
  const Editor = elements.get('card-future-editor');
  const editor = new Editor();
  editor.setConfig({ entity: 'binary_sensor.kitchen_leak', mode: 'leak' });
  const info = { textContent: '' };
  const attributes = { textContent: '' };
  editor.shadowRoot.querySelector = (selector) => selector === '[data-state-info]' ? info : selector === '[data-state-attributes]' ? attributes : null;
  editor.hass = { states: { 'binary_sensor.kitchen_leak': { state: '0', attributes: { device_class: 'moisture', linkquality: 94 } } } };
  assert.match(info.textContent, /состояние: 0 · карточка: сухо/);
  assert.match(attributes.textContent, /"linkquality": 94/);
  editor._change({ target: { dataset: { field: 'wet_message' }, type: 'text', value: 'Вода у пола', closest: () => null } });
  assert.equal(editor.lastEvent.detail.config.wet_message, 'Вода у пола');
});
