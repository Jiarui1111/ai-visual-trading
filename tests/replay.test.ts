import test from 'node:test';
import assert from 'node:assert/strict';
import { getFrame, formatMoney } from '../src/shared/replay.ts';
import { officeShift } from '../src/server/scenarios/officeShift.ts';

test('first event leaves opening cash and no position', () => {
  const frame = getFrame(officeShift, 0);
  assert.equal(frame.balance, 1000);
  assert.equal(frame.position, null);
  assert.equal(frame.orders.length, 0);
});

test('rejected candidate cannot generate a trade', () => {
  const frame = getFrame(officeShift, 2);
  assert.equal(frame.candidates.find((item) => item.symbol === 'DUST')?.reason, '流动性低于最低门槛');
  assert.equal(frame.orders.length, 0);
});

test('buy fill debits price and fee from cash', () => {
  const frame = getFrame(officeShift, 7);
  assert.equal(frame.balance, 949.85);
  assert.equal(frame.position?.quantity, 100);
  assert.equal(frame.orders[0]?.fee, 0.15);
  assert.equal(frame.equity, 999.85);
});

test('sell fill closes the only position and reconciles profit', () => {
  const frame = getFrame(officeShift, 9);
  assert.equal(frame.position, null);
  assert.equal(frame.orders.length, 2);
  assert.equal(frame.balance, 1006.18);
  assert.equal(frame.realizedPnl, 6.18);
});

test('frame index is clamped and money is formatted', () => {
  assert.equal(getFrame(officeShift, -3).index, 0);
  assert.equal(getFrame(officeShift, 999).index, officeShift.events.length - 1);
  assert.equal(formatMoney(1006.18), '$1,006.18');
});
