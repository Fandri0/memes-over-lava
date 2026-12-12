import test from 'node:test';
import assert from 'node:assert/strict';
import { isPreviewRequested, installPreviewMode } from './preview.js';

test('preview mode is opt-in through the URL', () => {
  for (const [search, hash] of [
    ['?preview', ''],
    ['?preview=1', ''],
    ['?demo', ''],
    ['', '#preview'],
    ['', '#demo'],
    ['', '#PREVIEW'],
  ]) {
    assert.equal(isPreviewRequested({ search, hash }), true, `${search}${hash}`);
  }
  for (const [search, hash] of [['', ''], ['?previewer=1', ''], ['', '#previewer'], ['?play', '#game']]) {
    assert.equal(isPreviewRequested({ search, hash }), false, `${search}${hash}`);
  }
  assert.equal(isPreviewRequested(), false);
});

test('preview panel stays out of the normal game', () => {
  assert.equal(installPreviewMode({ enabled: false, document: { body: {} } }), null);
});
