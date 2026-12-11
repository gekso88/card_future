const test = require('node:test');
const assert = require('node:assert/strict');

const elements = new Map();
global.HTMLElement = class {
  attachShadow() {
    this.shadowRoot = { innerHTML: '', querySelector: () => ({ addEventListener() {} }) };
    return this.shadowRoot;
  }
};
global.customElements = { get: (tag) => elements.get(tag), define: (tag, klass) => elements.set(tag, klass) };
global.window = { customCards: [] };
const { normalizeConfig, evaluate } = require('../card-future.js');

const config = normalizeConfig({ entity: 'sensor.soil_moisture', min: 0, max: 100, direction: 'below', thresholds: [
  { value: 30, color: '#ffad43', message: 'Низкая влажность' },
  { value: 10, color: '#ff536f', message: 'Требуется полив', alert: true },
] });

test('registers a Lovelace custom card and visual editor', () => {
  assert.ok(elements.has('card-future'));
  assert.ok(elements.has('card-future-editor'));
  assert.equal(window.customCards[0].type, 'card-future');
  assert.equal(typeof elements.get('card-future').getConfigElement, 'function');
});

test('reads a Home Assistant sensor state and selects the strictest threshold', () => {
  assert.equal(evaluate(config, '30').threshold.color, '#ffad43');
  const danger = evaluate(config, '10');
  assert.equal(danger.threshold.color, '#ff536f');
  assert.equal(danger.threshold.alert, true);
  assert.equal(danger.percent, 10);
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
