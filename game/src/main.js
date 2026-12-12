// LANTERNFALL boot and loop: fixed-step simulation, state transitions,
// sound and particles fed from the run's events. ?seed=N fixes the mazes;
// ?shot=cover|play|deep|clear stages a screenshot scene instead of playing.

import { createRun, startFloor, updateRun } from './world.js';
import { createInput } from './input.js';
import { createRenderer } from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const seed = params.get('seed') || 'dawn';
const shot = params.get('shot');

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const renderer = createRenderer(canvas);
const input = createInput(canvas);
const audio = createAudio();
const run = createRun(seed);

window.addEventListener('pointerdown', () => audio.unlock(), { once: false });
window.addEventListener('keydown', () => audio.unlock());

function announce(text) {
  if (status && status.textContent !== text) status.textContent = text;
}

function beginRun() {
  run.totalScore = 0;
  run.floorsCleared = 0;
  run.totalTime = 0;
  run.totalSteps = 0;
  startFloor(run, 0);
  audio.play('start');
  announce('Floor 1. Find the dawn gate before the oil runs out.');
}

function handleTransitions(keys) {
  if (run.state === 'title' && keys.confirm) beginRun();
  else if (run.state === 'playing' && keys.pause) { run.state = 'paused'; announce('Paused.'); }
  else if (run.state === 'paused' && keys.pause) { run.state = 'playing'; announce('Walking on.'); }
  else if ((run.state === 'playing' || run.state === 'paused') && keys.restart) {
    startFloor(run, run.floorIndex);
    announce('Floor restarted.');
  } else if (run.state === 'clear' && keys.confirm) {
    startFloor(run, run.floorIndex + 1);
    announce('Floor ' + (run.floorIndex + 1) + '. Find the dawn gate.');
  } else if (run.state === 'dark' && keys.confirm) {
    startFloor(run, run.floorIndex);
    announce('Relit. Floor ' + (run.floorIndex + 1) + ' again.');
  } else if (run.state === 'dawn' && keys.confirm) {
    run.state = 'title';
    startFloor(run, 0);
    run.explored.fill(1);
    run.state = 'title';
  }
}

if (shot) {
  stageShot(run, shot);
  const paint = () => {
    renderer.draw(run, performance.now() / 1000);
    window.__shotReady = true;
  };
  paint();
  requestAnimationFrame(paint);
} else {
  startFloor(run, 0);
  run.explored.fill(1); // the title shows the whole first maze, dimmed
  run.state = 'title';

  const STEP = 1 / 60;
  let last = performance.now();
  let accumulator = 0;
  let announcedState = '';

  function frame(nowMs) {
    requestAnimationFrame(frame);
    const now = nowMs / 1000;
    let frameTime = (nowMs - last) / 1000;
    last = nowMs;
    if (frameTime > 0.25) frameTime = 0.25; // tab was away: no fast-forward
    const keys = input.read(renderer.keeperScreenPos());
    handleTransitions(keys);
    if (run.state === 'playing') {
      accumulator += frameTime;
      let steps = 0;
      while (accumulator >= STEP && steps < 4) {
        updateRun(run, steps === 0 ? keys : { ...keys, flare: false, chalk: false }, STEP);
        accumulator -= STEP;
        steps++;
        if (run.state !== 'playing') { accumulator = 0; break; }
      }
      if (steps === 4) accumulator = 0;
    } else {
      accumulator = 0;
    }
    if (run.events.length) {
      renderer.spawnParticles(run.events);
      for (const event of run.events) audio.play(event.type);
      run.events.length = 0;
    }
    if (run.state !== announcedState) {
      announcedState = run.state;
      if (run.state === 'clear') announce('Dawn gate reached. Floor clear.');
      else if (run.state === 'dark') announce('The light went out.');
      else if (run.state === 'dawn') announce('You carried the dawn through all twelve floors.');
    }
    renderer.draw(run, now);
  }
  requestAnimationFrame(frame);
}
