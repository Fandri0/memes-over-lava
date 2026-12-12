import test from 'node:test';
import assert from 'node:assert/strict';
import { canOfferRescue, rescueDropBlocks } from './rescue.js';

test('rescue reduces lava by at least three blocks and leaves a two-block gap', () => {
  assert.equal(rescueDropBlocks(40, 0), 3);
  assert.equal(rescueDropBlocks(40, 100), 3);
  assert.equal(rescueDropBlocks(40, 0, 4), 4);
});

test('rescue is offered only for an unresolved collision with questions remaining', () => {
  assert.equal(canOfferRescue({ collision: true, remaining: 2, hasCoins: true }), true);
  assert.equal(canOfferRescue({ collision: true, remaining: 2, hasAd: true, answered: true }), true);
  assert.equal(canOfferRescue({ collision: true, remaining: 2 }), false);
  assert.equal(canOfferRescue({ collision: true, remaining: 0 }), false);
  assert.equal(canOfferRescue({ collision: true, remaining: 2, answered: true, hasCoins: true }), true);
  assert.equal(canOfferRescue({ collision: true, remaining: 2, rescued: true, hasCoins: true }), false);
  assert.equal(canOfferRescue({ collision: true, remaining: 0, hasAd: true }), false);
});
