// The run itself: keeper, lantern oil, wardens, pickups, gates, score.
// Rules only — drawing lives in render.js, keys and mouse in input.js.

import {
  TILE, PLAYER_RADIUS, PLAYER_SPEED, DASH_SPEED, DASH_OIL_COST,
  OIL_MAX, OIL_BURN_PER_SEC, OIL_BURN_PER_STEP, FLASK_OIL,
  WARDEN_HIT_OIL, LANTERN_RADIUS, FLARE_RADIUS, FLARE_SECONDS,
  FLOORS, SCORE, parSeconds,
} from './config.js';
import { generateFloor, openGate, findPath, openNeighbours, cellAt, cellX, cellY, NORTH, EAST, SOUTH, WEST } from './maze.js';
import { makeRng } from './random.js';

export function cellCenter(maze, cell) {
  return { x: (cellX(maze, cell) + 0.5) * TILE, y: (cellY(maze, cell) + 0.5) * TILE };
}

export function createRun(seed) {
  return {
    seed,
    floorIndex: 0,
    totalScore: 0,
    floorsCleared: 0,
    totalTime: 0,
    totalSteps: 0,
    state: 'title', // title | playing | paused | clear | dark | dawn
    maze: null,
    keeper: null,
    wardens: [],
    explored: null,     // Uint8Array: cells the lantern has ever lit
    chalk: new Set(),   // cells the keeper marked
    oil: OIL_MAX,
    keysHeld: 0,
    flares: 0,
    flareUntil: 0,
    time: 0,            // seconds on this floor
    steps: 0,           // cells entered on this floor
    lastCell: -1,
    score: 0,           // this floor's running score
    message: '',
    messageUntil: 0,
    events: [],         // sound/particle cues for main.js to play
    clearReport: null,
    shake: 0,
    hitFlash: 0,
    rng: makeRng('lanternfall:' + seed + ':run'),
  };
}

export function startFloor(run, floorIndex) {
  run.floorIndex = floorIndex;
  run.maze = generateFloor(floorIndex, run.seed);
  const start = cellCenter(run.maze, run.maze.start);
  run.keeper = { x: start.x, y: start.y, vx: 0, vy: 0, facing: 1, walkPhase: 0, stunUntil: 0 };
  run.wardens = run.maze.wardenSpawns.map((cell) => {
    const p = cellCenter(run.maze, cell);
    return { x: p.x, y: p.y, cell, path: [], pathAt: 0, speed: 74 + floorIndex * 4, phase: run.rng.range(0, 6) };
  });
  run.explored = new Uint8Array(run.maze.cols * run.maze.rows);
  run.chalk = new Set();
  run.oil = OIL_MAX;
  run.keysHeld = 0;
  run.flares = FLOORS[floorIndex].flares;
  run.flareUntil = 0;
  run.time = 0;
  run.steps = 0;
  run.lastCell = run.maze.start;
  run.score = 0;
  run.message = FLOORS[floorIndex].name + ' — find the dawn gate';
  run.messageUntil = 3.2;
  run.clearReport = null;
  run.deadEndWarned = false;
  run.lowOilWarned = false;
  run.state = 'playing';
  lightAround(run, LANTERN_RADIUS);
  return run;
}

export function keeperCell(run) {
  const cx = Math.min(run.maze.cols - 1, Math.max(0, Math.floor(run.keeper.x / TILE)));
  const cy = Math.min(run.maze.rows - 1, Math.max(0, Math.floor(run.keeper.y / TILE)));
  return cellAt(run.maze, cx, cy);
}

export function lanternRadius(run) {
  if (run.time < run.flareUntil) return FLARE_RADIUS;
  const share = Math.max(0, run.oil) / OIL_MAX;
  return 2.1 + (LANTERN_RADIUS - 2.1) * Math.sqrt(share);
}

// The map fills as you go: every cell the lantern lights is inked forever.
function lightAround(run, radius) {
  const maze = run.maze;
  const cx = run.keeper.x / TILE - 0.5;
  const cy = run.keeper.y / TILE - 0.5;
  const reach = Math.ceil(radius);
  for (let y = Math.floor(cy) - reach; y <= Math.floor(cy) + reach; y++) {
    for (let x = Math.floor(cx) - reach; x <= Math.floor(cx) + reach; x++) {
      if (x < 0 || y < 0 || x >= maze.cols || y >= maze.rows) continue;
      const dx = x - cx, dy = y - cy;
      if (dx * dx + dy * dy <= radius * radius) {
        const cell = cellAt(maze, x, y);
        if (!run.explored[cell]) {
          run.explored[cell] = 1;
          run.score += 2; // every cell inked onto the map is worth two
        }
      }
    }
  }
}

export function exploredShare(run) {
  let seen = 0;
  for (let i = 0; i < run.explored.length; i++) seen += run.explored[i];
  return seen / run.explored.length;
}

function say(run, text, seconds) {
  run.message = text;
  run.messageUntil = run.time + (seconds || 2.6);
}

// Circle against the wall segments of the keeper's own cell and neighbours.
// Walls are thick in the drawing but a line in the rules; the radius keeps
// the keeper off the stone.
function collide(run, nx, ny) {
  const maze = run.maze;
  const r = PLAYER_RADIUS;
  const cx = Math.floor(nx / TILE), cy = Math.floor(ny / TILE);
  for (let y = cy - 1; y <= cy + 1; y++) {
    for (let x = cx - 1; x <= cx + 1; x++) {
      if (x < 0 || y < 0 || x >= maze.cols || y >= maze.rows) {
        nx = Math.min(Math.max(nx, r), maze.cols * TILE - r);
        ny = Math.min(Math.max(ny, r), maze.rows * TILE - r);
        continue;
      }
      const walls = maze.walls[cellAt(maze, x, y)];
      const left = x * TILE, right = left + TILE, top = y * TILE, bottom = top + TILE;
      if (walls & NORTH) ny = pushFromSegment(nx, ny, r, left, top, right, top).y;
      if (walls & SOUTH) ny = pushFromSegment(nx, ny, r, left, bottom, right, bottom).y;
      if (walls & WEST) nx = pushFromSegment(nx, ny, r, left, top, left, bottom).x;
      if (walls & EAST) nx = pushFromSegment(nx, ny, r, right, top, right, bottom).x;
    }
  }
  return { x: nx, y: ny };
}

function pushFromSegment(px, py, r, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  let t = ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.min(1, Math.max(0, t));
  const qx = ax + dx * t, qy = ay + dy * t;
  let ox = px - qx, oy = py - qy;
  const dist = Math.hypot(ox, oy);
  if (dist >= r || dist === 0) return { x: px, y: py };
  ox = (ox / dist) * r;
  oy = (oy / dist) * r;
  return { x: qx + ox, y: qy + oy };
}

function moveKeeper(run, input, dt) {
  const keeper = run.keeper;
  const stunned = run.time < keeper.stunUntil;
  let mx = stunned ? 0 : input.moveX;
  let my = stunned ? 0 : input.moveY;
  const len = Math.hypot(mx, my);
  if (len > 1) { mx /= len; my /= len; }
  const dashing = input.dash && len > 0.1 && run.oil > 1;
  const speed = dashing ? DASH_SPEED : PLAYER_SPEED;
  if (dashing) run.oil -= DASH_OIL_COST * dt;
  const wantedX = keeper.x + mx * speed * dt;
  const wantedY = keeper.y + my * speed * dt;
  // Slide along walls: try the full move, then each axis alone.
  let moved = collide(run, wantedX, wantedY);
  if (Math.hypot(moved.x - keeper.x, moved.y - keeper.y) < speed * dt * 0.25 && len > 0.1) {
    const slideX = collide(run, wantedX, keeper.y);
    const slideY = collide(run, keeper.x, wantedY);
    const gainX = Math.abs(slideX.x - keeper.x);
    const gainY = Math.abs(slideY.y - keeper.y);
    moved = gainX >= gainY ? { x: slideX.x, y: keeper.y } : { x: keeper.x, y: slideY.y };
  }
  const travelled = Math.hypot(moved.x - keeper.x, moved.y - keeper.y);
  keeper.vx = dt > 0 ? (moved.x - keeper.x) / dt : 0;
  keeper.vy = dt > 0 ? (moved.y - keeper.y) / dt : 0;
  keeper.x = moved.x;
  keeper.y = moved.y;
  if (Math.abs(mx) > 0.1) keeper.facing = mx > 0 ? 1 : -1;
  keeper.walkPhase += travelled / 9;
  keeper.dashing = dashing && travelled > 0;
  return travelled;
}

function countStep(run) {
  const cell = keeperCell(run);
  if (cell === run.lastCell) return;
  run.lastCell = cell;
  run.steps++;
  run.totalSteps++;
  run.oil -= OIL_BURN_PER_STEP;
  run.score -= SCORE.stepPenalty;
  run.events.push({ type: 'step', x: run.keeper.x, y: run.keeper.y });
  // A dead end you can feel: hollow sound, and the lantern remarks on it.
  if (cell !== run.maze.start && cell !== run.maze.exit &&
      openNeighbours(run.maze, cell).length === 1) {
    run.events.push({ type: 'deadEnd', x: run.keeper.x, y: run.keeper.y });
    if (!run.deadEndWarned) {
      run.deadEndWarned = true;
      say(run, 'A dead end. The oil remembers every wrong turn');
    }
  }
}

function takePickups(run) {
  const maze = run.maze;
  const cell = keeperCell(run);
  const near = (target) => {
    const p = cellCenter(maze, target);
    return Math.hypot(p.x - run.keeper.x, p.y - run.keeper.y) < TILE * 0.52;
  };
  maze.flasks = maze.flasks.filter((flask) => {
    if (flask !== cell || !near(flask)) return true;
    run.oil = Math.min(OIL_MAX, run.oil + FLASK_OIL);
    run.score += SCORE.flask;
    say(run, 'Oil flask — the lantern drinks deep');
    run.events.push({ type: 'flask', x: run.keeper.x, y: run.keeper.y });
    return false;
  });
  maze.keys = maze.keys.filter((key) => {
    if (key !== cell || !near(key)) return true;
    run.keysHeld++;
    run.score += SCORE.key;
    say(run, 'A brass key. Somewhere, a gate is listening');
    run.events.push({ type: 'key', x: run.keeper.x, y: run.keeper.y });
    return false;
  });
  if (maze.secret === cell && near(cell)) {
    maze.secret = -1;
    run.oil = Math.min(OIL_MAX, run.oil + FLASK_OIL);
    run.flares += 1;
    run.score += SCORE.secret;
    say(run, 'The gilded cache! Oil, a flare, and bragging rights');
    run.events.push({ type: 'secret', x: run.keeper.x, y: run.keeper.y });
  }
}

function tryGates(run) {
  const maze = run.maze;
  for (const gate of maze.gates) {
    if (gate.open) continue;
    const a = cellCenter(maze, gate.a);
    const b = cellCenter(maze, gate.b);
    const midX = (a.x + b.x) / 2, midY = (a.y + b.y) / 2;
    if (Math.hypot(midX - run.keeper.x, midY - run.keeper.y) > TILE * 0.72) continue;
    if (run.keysHeld > 0) {
      run.keysHeld--;
      openGate(maze, gate);
      say(run, 'The brass key turns. The way is open');
      run.events.push({ type: 'gate', x: midX, y: midY });
    } else if (run.time > (gate.warnedAt || 0) + 2.5) {
      gate.warnedAt = run.time;
      say(run, 'Locked. A brass key hides on this side');
      run.events.push({ type: 'locked', x: midX, y: midY });
    }
  }
}

function moveWardens(run, dt) {
  const maze = run.maze;
  const keeper = run.keeper;
  for (const warden of run.wardens) {
    warden.phase += dt * 3;
    // A warden patrols junction to junction; if the keeper's light is near,
    // it comes to look. It cannot cross a locked gate either.
    const keeperDist = Math.hypot(keeper.x - warden.x, keeper.y - warden.y) / TILE;
    const hunting = keeperDist < 4.2;
    if (!warden.path.length || warden.pathAt >= warden.path.length || (hunting && run.rng.chance(dt * 1.4))) {
      const from = cellAt(maze,
        Math.min(maze.cols - 1, Math.max(0, Math.floor(warden.x / TILE))),
        Math.min(maze.rows - 1, Math.max(0, Math.floor(warden.y / TILE))));
      let target;
      if (hunting) {
        target = keeperCell(run);
      } else {
        const options = [];
        for (let cell = 0; cell < maze.walls.length; cell++) {
          const d = Math.abs(cellX(maze, cell) - cellX(maze, from)) +
            Math.abs(cellY(maze, cell) - cellY(maze, from));
          if (d >= 4 && d <= 9) options.push(cell);
        }
        target = options.length ? run.rng.pick(options) : from;
      }
      warden.path = findPath(maze, from, target) || [];
      warden.pathAt = 1;
    }
    if (warden.pathAt < warden.path.length) {
      const p = cellCenter(maze, warden.path[warden.pathAt]);
      const dx = p.x - warden.x, dy = p.y - warden.y;
      const dist = Math.hypot(dx, dy);
      const step = warden.speed * (hunting ? 1.35 : 1) * dt;
      if (dist <= step) { warden.x = p.x; warden.y = p.y; warden.pathAt++; }
      else { warden.x += (dx / dist) * step; warden.y += (dy / dist) * step; }
    }
    // Touch: the warden drinks the light and shoves the keeper back.
    if (keeperDist < 0.62 && run.time >= keeper.stunUntil) {
      run.oil -= WARDEN_HIT_OIL;
      keeper.stunUntil = run.time + 0.85;
      const dx = keeper.x - warden.x, dy = keeper.y - warden.y;
      const dist = Math.hypot(dx, dy) || 1;
      const shoved = collide(run, keeper.x + (dx / dist) * TILE * 0.9, keeper.y + (dy / dist) * TILE * 0.9);
      keeper.x = shoved.x;
      keeper.y = shoved.y;
      run.shake = Math.min(1, run.shake + 0.55);
      run.hitFlash = 1;
      say(run, 'The warden drinks your light!');
      run.events.push({ type: 'wardenHit', x: keeper.x, y: keeper.y });
    }
  }
}

function clearFloor(run) {
  const par = parSeconds(FLOORS[run.floorIndex]);
  const oilBonus = Math.round(Math.max(0, run.oil) * SCORE.oilLeftPerPoint);
  const parBonus = Math.max(0, Math.round((par - run.time) * SCORE.parBonusPerSec));
  const floorScore = SCORE.floorClear + oilBonus + parBonus + run.score;
  run.totalScore += floorScore;
  run.floorsCleared++;
  run.clearReport = {
    floor: run.floorIndex + 1,
    name: FLOORS[run.floorIndex].name,
    time: run.time,
    par,
    steps: run.steps,
    oilLeft: Math.max(0, run.oil),
    mapped: exploredShare(run),
    floorScore,
    totalScore: run.totalScore,
    last: run.floorIndex >= FLOORS.length - 1,
  };
  run.state = run.clearReport.last ? 'dawn' : 'clear';
  run.events.push({ type: 'clear', x: run.keeper.x, y: run.keeper.y });
}

export function updateRun(run, input, dt) {
  if (run.state !== 'playing') return;
  run.time += dt;
  run.totalTime += dt;
  run.oil -= OIL_BURN_PER_SEC * dt;
  run.shake = Math.max(0, run.shake - dt * 2.4);
  run.hitFlash = Math.max(0, run.hitFlash - dt * 2.2);

  if (input.flare && run.flares > 0 && run.time >= run.flareUntil) {
    run.flares--;
    run.flareUntil = run.time + FLARE_SECONDS;
    say(run, 'Flare! The whole drowned place, for a breath');
    run.events.push({ type: 'flare', x: run.keeper.x, y: run.keeper.y });
  }
  if (input.chalk) {
    const cell = keeperCell(run);
    if (run.chalk.has(cell)) run.chalk.delete(cell);
    else { run.chalk.add(cell); run.events.push({ type: 'chalk', x: run.keeper.x, y: run.keeper.y }); }
  }

  moveKeeper(run, input, dt);
  countStep(run);
  lightAround(run, lanternRadius(run));
  takePickups(run);
  tryGates(run);
  moveWardens(run, dt);

  const exit = cellCenter(run.maze, run.maze.exit);
  if (Math.hypot(exit.x - run.keeper.x, exit.y - run.keeper.y) < TILE * 0.55) {
    clearFloor(run);
    return;
  }
  if (run.oil <= 25 && !run.lowOilWarned) {
    run.lowOilWarned = true;
    say(run, 'The lantern is thirsty — find a flask or the dawn gate', 3.4);
    run.events.push({ type: 'lowOil', x: run.keeper.x, y: run.keeper.y });
  }
  if (run.oil <= 0) {
    run.oil = 0;
    run.state = 'dark';
    run.events.push({ type: 'dark', x: run.keeper.x, y: run.keeper.y });
  }
}

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return m + ':' + String(s).padStart(2, '0');
}
