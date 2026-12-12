import { installLavaEffects } from './lava-fx.js';
import { installCaveLife } from './cave-life.js';
import { installHeroAnimation } from './hero-animation.js';
import { createRoundGenerator } from './meme-rounds.js';
import { createJourney, stageForRound, STAGES } from './journey.js';
import { createTowerMotion } from './tower-motion.js?v=lava-2';
import { installPreviewMode, isPreviewRequested } from './preview.js';
import { createEconomy } from './economy.js';
import { createAds } from './rewarded-ads.js';
import { installWardrobe } from './wardrobe.js';
import { canOfferRescue, rescueDropBlocks } from './rescue.js';

const playButton = document.querySelector('#play');
const replayButton = document.querySelector('#replay');
const timeLabel = document.querySelector('#time');
const barsRoot = document.querySelector('#waveform');
const pauseButton = document.querySelector('#pause');
const shopButton = document.querySelector('#shop');
const answers = [...document.querySelectorAll('.answer')];
const status = document.querySelector('#game-status');
const feedback = document.querySelector('#feedback');
const levelLabel = document.querySelector('#level');
const scoreLabel = document.querySelector('#score');
const recordLabel = document.querySelector('#record');
const durationFallback = 6;
const economyHud=document.createElement('span'); economyHud.className='economy-hud'; economyHud.dataset.economyHud=''; economyHud.setAttribute('aria-label','Баланс рыбок'); economyHud.textContent='🐟 0'; document.querySelector('.hud-stats')?.append(economyHud);
let roundGenerator;
let allMemes = [];
let gameState = 'playing';
let gameReady = false;
let collisionPending = false;
let collisionDeadline = 0;
let collisionFrame = null;
let meltFallbackTimer = null;
let heroAnimationHandle;
let previewHandle = null;
let previewMode = false;
let previewRepositioning = false;
let currentRound;
let level = 0;
let score = 0;
let mistakes = 0;
let answered = false;
let paused = false;
let resumePlayback = false;
let previousFocus;
let frame = null;
let autoNextFrame = null;
let nextRoundAt = 0;
const ROUND_RESULT_DELAY = 1400;
const WRONG_ANSWER_LAVA_FRACTION = 0.18;
const CORRECT_ANSWER_LAVA_RESERVE_FRACTION = 0.008;
let duration = durationFallback;
const eco = createEconomy(isPreviewRequested());
const ads = createAds();
const openWardrobe = installWardrobe(eco, ads);
let lavaDrop = 0, freezeAnswers = 0, freezeCorrectAnswers = 0, freezeWrongAnswers = 0, rescueDialog, rescueInProgress = false, rescueAdInProgress = false, doubleAdInProgress = false, fiftyUsed = false, rescuePreviousState = 'playing', rescueDisabledAnswers = [];
const hero = document.querySelector('.hero');
const lavaLayer = document.querySelector('.lava-layer');
const audio = new Audio();
audio.id = 'meme-audio';
audio.hidden = true;
document.body.append(audio);
audio.preload = 'metadata';

const bars = Array.from({ length: 48 }, (_, i) => {
  const bar = document.createElement('span');
  bar.style.height = `${5 + Math.abs(Math.sin(i * .63) * .55 + Math.sin(i * .21) * .3) * 14}px`;
  barsRoot.append(bar);
  return bar;
});
barsRoot.setAttribute('role', 'progressbar');
barsRoot.setAttribute('aria-valuemin', '0');
barsRoot.setAttribute('aria-valuemax', String(durationFallback));
answers.forEach(button => { button.setAttribute('aria-pressed', 'false'); button.disabled = true; });
playButton.disabled = true;
replayButton.disabled = true;

function syncHudAvailability() {
  const unavailable = !gameReady || paused || gameState !== 'playing' || collisionPending || rescueInProgress;
  pauseButton.disabled = unavailable;
  shopButton.disabled = unavailable;
}

syncHudAvailability();
function formatTime(seconds) {
  const safe = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}
function paintPlayer() {
  const elapsed = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
  const actualDuration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : duration;
  timeLabel.textContent = `${formatTime(elapsed)} / ${formatTime(actualDuration)}`;
  bars.forEach((bar, i) => bar.classList.toggle('played', i < Math.round(elapsed / actualDuration * bars.length)));
  barsRoot.setAttribute('aria-valuemax', String(actualDuration));
  barsRoot.setAttribute('aria-valuenow', elapsed.toFixed(1));
  playButton.classList.toggle('is-playing', !audio.paused && !audio.ended);
  playButton.setAttribute('aria-pressed', String(!audio.paused && !audio.ended));
  playButton.setAttribute('aria-label', !audio.paused && !audio.ended ? 'Приостановить воспроизведение' : 'Воспроизвести');
}
function stopPlayer(reset = false) {
  if (frame !== null) cancelAnimationFrame(frame);
  frame = null;
  audio.pause();
  if (reset) audio.currentTime = 0;
  paintPlayer();
}
function tick() {
  paintPlayer();
  if (!audio.paused && !audio.ended) frame = requestAnimationFrame(tick);
  else frame = null;
}
function startPlayer() {
  if (paused || rescueInProgress || answered || gameState !== 'playing' || !currentRound) return;
  const targetId = currentRound.target.id;
  if (audio.error) audio.load();
  if (audio.ended) audio.currentTime = 0;
  status.textContent = '';
  audio.play().then(() => {
    if (currentRound?.target.id !== targetId) return;
    if (paused || answered || gameState !== 'playing') { audio.pause(); return; }
    if (frame === null) frame = requestAnimationFrame(tick);
    paintPlayer();
  }).catch(() => {
    if (!currentRound || currentRound.target.id !== targetId || paused || answered || gameState !== 'playing') return;
    status.textContent = 'Не удалось воспроизвести звук. Нажми «Повторить» или попробуй ещё раз.';
    paintPlayer();
  });
}
function togglePlayer() {
  if (audio.paused) startPlayer();
  else stopPlayer();
}
playButton.addEventListener('click', togglePlayer);
replayButton.addEventListener('click', () => {
  if (paused || answered) return;
  stopPlayer(true);
  startPlayer();
});
audio.addEventListener('timeupdate', paintPlayer);
audio.addEventListener('loadedmetadata', () => { duration = audio.duration || duration; paintPlayer(); });
audio.addEventListener('ended', () => { if (frame !== null) cancelAnimationFrame(frame); frame = null; paintPlayer(); });
audio.addEventListener('error', () => { if (gameState === 'playing') status.textContent = 'Не удалось загрузить звук. Попробуй нажать «Повторить».'; });

function renderRound() {
  if (gameState !== 'playing' || level >= allMemes.length) return;
  cancelAutoAdvance();
  if (frame !== null) cancelAnimationFrame(frame);
  frame = null;
  resumePlayback = false;
  currentRound = roundGenerator();
  level += 1;
  journey.setRound(level, allMemes.length);
  answered = false;
  fiftyUsed = false;
  duration = currentRound.target.duration;
  audio.pause();
  audio.src = `/${currentRound.target.audio.replace(/^\//, '')}`;
  audio.load();
  levelLabel.textContent = `Мем ${level} / ${allMemes.length} · ${STAGES[stageForRound(level, allMemes.length)].title}`;
  feedback.textContent = '';
  feedback.className = 'game-feedback';
  answers.forEach((button, index) => {
    const meme = currentRound.choices[index];
    const art = button.querySelector('.answer-art');
    let image = art.querySelector('img');
    if (!image) {
      image = document.createElement('img');
      art.replaceChildren(image);
    }
    const imagePath = `/${meme.image.replace(/^\//, '')}`;
    image.src = imagePath;
    art.style.setProperty('--meme-image', `url(${JSON.stringify(imagePath)})`);
    image.alt = '';
    button.setAttribute('aria-label', meme.title);
    button.dataset.memeId = meme.id;
    button.disabled = false;
    button.removeAttribute('aria-disabled');
    button.classList.remove('selected', 'correct', 'wrong');
    button.setAttribute('aria-pressed', 'false');
  });
  playButton.disabled = false;
  replayButton.disabled = false;
  syncHudAvailability();
  status.textContent = '';
  paintPlayer();
  if (!previewMode) playButton.focus();
  renderEconomy();
  previewHandle?.refresh();
}

function selectAnswer(button) {
  if (paused || rescueInProgress || answered || gameState !== 'playing' || !currentRound || button?.disabled) return;
  answered = true;
  const isCorrect = button.dataset.memeId === currentRound.target.id;
  stopPlayer();
  answers.forEach(answer => {
    const correct = answer.dataset.memeId === currentRound.target.id;
    const selected = answer === button;
    answer.classList.toggle('selected', selected);
    answer.classList.toggle('correct', correct);
    answer.classList.toggle('wrong', !isCorrect && !correct);
    answer.setAttribute('aria-pressed', String(selected));
    answer.disabled = true;
  });
  const earned = eco.answer(level, isCorrect) || 0;
  const answerFrozen = freezeAnswers > 0;
  if (answerFrozen) {
    if (isCorrect) freezeCorrectAnswers += 1;
    else freezeWrongAnswers += 1;
    freezeAnswers -= 1;
  }
  if (isCorrect) {
    score += 1;
    scoreLabel.textContent = String(score);
    towerMotion.setScore(score);
    feedback.textContent = `Верно! Это «${currentRound.target.title}». Башня +1 блок.${earned ? ` +${earned} 🐟` : ''}`;
    feedback.classList.add('is-correct');
    if (!previewMode && score > getRecord()) saveRecord(score);
  } else {
    mistakes += 1;
    feedback.textContent = `Неверно. Правильный ответ: «${currentRound.target.title}».${answerFrozen ? '' : ' Лава поднялась!'}`;
    feedback.classList.add('is-wrong');
  }
  renderPowerAvailability();
  updateWorldPosition();
  collisionPending = true;
  syncHudAvailability();
  collisionDeadline = performance.now() + 780;
  if (collisionFrame !== null) cancelAnimationFrame(collisionFrame);
  scheduleCollisionCheck();
  playButton.disabled = true;
  replayButton.disabled = true;
  queueAutoAdvance();
}
answers.forEach(button => button.addEventListener('click', () => selectAnswer(button)));

function cancelAutoAdvance() {
  if (autoNextFrame !== null) cancelAnimationFrame(autoNextFrame);
  autoNextFrame = null;
}

function queueAutoAdvance(delay = ROUND_RESULT_DELAY) {
  cancelAutoAdvance();
  if (!answered || gameState !== 'playing' || paused || document.hidden) return;
  nextRoundAt = performance.now() + delay;
  function tickAutoAdvance() {
    autoNextFrame = null;
    if (!answered || gameState !== 'playing' || paused || document.hidden) return;
    if (collisionPending || performance.now() < nextRoundAt) {
      autoNextFrame = requestAnimationFrame(tickAutoAdvance);
      return;
    }
    void advanceRound();
  }
  autoNextFrame = requestAnimationFrame(tickAutoAdvance);
}

async function advanceRound() {
  if (paused || !answered || gameState !== 'playing' || collisionPending) return;
  cancelAutoAdvance();
  const finished = level >= allMemes.length;
  const stage = finished ? 3 : stageForRound(level + 1, allMemes.length);
  const previousStage = stageForRound(level, allMemes.length);
  if (!finished && stage === previousStage) { renderRound(); return; }
  gameState = 'ascending';
  stopPlayer();
  resumePlayback = false;
  syncHudAvailability();
  status.textContent = finished ? 'Последний рывок — на свободу!' : `Поднимаемся: ${STAGES[stage].title.toLowerCase()}…`;
  try {
    await journey.transitionTo(stage);
    if (finished) showVictory();
    else {
      gameState = 'playing';
      renderRound();
      if (score + mistakes > 0) scheduleCollisionCheck();
    }
  } catch {
    gameState = 'playing';
    syncHudAvailability();
    status.textContent = 'Не удалось загрузить следующий фон. Повторяем через несколько секунд…';
    queueAutoAdvance(3000);
    if (score + mistakes > 0) scheduleCollisionCheck();
  }
}

function getRecord() {
  try { return Number(localStorage.getItem('meme-over-lava-record')) || 0; } catch { return 0; }
}
function saveRecord(value) {
  recordLabel.textContent = String(value);
  try { localStorage.setItem('meme-over-lava-record', String(value)); } catch { /* storage may be unavailable */ }
}
recordLabel.textContent = String(getRecord());

const overlay = document.createElement('div');
overlay.className = 'pause-overlay hidden';
overlay.innerHTML = '<section class="pause-dialog" role="dialog" aria-modal="true" aria-labelledby="pause-title"><h2 id="pause-title">Пауза</h2><p data-economy-balance></p><button class="resume-btn">Продолжить</button><button type="button" data-fifty>50/50 · 30 🐟</button><button type="button" data-freeze>Заморозить · 75 🐟</button></section>';
document.body.append(overlay);
const resumeButton = overlay.querySelector('.resume-btn');
const layout = document.querySelector('.layout');
const journey = createJourney(layout);
const towerMotion = createTowerMotion(layout, updateWorldPosition);
let fallbackLavaGapCache = null;
function updateWorldPosition() {
  const metrics = towerMotion.getMetrics() || {};
  const blockHeight = Number.isFinite(metrics.blockHeight) && metrics.blockHeight > 0 ? metrics.blockHeight : 38;
  const cameraOffset = Number.isFinite(metrics.cameraOffset) ? metrics.cameraOffset : 0;
  let initialLavaGap = metrics.initialLavaGap;
  if (!Number.isFinite(initialLavaGap) || initialLavaGap <= 0) {
    const layoutRect = layout.getBoundingClientRect();
    const cacheKey = `${layoutRect.width}:${layoutRect.height}`;
    if (fallbackLavaGapCache?.key === cacheKey) initialLavaGap = fallbackLavaGapCache.gap;
    else {
      const lavaArt = document.querySelector('.lava-art');
      const heroBottom = hero.getBoundingClientRect().bottom;
      const screenLift = Number.isFinite(metrics.screenLift) ? metrics.screenLift : 0;
      const measuredGap = layoutRect.bottom - 0.82 * lavaArt.offsetHeight - (heroBottom + screenLift - 6);
      initialLavaGap = Number.isFinite(measuredGap) && measuredGap > 0 ? measuredGap : 10 * blockHeight;
      fallbackLavaGapCache = { key: cacheKey, gap: initialLavaGap };
    }
  }
  if (!previewRepositioning) {
    const correctAnswerRise = Math.max(0, blockHeight - initialLavaGap * CORRECT_ANSWER_LAVA_RESERVE_FRACTION);
    const wrongAnswerRise = initialLavaGap * WRONG_ANSWER_LAVA_FRACTION;
    const lavaRise = (score - freezeCorrectAnswers) * correctAnswerRise + (mistakes - freezeWrongAnswers) * wrongAnswerRise - lavaDrop * blockHeight - cameraOffset;
    layout.style.setProperty('--lava-rise', `${Number.isFinite(lavaRise) ? lavaRise : 0}px`);
  }
  journey.setCameraOffset(cameraOffset);
}
installLavaEffects(layout);
installCaveLife(layout);
heroAnimationHandle = installHeroAnimation(hero);
function setPaused(value, showPauseMenu = true) {
  if (paused === value || gameState !== 'playing' || (value && collisionPending)) return;
  if (value) previousFocus = document.activeElement;
  paused = value;
  document.body.classList.toggle('paused', paused);
  overlay.classList.toggle('hidden', !paused || !showPauseMenu);
  if (paused && showPauseMenu) {
    const balance = overlay.querySelector('[data-economy-balance]');
    if (balance) balance.textContent = `🐟 ${eco.profile.balance}`;
    renderPowerAvailability();
  }
  layout.inert = paused;
  syncHudAvailability();
  if (paused) {
    cancelAutoAdvance();
    resumePlayback = !audio.paused;
    stopPlayer();
    if (showPauseMenu) resumeButton.focus();
  } else {
    previousFocus?.focus();
    if (resumePlayback && !answered) startPlayer();
    resumePlayback = false;
    if (gameReady && score + mistakes > 0) scheduleCollisionCheck();
    if (answered) queueAutoAdvance();
  }
}
pauseButton.addEventListener('click', () => setPaused(true));
shopButton.addEventListener('click', () => {
  if (shopButton.disabled) return;
  setPaused(true, false);
  openWardrobe(() => setPaused(false));
});
resumeButton.addEventListener('click', () => setPaused(false));

overlay.querySelector('[data-fifty]').addEventListener('click', () => { if (!paused || answered || fiftyUsed || !eco.spend(30)) return; fiftyUsed=true; answers.filter(a => a.dataset.memeId !== currentRound?.target.id && !a.disabled).slice(0, 2).forEach(a => { a.disabled=true; a.setAttribute('aria-disabled','true'); }); renderPowerAvailability(); });
overlay.querySelector('[data-freeze]').addEventListener('click', () => {
  if (!paused || answered || freezeAnswers > 0 || !eco.spend(75)) return;
  freezeAnswers = 3;
  renderPowerAvailability();
  setPaused(false);
});
function renderPowerAvailability() {
  const fifty = overlay.querySelector('[data-fifty]');
  const freeze = overlay.querySelector('[data-freeze]');
  if (fifty) fifty.disabled = answered || fiftyUsed || eco.profile.balance < 30;
  if (freeze) {
    freeze.disabled = answered || freezeAnswers > 0 || eco.profile.balance < 75;
    freeze.textContent = `Заморозить · 75 🐟 (осталось ${freezeAnswers})`;
  }
}
function renderEconomy() { const n = document.querySelector('[data-economy-hud]'); if (n) n.textContent = `🐟 ${eco.profile.balance}`; const balance=overlay?.querySelector('[data-economy-balance]'); if(balance) balance.textContent=`🐟 ${eco.profile.balance}`; updateUpgradeAvailability(); renderPowerAvailability(); }
function updateUpgradeAvailability() {
  for (const root of [victoryPanel, gameOverOverlay]) {
    if (!root) continue;
    const summary = root.querySelector('.economy-summary');
    if (!summary) continue;
    const double = summary.querySelector('[data-double]');
    const show = eco.persistent && !eco.preview && !previewMode;
    if (double) double.hidden = !show || eco.run.doubled || eco.run.total <= 0 || !ads.available();
  }
}
function ensureEconomySummary(root) {
  let summary = root.querySelector('.economy-summary');
  if (summary) return summary;

  summary = document.createElement('div');
  summary.className = 'economy-summary';
  summary.innerHTML = '<p data-run-total></p><button type="button" data-double>Удвоить за рекламу</button><button type="button" data-wardrobe>Магазин</button>';
  root.append(summary);
  summary.querySelector('[data-double]').addEventListener('click', async () => {
    const button = summary.querySelector('[data-double]');
    if (button.disabled || doubleAdInProgress || !ads.available()) return;

    doubleAdInProgress = true;
    button.disabled = true;
    restartButton.disabled = true;
    playAgainButton.disabled = true;
    try {
      await ads.show('double', () => eco.double());
    } finally {
      doubleAdInProgress = false;
      button.disabled = false;
      restartButton.disabled = false;
      playAgainButton.disabled = false;
      updateEconomySummary(root, root === victoryPanel);
    }
  });
  summary.querySelector('[data-wardrobe]').addEventListener('click', () => openWardrobe());
  return summary;
}
function updateEconomySummary(root, won = false) {
  const summary = ensureEconomySummary(root);
  const run = eco.run;
  summary.querySelector('[data-run-total]').textContent = `Ответы ${run.answers} · Серии ${run.series} · Выход ${won ? run.bonus : 0} · Итого ${run.total} 🐟${run.rescued ? ' · Со спасением' : ''}`;
  updateUpgradeAvailability();
}
eco.subscribe?.(renderEconomy);
document.addEventListener('keydown', event => {
  if (event.repeat || gameState !== 'playing' || document.querySelector('dialog[open]')) return;
  if (event.key === 'Escape') { event.preventDefault(); setPaused(!paused); return; }
  if (paused) {
    if (event.key === 'Tab') { event.preventDefault(); const focusables=[...overlay.querySelectorAll('button:not(:disabled)')]; const i=focusables.indexOf(document.activeElement); focusables[(i+(event.shiftKey?-1:1)+focusables.length)%focusables.length]?.focus(); }
    return;
  }
  if (event.target.closest('input,textarea,select,[contenteditable="true"]')) return;
  if (/^[1-4]$/.test(event.key)) selectAnswer(answers[Number(event.key) - 1]);
  if (event.code === 'Space' && !event.target.closest('button,a')) { event.preventDefault(); togglePlayer(); }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) cancelAutoAdvance();
  else if (answered) queueAutoAdvance();
  if (document.hidden && !paused && !audio.paused && gameState === 'playing') setPaused(true);
  if (!document.hidden && collisionPending && gameState === 'playing') scheduleCollisionCheck();
});

function scheduleCollisionCheck() {
  if (collisionFrame !== null) cancelAnimationFrame(collisionFrame);
  collisionFrame = requestAnimationFrame(checkCollision);
}

function checkCollision() {
  collisionFrame = null;
  if (!gameReady || previewMode || gameState !== 'playing' || rescueInProgress || paused || score + mistakes === 0) return;
  if (collisionPending && performance.now() < collisionDeadline) {
    collisionFrame = requestAnimationFrame(checkCollision);
    return;
  }
  const lavaRect = document.querySelector('.lava-art').getBoundingClientRect();
  const surfaceY = lavaRect.top + lavaRect.height * 0.18;
  const heroBottom = hero.getBoundingClientRect().bottom - 6;
  if (surfaceY <= heroBottom) {
    if (canOfferRescue({ rescued: eco.run.rescued, answered, remaining: allMemes.length - level, collision: true, hasCoins: eco.profile.balance >= 100, hasAd: ads.available() }) && !rescueInProgress) { offerRescue(); return; }
    beginMelting();
    return;
  }
  if (collisionPending) {
    collisionPending = false;
    syncHudAvailability();
  }
}

window.addEventListener('resize', () => {
  if (gameState !== 'playing' || paused || rescueInProgress || !gameReady || score + mistakes === 0) return;
  scheduleCollisionCheck();
}, { passive: true });
lavaLayer.addEventListener('transitionend', event => {
  if (event.propertyName === 'height' && gameState === 'playing' && score + mistakes > 0) scheduleCollisionCheck();
});

const gameOverOverlay = document.createElement('div');
gameOverOverlay.className = 'pause-overlay hidden game-over-overlay';
gameOverOverlay.innerHTML = '<section class="pause-dialog" role="dialog" aria-modal="true" aria-labelledby="game-over-title" aria-describedby="game-over-message"><div class="pause-mark game-over-mark" aria-hidden="true">!</div><h2 id="game-over-title">Игра проиграна</h2><p id="game-over-message">Лава добралась до котёнка</p><p class="game-over-score">Угадано: <b id="game-over-score">0</b></p><button class="resume-btn" id="restart-game">Играть снова</button></section>';
document.body.append(gameOverOverlay);
const restartButton = gameOverOverlay.querySelector('#restart-game');

const victoryPanel = document.createElement('section');
victoryPanel.className = 'victory-panel';
victoryPanel.hidden = true;
victoryPanel.setAttribute('aria-labelledby', 'victory-title');
victoryPanel.innerHTML = '<h2 id="victory-title">Котик на свободе!</h2><p id="victory-score"></p><button class="resume-btn" id="play-again">Ещё один забег</button>';
layout.append(victoryPanel);
const playAgainButton = victoryPanel.querySelector('#play-again');
playAgainButton.addEventListener('click', restartGame);

function showVictory() {
  cancelAutoAdvance();
  eco.win();
  gameState = 'won';
  syncHudAvailability();
  collisionPending = false;
  if (collisionFrame !== null) cancelAnimationFrame(collisionFrame);
  collisionFrame = null;
  layout.classList.add('is-won');
  levelLabel.textContent = `${allMemes.length} / ${allMemes.length} · Свобода!`;
  victoryPanel.querySelector('#victory-score').textContent = `Все ${allMemes.length} мемов пройдены. Угадано: ${score} из ${allMemes.length}.`;
  renderEconomy();
  updateEconomySummary(victoryPanel, true);
  victoryPanel.hidden = false;
  status.textContent = '';
  playAgainButton.focus();
  previewHandle?.refresh();
}

for (const resultRoot of [gameOverOverlay, victoryPanel]) resultRoot.addEventListener('keydown', event => {
  if (event.key !== 'Tab') return;
  const dialogRoot=resultRoot===gameOverOverlay ? gameOverOverlay.querySelector('.pause-dialog') : victoryPanel;
  const focusables=[...dialogRoot.querySelectorAll('button:not(:disabled)')].filter(button=>!button.hidden);
  if (!focusables.length) return;
  const index=focusables.indexOf(document.activeElement);
  event.preventDefault();
  const next=(index+(event.shiftKey?-1:1)+focusables.length)%focusables.length;
  focusables[next].focus();
});

function offerRescue() {
  if (!rescueDialog) {
    rescueDialog = document.createElement('dialog'); rescueDialog.className='rescue-dialog';
    rescueDialog.innerHTML='<h2>Лава догнала котика!</h2><p data-rescue-remaining></p><div class="rescue-actions"><button data-ad>▶ Спасти за рекламу</button><button data-coins>Спасти за 100 🐟</button><button data-end>Завершить забег</button></div>';
    document.body.append(rescueDialog);
    rescueDialog.querySelector('[data-end]').addEventListener('click', () => { rescueDialog.close(); rescueInProgress=false; gameState=rescuePreviousState; beginMelting(); });
    rescueDialog.querySelector('[data-coins]').addEventListener('click', () => { if (eco.rescue(false)) acceptRescue(); });
    rescueDialog.querySelector('[data-ad]').addEventListener('click', async () => { if (!ads.available() || rescueAdInProgress) return; rescueAdInProgress=true; const button=rescueDialog.querySelector('[data-ad]'); button.disabled=true; try { const ok=await ads.show('rescue',()=>eco.rescue(true)); if(ok && eco.run.rescued) acceptRescue(); } finally { rescueAdInProgress=false; button.disabled=false; } });
    rescueDialog.addEventListener('cancel', event => {
      event.preventDefault();
      if (!ads.available()) rescueDialog.querySelector('[data-end]').click();
    });
  }
  rescuePreviousState = gameState;
  gameState = 'rescuing';
  rescueInProgress = true;
  rescueDisabledAnswers = answers.map(a => a.disabled);
  cancelAutoAdvance();
  if (collisionFrame !== null) cancelAnimationFrame(collisionFrame);
  collisionFrame = null;
  stopPlayer();
  answers.forEach(a => { a.disabled = true; });
  syncHudAvailability();
  rescueDialog.querySelector('[data-rescue-remaining]').textContent=`Осталось ${allMemes.length-level} вопросов`;
  const adButton=rescueDialog.querySelector('[data-ad]'); adButton.hidden=!ads.available();
  const coinButton=rescueDialog.querySelector('[data-coins]'); coinButton.hidden=eco.profile.balance < 100;
  if (!ads.available() && eco.profile.balance < 100) {
    rescueInProgress = false;
    gameState = rescuePreviousState;
    beginMelting();
    return;
  }
  rescueDialog.showModal();
  rescueDialog.querySelector(eco.profile.balance >= 100 ? '[data-coins]' : '[data-ad]').focus();
}
function acceptRescue() {
  if (rescueDialog?.open) rescueDialog.close(); rescueInProgress=false; gameState='playing';
  const metrics = towerMotion.getMetrics();
  const rect = layout.querySelector('.lava-art').getBoundingClientRect();
  const currentGap = rect.top + rect.height * .18 - (hero.getBoundingClientRect().bottom - 6);
  lavaDrop += rescueDropBlocks(metrics.blockHeight, currentGap, 2);
  layout.classList.add('resetting-lava'); updateWorldPosition(); void layout.offsetHeight; layout.classList.remove('resetting-lava');
  collisionPending = false;
  syncHudAvailability();
  if(answered) queueAutoAdvance();
  else { answers.forEach((a,i)=>{a.disabled=rescueDisabledAnswers[i]; if(!a.disabled) a.removeAttribute('aria-disabled');}); if(!previewMode) playButton.focus(); }
  scheduleCollisionCheck();
}
function beginMelting() {
  if (gameState !== 'playing') return;
  cancelAutoAdvance();
  gameState = 'melting';
  collisionPending = false;
  if (collisionFrame !== null) cancelAnimationFrame(collisionFrame);
  collisionFrame = null;
  if (meltFallbackTimer !== null) clearTimeout(meltFallbackTimer);
  resumePlayback = false;
  stopPlayer();
  paused = false;
  document.body.classList.remove('paused');
  overlay.classList.add('hidden');
  layout.inert = false;
  heroAnimationHandle?.destroy();
  heroAnimationHandle = null;
  answers.forEach(button => { button.disabled = true; });
  playButton.disabled = true;
  replayButton.disabled = true;
  syncHudAvailability();
  status.textContent = 'Лава добралась до котёнка…';
  hero.classList.add('hero-melting');
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  meltFallbackTimer = window.setTimeout(showGameOver, reducedMotion ? 180 : 1550);
}

function showGameOver() {
  if (gameState !== 'melting') return;
  if (meltFallbackTimer !== null) clearTimeout(meltFallbackTimer);
  meltFallbackTimer = null;
  gameState = 'lost';
  syncHudAvailability();
  hero.classList.remove('hero-melting');
  hero.classList.add('hero-melted');
  gameOverOverlay.querySelector('#game-over-score').textContent = String(score);
  layout.inert = true;
  gameOverOverlay.classList.remove('hidden');
  updateEconomySummary(gameOverOverlay.querySelector('.pause-dialog'), false);
  restartButton.focus();
}
hero.addEventListener('animationend', event => {
  if (event.animationName === 'cat-melt') showGameOver();
});

async function restartGame(options = {}) {
  const force = options === true || options?.force === true;
  if (doubleAdInProgress || rescueAdInProgress || rescueInProgress || gameState === 'rescuing') return;
  if (!force && gameState !== 'lost' && gameState !== 'won') return;
  cancelAutoAdvance();
  const previousState = gameState;
  gameState = 'restarting';
  restartButton.disabled = true;
  playAgainButton.disabled = true;
  try { await journey.reset(); }
  catch {
    gameState = previousState;
    restartButton.disabled = false;
    playAgainButton.disabled = false;
    status.textContent = 'Не удалось загрузить фон. Попробуй начать ещё раз.';
    return;
  }
  restartButton.disabled = false;
  playAgainButton.disabled = false;
  gameState = 'playing';
  layout.classList.remove('is-won');
  victoryPanel.hidden = true;
  collisionPending = false;
  collisionDeadline = 0;
  if (collisionFrame !== null) cancelAnimationFrame(collisionFrame);
  collisionFrame = null;
  if (meltFallbackTimer !== null) clearTimeout(meltFallbackTimer);
  meltFallbackTimer = null;
  stopPlayer();
  gameOverOverlay.classList.add('hidden');
  overlay.classList.add('hidden');
  layout.inert = false;
  paused = false;
  resumePlayback = false;
  document.body.classList.remove('paused');
  score = 0;
  eco.reset(); lavaDrop=0; freezeAnswers=0; freezeCorrectAnswers=0; freezeWrongAnswers=0;
  level = 0;
  mistakes = 0;
  answered = false;
  scoreLabel.textContent = '0';
  layout.classList.add('resetting-lava');
  towerMotion.reset();
  layout.style.removeProperty('--lava-rise');
  void lavaLayer.offsetHeight;
  hero.classList.remove('hero-melting', 'hero-melted');
  heroAnimationHandle?.destroy();
  heroAnimationHandle = installHeroAnimation(hero);
  roundGenerator = createRoundGenerator(allMemes);
  renderRound();
  void layout.offsetHeight;
  layout.classList.remove('resetting-lava');
}
restartButton.addEventListener('click', restartGame);

function enablePreviewMode() {
  if (!gameReady) return false;
  previewMode = true;
  collisionPending = false;
  collisionDeadline = 0;
  if (collisionFrame !== null) cancelAnimationFrame(collisionFrame);
  collisionFrame = null;
  return true;
}

function preparePreviewAction() {
  cancelAutoAdvance();
  if (collisionFrame !== null) cancelAnimationFrame(collisionFrame);
  collisionFrame = null;
  collisionPending = false;
  collisionDeadline = 0;
  if (meltFallbackTimer !== null) clearTimeout(meltFallbackTimer);
  meltFallbackTimer = null;
  resumePlayback = false;
  if (paused) setPaused(false);
  stopPlayer();
}

function setPreviewScore(value) {
  score = Math.max(0, Math.min(allMemes.length, Math.floor(Number(value) || 0)));
  scoreLabel.textContent = String(score);
  previewRepositioning = true;
  try { towerMotion.setScore(score); }
  finally { previewRepositioning = false; }
}

async function previewJumpTo(targetLevel) {
  if (!previewMode || !gameReady || gameState !== 'playing' || !allMemes.length) return false;
  const requested = Math.floor(Number(targetLevel));
  if (!Number.isFinite(requested)) return false;
  const total = allMemes.length;
  const target = Math.min(total, requested);
  if (target <= level) return false;
  preparePreviewAction();
  const previousStage = stageForRound(level, total);
  const targetStage = stageForRound(target, total);
  if (targetStage !== previousStage) {
    gameState = 'ascending';
    syncHudAvailability();
    status.textContent = `Просмотр: ${STAGES[targetStage].title.toLowerCase()}…`;
    try {
      await journey.transitionTo(targetStage);
    } catch {
      gameState = 'playing';
      syncHudAvailability();
      status.textContent = 'Не удалось загрузить фон для просмотра.';
      return false;
    }
  }
  setPreviewScore(score + (target - level));
  level = target - 1;
  gameState = 'playing';
  renderRound();
  return true;
}

async function previewNextStage() {
  if (!previewMode || gameState !== 'playing' || !allMemes.length) return false;
  const total = allMemes.length;
  if (level >= total) return previewFinish();
  const currentStage = stageForRound(level, total);
  for (let next = level + 1; next <= total; next++) {
    if (stageForRound(next, total) !== currentStage) return previewJumpTo(next);
  }
  const jumpedToFinish = await previewJumpTo(total);
  return jumpedToFinish ? previewFinish() : false;
}

async function previewFinish() {
  if (!previewMode || gameState !== 'playing' || level < allMemes.length) return false;
  preparePreviewAction();
  const previousScore = score;
  setPreviewScore(score + 1);
  gameState = 'ascending';
  syncHudAvailability();
  status.textContent = 'Последний рывок — на свободу!';
  try {
    await journey.transitionTo(3);
    showVictory();
    return true;
  } catch {
    gameState = 'playing';
    syncHudAvailability();
    setPreviewScore(previousScore);
    status.textContent = 'Не удалось загрузить фон для просмотра.';
    return false;
  }
}

async function previewNextLevel() {
  if (!previewMode) return false;
  if (gameState === 'won' || gameState === 'lost') return previewRestart();
  if (gameState !== 'playing' || !allMemes.length) return false;
  if (level >= allMemes.length) return previewFinish();
  return previewJumpTo(level + 1);
}

async function previewRestart() {
  if (!previewMode || gameState === 'restarting' || gameState === 'ascending') return false;
  await restartGame({ force: true });
  return gameState === 'playing';
}

async function init() {
  try {
    status.textContent = 'Загружаем мемы…';
    const response = await fetch('/assets/memes/manifest.json');
    if (!response.ok) throw new Error('manifest request failed');
    const memes = await response.json();
    allMemes = memes;
    roundGenerator = createRoundGenerator(allMemes);
    await journey.init();
    gameReady = true;
    previewHandle = installPreviewMode({
      onNextLevel: previewNextLevel,
      onNextStage: previewNextStage,
      onRestart: previewRestart,
      getStatus: () => levelLabel.textContent,
    });
    if (previewHandle) enablePreviewMode();
    renderRound();
  } catch {
    status.textContent = 'Не удалось загрузить мемы. Обнови страницу и попробуй снова.';
    playButton.disabled = true;
    replayButton.disabled = true;
    answers.forEach(button => { button.disabled = true; });
  }
}
paintPlayer();
init();
