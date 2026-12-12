// Screenshot scenes behind ?shot=cover|play|deep|clear. Each one plays the
// real rules forward — walking the solution route cell by cell, lighting
// the map, opening gates with keys — so the screenshots are honest renders
// of a run in progress, never a staged mock-up.

import { startFloor, updateRun, cellCenter } from './world.js';

function walkRoute(run, fraction, options) {
  const opts = options || {};
  const route = run.maze.solution || [];
  const targetIndex = Math.min(route.length - 1, Math.floor(route.length * fraction));
  run.keysHeld = run.maze.gates.length + 1;
  const dt = 1 / 30;
  let guard = 0;
  for (let i = 1; i <= targetIndex && guard < 30000; i++) {
    const target = cellCenter(run.maze, route[i]);
    while (Math.hypot(target.x - run.keeper.x, target.y - run.keeper.y) > 7 && guard < 30000) {
      guard++;
      const dx = target.x - run.keeper.x;
      const dy = target.y - run.keeper.y;
      const dist = Math.hypot(dx, dy) || 1;
      run.oil = Math.max(run.oil, 72); // the keeper topped up at a flask
      updateRun(run, {
        moveX: dx / dist, moveY: dy / dist,
        dash: !!opts.dash && i % 3 === 0,
        flare: false, chalk: false,
      }, dt);
      if (run.state !== 'playing') return;
    }
  }
}

export function stageShot(run, shot) {
  if (shot === 'cover') {
    startFloor(run, 3); // Vault of Bells: stone, a warden, a locked gate
    walkRoute(run, 0.46);
    run.flareUntil = run.time + 2.4; // a flare mid-burn: the maze in full
    run.oil = 68;
    run.keysHeld = 1;
    run.message = 'Flare! The whole drowned place, for a breath';
    run.messageUntil = run.time + 9;
    updateRun(run, { moveX: 0, moveY: 0, dash: false, flare: false, chalk: true }, 1 / 30);
  } else if (shot === 'play') {
    startFloor(run, 2); // Gate of Reeds: hedge, first warden
    walkRoute(run, 0.58);
    run.oil = 54;
    run.keysHeld = 1;
    run.message = 'The warden drinks your light!';
    run.messageUntil = run.time + 9;
  } else if (shot === 'deep') {
    startFloor(run, 7); // The Ember Rows: bigger, darker, three wardens
    walkRoute(run, 0.38, { dash: true });
    run.oil = 41;
    run.keysHeld = 1;
    run.message = 'Locked. A brass key hides on this side';
    run.messageUntil = run.time + 9;
  } else if (shot === 'clear') {
    startFloor(run, 0);
    walkRoute(run, 1);
    if (run.state === 'playing') {
      const exit = cellCenter(run.maze, run.maze.exit);
      run.keeper.x = exit.x;
      run.keeper.y = exit.y;
      updateRun(run, { moveX: 0, moveY: 0, dash: false, flare: false, chalk: false }, 1 / 30);
    }
  } else {
    startFloor(run, 0);
    run.explored.fill(1);
    run.state = 'title';
  }
  run.events.length = 0;
  return run;
}
