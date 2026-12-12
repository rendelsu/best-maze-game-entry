// Maze generation: a carved, braided labyrinth with a far gate, locked
// shortcuts whose keys hide on the near side, oil kept in the dead ends,
// and one gilded cache at the deadest end of all. Pure logic, no DOM:
// the same seed carves the same maze in the browser and in the tests.

import { FLOORS } from './config.js';
import { makeRng } from './random.js';

export const NORTH = 1, EAST = 2, SOUTH = 4, WEST = 8;
export const DIRS = [
  { dx: 0, dy: -1, bit: NORTH, opp: SOUTH },
  { dx: 1, dy: 0, bit: EAST, opp: WEST },
  { dx: 0, dy: 1, bit: SOUTH, opp: NORTH },
  { dx: -1, dy: 0, bit: WEST, opp: EAST },
];

export function cellAt(maze, x, y) { return y * maze.cols + x; }
export function cellX(maze, cell) { return cell % maze.cols; }
export function cellY(maze, cell) { return Math.floor(cell / maze.cols); }

// Open passages out of a cell, honouring locked gates (their wall bits are
// set until opened, so a locked gate is simply a wall to pathfinding).
export function openNeighbours(maze, cell) {
  const x = cellX(maze, cell), y = cellY(maze, cell);
  const out = [];
  for (const d of DIRS) {
    if (maze.walls[cell] & d.bit) continue;
    const nx = x + d.dx, ny = y + d.dy;
    if (nx < 0 || ny < 0 || nx >= maze.cols || ny >= maze.rows) continue;
    out.push(cellAt(maze, nx, ny));
  }
  return out;
}

export function bfsDistances(maze, from) {
  const dist = new Int32Array(maze.cols * maze.rows).fill(-1);
  const queue = [from];
  dist[from] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head];
    for (const next of openNeighbours(maze, cell)) {
      if (dist[next] === -1) { dist[next] = dist[cell] + 1; queue.push(next); }
    }
  }
  return dist;
}

export function findPath(maze, from, to) {
  if (from === to) return [from];
  const prev = new Int32Array(maze.cols * maze.rows).fill(-2);
  const queue = [from];
  prev[from] = -1;
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head];
    for (const next of openNeighbours(maze, cell)) {
      if (prev[next] !== -2) continue;
      prev[next] = cell;
      if (next === to) {
        const path = [to];
        let cur = to;
        while (prev[cur] !== -1) { cur = prev[cur]; path.push(cur); }
        return path.reverse();
      }
      queue.push(next);
    }
  }
  return null;
}

function carvePassage(maze, a, b) {
  const dx = cellX(maze, b) - cellX(maze, a);
  const dy = cellY(maze, b) - cellY(maze, a);
  for (const d of DIRS) {
    if (d.dx === dx && d.dy === dy) {
      maze.walls[a] &= ~d.bit;
      maze.walls[b] &= ~d.opp;
    }
  }
}

function wallPassage(maze, a, b) {
  const dx = cellX(maze, b) - cellX(maze, a);
  const dy = cellY(maze, b) - cellY(maze, a);
  for (const d of DIRS) {
    if (d.dx === dx && d.dy === dy) {
      maze.walls[a] |= d.bit;
      maze.walls[b] |= d.opp;
    }
  }
}

function carveMaze(maze, rng) {
  const visited = new Uint8Array(maze.cols * maze.rows);
  const stack = [maze.start];
  visited[maze.start] = 1;
  while (stack.length) {
    const cell = stack[stack.length - 1];
    const x = cellX(maze, cell), y = cellY(maze, cell);
    const options = [];
    for (const d of DIRS) {
      const nx = x + d.dx, ny = y + d.dy;
      if (nx < 0 || ny < 0 || nx >= maze.cols || ny >= maze.rows) continue;
      const next = cellAt(maze, nx, ny);
      if (!visited[next]) options.push(next);
    }
    if (!options.length) { stack.pop(); continue; }
    const next = rng.pick(options);
    carvePassage(maze, cell, next);
    visited[next] = 1;
    stack.push(next);
  }
}

// Knock through a share of dead ends so the maze has loops: escape routes
// from wardens, and shortcuts a locked gate can meaningfully guard.
function braidMaze(maze, rng, share) {
  const deadEnds = [];
  for (let cell = 0; cell < maze.walls.length; cell++) {
    if (openNeighbours(maze, cell).length === 1) deadEnds.push(cell);
  }
  rng.shuffle(deadEnds);
  const target = Math.floor(deadEnds.length * share);
  let opened = 0;
  for (const cell of deadEnds) {
    if (opened >= target) break;
    if (openNeighbours(maze, cell).length !== 1) continue;
    const x = cellX(maze, cell), y = cellY(maze, cell);
    const walled = [];
    for (const d of DIRS) {
      const nx = x + d.dx, ny = y + d.dy;
      if (nx < 0 || ny < 0 || nx >= maze.cols || ny >= maze.rows) continue;
      if (maze.walls[cell] & d.bit) walled.push(cellAt(maze, nx, ny));
    }
    if (!walled.length) continue;
    carvePassage(maze, cell, rng.pick(walled));
    opened++;
  }
}

function deadEndCells(maze, dist, exclude) {
  const out = [];
  for (let cell = 0; cell < maze.walls.length; cell++) {
    if (exclude.has(cell)) continue;
    if (dist[cell] > 2 && openNeighbours(maze, cell).length === 1) out.push(cell);
  }
  return out.sort((a, b) => dist[b] - dist[a]);
}

// A locked gate on the solution route, its key hidden on the start side.
// Tries route edges until the gate truly bars the way (no loop slips past);
// if every edge leaks, the last tried gate stays as a locked shortcut.
function placeGate(maze, rng, taken) {
  // Earlier gates open for the survey: each new gate is judged on whether it
  // bars the way once the keeper has already passed the gates before it, and
  // its key hides on the near side of it — a chain, not a pile.
  for (const gate of maze.gates) carvePassage(maze, gate.a, gate.b);
  const restore = () => { for (const gate of maze.gates) wallPassage(maze, gate.a, gate.b); };
  const route = findPath(maze, maze.start, maze.exit);
  if (!route || route.length < 8) { restore(); return null; }
  // Each new gate stands farther along the route than every gate before it,
  // so the order the keeper meets them is the order their keys unlock.
  let earliest = Math.floor(route.length * 0.25);
  for (const gate of maze.gates) {
    for (let i = 0; i + 1 < route.length; i++) {
      const onRoute = (route[i] === gate.a && route[i + 1] === gate.b) ||
        (route[i] === gate.b && route[i + 1] === gate.a);
      if (onRoute) earliest = Math.max(earliest, i + 3);
    }
  }
  const latest = Math.max(Math.floor(route.length * 0.8), Math.min(route.length - 3, earliest + 4));
  const edges = [];
  for (let i = earliest; i < latest && i + 1 < route.length; i++) {
    edges.push([route[i], route[i + 1]]);
  }
  if (!edges.length) { restore(); return null; }
  rng.shuffle(edges);
  let fallback = null;
  for (const [a, b] of edges) {
    wallPassage(maze, a, b);
    const dist = bfsDistances(maze, maze.start);
    const barsTheWay = dist[maze.exit] === -1;
    const keySpots = deadEndCells(maze, dist, taken)
      .filter((cell) => dist[cell] >= 3);
    if (keySpots.length) {
      const keyCell = keySpots[Math.floor(rng.next() * Math.min(4, keySpots.length))];
      const gate = { a, b, open: false, keyCell };
      if (barsTheWay) { taken.add(keyCell); restore(); return gate; }
      if (!fallback) fallback = gate;
    }
    carvePassage(maze, a, b); // not this edge; put the passage back
  }
  if (fallback) {
    wallPassage(maze, fallback.a, fallback.b);
    taken.add(fallback.keyCell);
    restore();
    return fallback;
  }
  restore();
  return null;
}

export function generateFloor(floorIndex, seed) {
  const spec = FLOORS[floorIndex];
  const rng = makeRng('lanternfall:' + seed + ':floor:' + floorIndex);
  const maze = {
    floorIndex, spec,
    cols: spec.cols, rows: spec.rows,
    walls: new Uint8Array(spec.cols * spec.rows).fill(NORTH | EAST | SOUTH | WEST),
    start: 0, exit: 0, gates: [], keys: [], flasks: [], secret: -1, wardenSpawns: [],
  };
  maze.start = cellAt(maze, 0, spec.rows - 1);
  carveMaze(maze, rng.fork('carve'));
  braidMaze(maze, rng.fork('braid'), spec.braid);

  // The dawn gate stands at the farthest cell from the start: the longest
  // walk the maze can ask for.
  let dist = bfsDistances(maze, maze.start);
  let farthest = maze.start;
  for (let cell = 0; cell < dist.length; cell++) {
    if (dist[cell] > dist[farthest]) farthest = cell;
  }
  maze.exit = farthest;

  const taken = new Set([maze.start, maze.exit]);
  const gateRng = rng.fork('gates');
  for (let i = 0; i < spec.gates; i++) {
    const gate = placeGate(maze, gateRng, taken);
    if (!gate) break;
    maze.gates.push(gate);
    maze.keys.push(gate.keyCell);
  }
  // Prove the chain: opening gates in order, every key must be reachable
  // before its gate. A later gate can seal an earlier key behind a loop;
  // any such key is re-hidden on the reachable side.
  for (const gate of maze.gates) {
    let distNow = bfsDistances(maze, maze.start);
    if (distNow[gate.keyCell] === -1) {
      taken.delete(gate.keyCell);
      const spots = deadEndCells(maze, distNow, taken).filter((cell) => distNow[cell] >= 3);
      const anywhere = [];
      for (let cell = 0; cell < distNow.length; cell++) {
        if (!taken.has(cell) && distNow[cell] >= 3) anywhere.push(cell);
      }
      const pool = spots.length ? spots : anywhere;
      if (pool.length) {
        gate.keyCell = pool[Math.floor(gateRng.next() * Math.min(4, pool.length))];
        taken.add(gate.keyCell);
      }
    }
    carvePassage(maze, gate.a, gate.b); // walk through, as the keeper would
  }
  for (const gate of maze.gates) wallPassage(maze, gate.a, gate.b);
  maze.keys = maze.gates.map((gate) => gate.keyCell);

  // Oil lives where wrong turns end. The gilded cache takes the deadest end.
  // Distances are surveyed with gates open, so the far side still gets its
  // flasks and wardens; the lock only matters to the keeper walking it.
  for (const gate of maze.gates) carvePassage(maze, gate.a, gate.b);
  dist = bfsDistances(maze, maze.start);
  for (const gate of maze.gates) wallPassage(maze, gate.a, gate.b);
  const ends = deadEndCells(maze, dist, taken);
  if (ends.length) { maze.secret = ends[0]; taken.add(maze.secret); }
  const flaskRng = rng.fork('flasks');
  const flaskSpots = ends.slice(1);
  flaskRng.shuffle(flaskSpots);
  for (const cell of flaskSpots) {
    if (maze.flasks.length >= spec.flasks) break;
    maze.flasks.push(cell);
    taken.add(cell);
  }
  // Any flask still owed goes to a far corridor cell instead.
  if (maze.flasks.length < spec.flasks) {
    const far = [];
    for (let cell = 0; cell < dist.length; cell++) {
      if (!taken.has(cell) && dist[cell] > 6) far.push(cell);
    }
    flaskRng.shuffle(far);
    for (const cell of far) {
      if (maze.flasks.length >= spec.flasks) break;
      maze.flasks.push(cell);
      taken.add(cell);
    }
  }

  // Wardens wake far from the start, spread apart, on junction cells.
  const wardenRng = rng.fork('wardens');
  const junctions = [];
  for (let cell = 0; cell < maze.walls.length; cell++) {
    if (dist[cell] > 10 && openNeighbours(maze, cell).length >= 3) junctions.push(cell);
  }
  wardenRng.shuffle(junctions);
  for (const cell of junctions) {
    if (maze.wardenSpawns.length >= spec.wardens) break;
    const tooClose = maze.wardenSpawns.some((other) =>
      Math.abs(cellX(maze, other) - cellX(maze, cell)) +
      Math.abs(cellY(maze, other) - cellY(maze, cell)) < 6);
    if (!tooClose) maze.wardenSpawns.push(cell);
  }

  for (const gate of maze.gates) carvePassage(maze, gate.a, gate.b);
  maze.solution = findPath(maze, maze.start, maze.exit);
  for (const gate of maze.gates) wallPassage(maze, gate.a, gate.b);
  maze.distFromStart = dist;
  return maze;
}

// Opening a gate clears its wall bits; from then on it is a plain passage.
export function openGate(maze, gate) {
  gate.open = true;
  carvePassage(maze, gate.a, gate.b);
}
