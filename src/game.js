// Этап 1: взаимодействия интерфейса. Правила и рекорды подключаются отдельно.
import { installLavaEffects } from './lava-fx.js';
import { installCaveLife } from './cave-life.js';
import { installHeroAnimation } from './hero-animation.js';
const playButton = document.querySelector('#play');
const replayButton = document.querySelector('#replay');
const timeLabel = document.querySelector('#time');
const barsRoot = document.querySelector('#waveform');
const pauseButton = document.querySelector('#pause');
const answers = [...document.querySelectorAll('.answer')];
const duration = 6;
let elapsed = 0;
let frame = null;
let lastTime = 0;
let paused = false;
let resumePlayback = false;
let previousFocus;
const bars = Array.from({length:48}, (_, i) => {
  const bar = document.createElement('span');
  bar.style.height = `${5 + Math.abs(Math.sin(i * .63) * .55 + Math.sin(i * .21) * .3) * 14}px`;
  barsRoot.append(bar);
  return bar;
});
barsRoot.setAttribute('role', 'progressbar');
barsRoot.setAttribute('aria-valuemin', '0');
barsRoot.setAttribute('aria-valuemax', String(duration));
answers.forEach(button => button.setAttribute('aria-pressed', 'false'));
function paintPlayer() {
  timeLabel.textContent = `0:${String(Math.floor(elapsed)).padStart(2,'0')} / 0:06`;
  bars.forEach((bar, i) => bar.classList.toggle('played', i < Math.round(elapsed / duration * bars.length)));
  barsRoot.setAttribute('aria-valuenow', elapsed.toFixed(1));
  playButton.classList.toggle('is-playing', frame !== null);
  playButton.setAttribute('aria-pressed', String(frame !== null));
  playButton.setAttribute('aria-label', frame !== null ? 'Приостановить воспроизведение' : 'Воспроизвести');
}
function stopPlayer(reset = false) {
  cancelAnimationFrame(frame);
  frame = null;
  if (reset) elapsed = 0;
  paintPlayer();
}
function tick(now) {
  elapsed = Math.min(duration, elapsed + (now - lastTime) / 1000);
  lastTime = now;
  if (elapsed >= duration) { stopPlayer(); return; }
  frame = requestAnimationFrame(tick);
  paintPlayer();
}
function startPlayer() {
  if (paused || frame !== null) return;
  if (elapsed >= duration) elapsed = 0;
  lastTime = performance.now();
  frame = requestAnimationFrame(tick);
  paintPlayer();
}
function togglePlayer() { if (frame !== null) stopPlayer(); else startPlayer(); }
playButton.addEventListener('click', togglePlayer);
replayButton.addEventListener('click', () => { if (!paused) { stopPlayer(true); startPlayer(); } });
function selectAnswer(button) {
  if (paused) return;
  answers.forEach(answer => {
    const selected = answer === button;
    answer.classList.toggle('selected', selected);
    answer.setAttribute('aria-pressed', String(selected));
  });
}
answers.forEach(button => button.addEventListener('click', () => selectAnswer(button)));
const overlay = document.createElement('div');
overlay.className = 'pause-overlay hidden';
overlay.innerHTML = '<section class="pause-dialog" role="dialog" aria-modal="true" aria-labelledby="pause-title"><div class="pause-mark" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M8 5v14M16 5v14"/></svg></div><h2 id="pause-title">Пауза</h2><p>Продолжим, когда будешь готов</p><button class="resume-btn">Продолжить</button></section>';
document.body.append(overlay);
const resumeButton = overlay.querySelector('.resume-btn');
const layout = document.querySelector('.layout');
installLavaEffects(layout);
installCaveLife(layout);
const hero = document.querySelector(".hero");
installHeroAnimation(hero);
function setPaused(value) {
  if (paused === value) return;
  if (value) previousFocus = document.activeElement;
  paused = value;
  document.body.classList.toggle('paused', paused);
  overlay.classList.toggle('hidden', !paused);
  layout.inert = paused;
  if (paused) {
    resumePlayback = frame !== null;
    stopPlayer();
    resumeButton.focus();
  } else {
    previousFocus?.focus();
    if (resumePlayback) startPlayer();
  }
}
pauseButton.addEventListener('click', () => setPaused(true));
resumeButton.addEventListener('click', () => setPaused(false));
document.addEventListener('keydown', event => {
  if (event.repeat) return;
  if (event.key === 'Escape') { event.preventDefault(); setPaused(!paused); return; }
  if (paused) {
    if (event.key === 'Tab') { event.preventDefault(); resumeButton.focus(); }
    return;
  }
  if (event.target.closest('input,textarea,select,[contenteditable="true"]')) return;
  if (/^[1-4]$/.test(event.key)) selectAnswer(answers[Number(event.key) - 1]);
  if (event.code === 'Space' && !event.target.closest('button,a')) {
    event.preventDefault(); togglePlayer();
  }
});
document.addEventListener('visibilitychange', () => { if (document.hidden && frame !== null) setPaused(true); });
paintPlayer();

