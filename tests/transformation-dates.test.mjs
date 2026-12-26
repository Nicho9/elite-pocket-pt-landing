import test from 'node:test';
import assert from 'node:assert/strict';
import { transformationDates, transformationWindow } from '../src/lib/transformationDates.ts';
const now = new Date('2026-12-24T08:00:00+04:00');
test('launch and advance booking limits', () => {
  assert.deepEqual(transformationWindow(now), {min:'2027-01-01',max:'2027-01-07'});
  assert.throws(() => transformationDates('2026-12-31',now));
  assert.throws(() => transformationDates('2027-01-08',now));
});
test('42 inclusive days across months', () => {
  assert.deepEqual(transformationDates('2027-01-01',now), {start:'2027-01-01',lastDay:'2027-02-11',endExclusive:'2027-02-12'});
});
test('Dubai midnight and same-day start', () => {
  const instant = new Date('2027-01-31T20:00:00Z');
  assert.equal(transformationWindow(instant).min,'2027-02-01');
  assert.equal(transformationDates('2027-02-01',instant).endExclusive,'2027-03-15');
  assert.throws(() => transformationDates('2027-02-30',instant));
});
