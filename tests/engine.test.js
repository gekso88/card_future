const test = require('node:test');
const assert = require('node:assert/strict');
const { cardState } = require('../engine.js');

const humidity = { value: 48, min: 0, max: 100, direction: 'below', baseColor: '#26d8f5', thresholds: [
  { value: 30, color: '#ffad43', alert: false, message: 'Низкая влажность' },
  { value: 10, color: '#ff536f', alert: true, message: 'Требуется полив' },
] };

test('humidity switches to the first threshold at its boundary', () => {
  assert.equal(cardState({ ...humidity, value: 30 }).color, '#ffad43');
  assert.equal(cardState({ ...humidity, value: 30 }).alert, false);
});

test('the stricter low threshold takes priority and enables the alert', () => {
  const state = cardState({ ...humidity, value: 10 });
  assert.equal(state.color, '#ff536f');
  assert.equal(state.message, 'Требуется полив');
  assert.equal(state.alert, true);
});

test('above thresholds prioritize the highest reached value', () => {
  const card = { ...humidity, direction: 'above', value: 42, thresholds: [
    { value: 30, color: '#ffad43', alert: false },
    { value: 40, color: '#ff536f', alert: true },
  ] };
  assert.equal(cardState(card).color, '#ff536f');
  assert.equal(cardState(card).alert, true);
});

test('normal state uses the base color and no alert', () => {
  const state = cardState(humidity);
  assert.equal(state.color, '#26d8f5');
  assert.equal(state.alert, false);
  assert.equal(state.percent, 48);
});
