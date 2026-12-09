export function shuffle(items, random = Math.random) {
  const shuffled = [...items];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const value = Number(random());
    const sample = Number.isFinite(value) ? Math.min(Math.max(value, 0), 1 - Number.EPSILON) : 0;
    const j = Math.floor(sample * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

export function createRoundGenerator(memes, random = Math.random) {
  if (!Array.isArray(memes) || memes.length < 4) throw new TypeError('Нужно не меньше четырёх мемов.');
  const ids = new Set();
  for (const meme of memes) {
    if (!meme || typeof meme.id !== 'string' || !meme.id || ids.has(meme.id)
      || typeof meme.title !== 'string' || !meme.title
      || typeof meme.image !== 'string' || !meme.image
      || typeof meme.audio !== 'string' || !meme.audio
      || !Number.isFinite(meme.duration) || meme.duration <= 0) {
      throw new TypeError('У мемов должны быть уникальные id, название, картинка, звук и длительность.');
    }
    ids.add(meme.id);
  }
  let deck = [];
  let previousTarget = null;
  return function nextRound() {
    if (!deck.length) {
      deck = shuffle(memes, random);
      const last = deck.length - 1;
      if (last > 0 && deck[last].id === previousTarget) [deck[last], deck[last - 1]] = [deck[last - 1], deck[last]];
    }
    const target = deck.pop();
    previousTarget = target.id;
    const choices = shuffle([target, ...shuffle(memes.filter(meme => meme.id !== target.id), random).slice(0, 3)], random);
    return { target, choices };
  };
}
