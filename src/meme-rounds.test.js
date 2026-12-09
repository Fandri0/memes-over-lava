import test from 'node:test';
import assert from 'node:assert/strict';
import { createRoundGenerator, shuffle } from './meme-rounds.js';
const memes = Array.from({ length: 50 }, (_, i) => ({ id: `m${i}`, title: `Meme ${i}`, image: `${i}.jpg`, audio: `${i}.mp3`, duration: 1 }));
const fixedRandom = () => 0;

test('shuffle returns a shuffled copy and handles random zero', () => {
  const items = [1, 2, 3, 4];
  assert.deepEqual(shuffle(items, fixedRandom), [2, 3, 4, 1]);
  assert.deepEqual(items, [1, 2, 3, 4]);
});
test('round choices contain unique memes and the target', () => {
  const next = createRoundGenerator(memes, fixedRandom);
  for (let i = 0; i < 50; i++) {
    const { target, choices } = next();
    assert.equal(choices.length, 4);
    assert.ok(choices.some(choice => choice.id === target.id));
    assert.equal(new Set(choices.map(choice => choice.id)).size, 4);
  }
});
test('target deck covers 50 memes without repeats and avoids cycle boundary repeat', () => {
  for (const random of [fixedRandom, () => 1 - Number.EPSILON]) {
    const next = createRoundGenerator(memes, random);
    const targets = Array.from({ length: 500 }, () => next().target.id);
    for (let start = 0; start < targets.length; start += 50) {
      assert.equal(new Set(targets.slice(start, start + 50)).size, 50);
      if (start > 0) assert.notEqual(targets[start - 1], targets[start]);
    }
  }
});
test('generator does not mutate meme input', () => {
  const input = [...memes];
  createRoundGenerator(input, fixedRandom)();
  assert.deepEqual(input, memes);
});
test('generator validates count and fields', () => {
  assert.throws(() => createRoundGenerator(memes.slice(0, 3)));
  assert.throws(() => createRoundGenerator([...memes, memes[0]]));
  assert.throws(() => createRoundGenerator(memes.map((meme, i) => i ? meme : { ...meme, audio: '' })));
});
