// Drawing LANTERNFALL: a lantern-lit maze, a parchment map that fills as
// you go, and a HUD that always answers three questions — how long, how
// many steps, how much oil is left. Canvas shapes only, no image files.

import { TILE, THEMES, FLOORS, OIL_MAX, parSeconds } from './config.js';
import { cellX, cellY, NORTH, EAST, SOUTH, WEST } from './maze.js';
import { cellCenter, keeperCell, lanternRadius, exploredShare, formatTime } from './world.js';

const GOLD = '#ffd76a';
const PARCHMENT = '#e8d9ae';
const INK = '#2a2118';

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let width = 0, height = 0, dpr = 1;
  const particles = [];
  let keeperScreen = { x: 0, y: 0 };

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }
  window.addEventListener('resize', resize);
  resize();

  function spawnParticles(events) {
    for (const event of events) {
      const bursts = {
        flask: ['#ffb84d', 14], key: ['#ffd76a', 16], secret: ['#ffe98a', 34],
        gate: ['#c9a86a', 22], flare: ['#fff3c4', 40], chalk: ['#ffffff', 6],
        wardenHit: ['#8fd0ff', 24], clear: ['#ffd76a', 60], locked: ['#9aa7bd', 6],
      };
      const burst = bursts[event.type];
      if (!burst) continue;
      for (let i = 0; i < burst[1]; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 30 + Math.random() * 130;
        particles.push({
          x: event.x, y: event.y,
          vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 40,
          life: 0.7 + Math.random() * 0.7, age: 0, color: burst[0],
          size: 2 + Math.random() * 3,
        });
      }
    }
  }

  function displayScore(run) {
    return (run.state === 'clear' || run.state === 'dawn')
      ? run.totalScore : run.totalScore + Math.max(0, run.score);
  }

  function panelWidth() { return width >= 920 ? 304 : 0; }

  function camera(run) {
    const viewW = width - panelWidth();
    const zoom = Math.max(0.62, Math.min(1.25, viewW / (15.5 * TILE), height / (11.5 * TILE)));
    const mazeW = run.maze.cols * TILE, mazeH = run.maze.rows * TILE;
    let camX = run.keeper.x - viewW / (2 * zoom);
    let camY = run.keeper.y - height / (2 * zoom);
    camX = mazeW * zoom <= viewW ? (mazeW - viewW / zoom) / 2
      : Math.min(Math.max(camX, -TILE), mazeW - viewW / zoom + TILE);
    camY = mazeH * zoom <= height ? (mazeH - height / zoom) / 2
      : Math.min(Math.max(camY, -TILE), mazeH - height / zoom + TILE);
    if (run.shake > 0) {
      camX += (Math.random() - 0.5) * 14 * run.shake;
      camY += (Math.random() - 0.5) * 14 * run.shake;
    }
    return { camX, camY, zoom, viewW };
  }

  function drawMaze(run, cam, now) {
    const maze = run.maze;
    const theme = THEMES[FLOORS[run.floorIndex].theme];
    const radius = lanternRadius(run);
    const kx = run.keeper.x / TILE - 0.5;
    const ky = run.keeper.y / TILE - 0.5;
    const x0 = Math.max(0, Math.floor(cam.camX / TILE) - 1);
    const y0 = Math.max(0, Math.floor(cam.camY / TILE) - 1);
    const x1 = Math.min(maze.cols - 1, Math.ceil((cam.camX + cam.viewW / cam.zoom) / TILE) + 1);
    const y1 = Math.min(maze.rows - 1, Math.ceil((cam.camY + height / cam.zoom) / TILE) + 1);

    ctx.fillStyle = theme.fog;
    ctx.fillRect(0, 0, cam.viewW, height);
    ctx.save();
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.camX, -cam.camY);

    // Floors: lit cells bright, remembered cells dim, unseen cells dark.
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const cell = y * maze.cols + x;
        const dist = Math.hypot(x - kx, y - ky);
        const lit = dist <= radius;
        if (!lit && !run.explored[cell]) continue;
        ctx.globalAlpha = lit ? 1 : 0.34;
        ctx.fillStyle = (x + y) % 2 ? theme.floor : theme.floorAlt;
        ctx.fillRect(x * TILE, y * TILE, TILE, TILE);
        // Water sheen drifting through the corridors.
        const sheen = 0.05 + 0.04 * Math.sin(now * 1.3 + x * 1.7 + y * 2.3);
        ctx.globalAlpha = (lit ? 1 : 0.34) * sheen * 3;
        ctx.fillStyle = theme.water;
        ctx.fillRect(x * TILE + 3, y * TILE + TILE - 9, TILE - 6, 4);
        ctx.globalAlpha = 1;
      }
    }

    drawChalk(run);
    drawPickups(run, now, radius, kx, ky);
    drawExit(run, now, radius, kx, ky);
    drawGates(run, now);

    // Walls: thick stone/hedge with a lit top edge, so corridors read first.
    ctx.lineCap = 'round';
    for (let pass = 0; pass < 2; pass++) {
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const cell = y * maze.cols + x;
          const dist = Math.hypot(x - kx, y - ky);
          const lit = dist <= radius + 0.6;
          if (!lit && !run.explored[cell]) continue;
          const walls = maze.walls[cell];
          const left = x * TILE, top = y * TILE, right = left + TILE, bottom = top + TILE;
          ctx.globalAlpha = lit ? 1 : 0.4;
          ctx.strokeStyle = pass === 0 ? theme.wallEdge : theme.wall;
          ctx.lineWidth = pass === 0 ? 15 : 11;
          ctx.beginPath();
          if (walls & NORTH) { ctx.moveTo(left, top); ctx.lineTo(right, top); }
          if (walls & WEST) { ctx.moveTo(left, top); ctx.lineTo(left, bottom); }
          if (y === maze.rows - 1 && (walls & SOUTH)) { ctx.moveTo(left, bottom); ctx.lineTo(right, bottom); }
          if (x === maze.cols - 1 && (walls & EAST)) { ctx.moveTo(right, top); ctx.lineTo(right, bottom); }
          ctx.stroke();
          if (pass === 1) {
            ctx.strokeStyle = theme.wallTop;
            ctx.lineWidth = 3.5;
            ctx.beginPath();
            if (walls & NORTH) { ctx.moveTo(left + 2, top - 3); ctx.lineTo(right - 2, top - 3); }
            if (walls & WEST) { ctx.moveTo(left - 3, top + 2); ctx.lineTo(left - 3, bottom - 2); }
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        }
      }
    }

    for (const warden of run.wardens) drawWarden(run, warden, now, radius, kx, ky);
    drawKeeper(run, now);
    drawParticles(1 / 60);

    // Lantern light: warm pool, hard falloff into the drowned dark.
    const glowR = radius * TILE * 1.18;
    const glow = ctx.createRadialGradient(run.keeper.x, run.keeper.y, TILE * 0.4,
      run.keeper.x, run.keeper.y, glowR);
    glow.addColorStop(0, 'rgba(255,196,92,0.20)');
    glow.addColorStop(0.55, 'rgba(255,170,70,0.08)');
    glow.addColorStop(1, 'rgba(255,150,50,0)');
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = glow;
    ctx.fillRect(run.keeper.x - glowR, run.keeper.y - glowR, glowR * 2, glowR * 2);
    ctx.globalCompositeOperation = 'source-over';

    // Darkness beyond the light, remembered map showing through faintly.
    const dark = ctx.createRadialGradient(run.keeper.x, run.keeper.y, radius * TILE * 0.72,
      run.keeper.x, run.keeper.y, radius * TILE * 1.35);
    dark.addColorStop(0, 'rgba(3,5,10,0)');
    dark.addColorStop(1, 'rgba(3,5,10,0.82)');
    ctx.fillStyle = dark;
    ctx.fillRect(cam.camX, cam.camY, cam.viewW / cam.zoom, height / cam.zoom);
    ctx.restore();

    if (run.hitFlash > 0) {
      ctx.fillStyle = 'rgba(90,160,255,' + (run.hitFlash * 0.22) + ')';
      ctx.fillRect(0, 0, cam.viewW, height);
    }
    keeperScreen = {
      x: (run.keeper.x - cam.camX) * cam.zoom,
      y: (run.keeper.y - cam.camY) * cam.zoom,
    };
  }

  function drawChalk(run) {
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    for (const cell of run.chalk) {
      const p = cellCenter(run.maze, cell);
      ctx.beginPath();
      ctx.moveTo(p.x - 9, p.y - 9); ctx.lineTo(p.x + 9, p.y + 9);
      ctx.moveTo(p.x + 9, p.y - 9); ctx.lineTo(p.x - 9, p.y + 9);
      ctx.stroke();
    }
  }

  function visible(run, cell, radius, kx, ky) {
    const dist = Math.hypot(cellX(run.maze, cell) - kx, cellY(run.maze, cell) - ky);
    return dist <= radius + 0.4;
  }

  function drawPickups(run, now, radius, kx, ky) {
    const maze = run.maze;
    for (const flask of maze.flasks) {
      if (!visible(run, flask, radius, kx, ky)) continue;
      const p = cellCenter(maze, flask);
      const bob = Math.sin(now * 2.6 + flask) * 2.5;
      ctx.save();
      ctx.translate(p.x, p.y + bob);
      ctx.fillStyle = 'rgba(255,170,60,0.25)';
      ctx.beginPath(); ctx.arc(0, 2, 15, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#8a5a20';
      ctx.fillRect(-3, -13, 6, 6);
      ctx.fillStyle = '#ffb84d';
      ctx.beginPath();
      ctx.moveTo(-7, 10); ctx.lineTo(-7, -2); ctx.quadraticCurveTo(-7, -8, 0, -8);
      ctx.quadraticCurveTo(7, -8, 7, -2); ctx.lineTo(7, 10);
      ctx.quadraticCurveTo(0, 13, -7, 10);
      ctx.fill();
      ctx.fillStyle = '#ffe2a8';
      ctx.fillRect(-4, -3, 3, 10);
      ctx.restore();
    }
    for (const key of maze.keys) {
      if (!visible(run, key, radius, kx, ky)) continue;
      const p = cellCenter(maze, key);
      const bob = Math.sin(now * 3 + key * 2) * 2.5;
      ctx.save();
      ctx.translate(p.x, p.y + bob);
      ctx.rotate(-0.6);
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(-7, 0, 6, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-1, 0); ctx.lineTo(14, 0);
      ctx.moveTo(9, 0); ctx.lineTo(9, 6);
      ctx.moveTo(14, 0); ctx.lineTo(14, 7);
      ctx.stroke();
      ctx.restore();
    }
    if (maze.secret >= 0 && visible(run, maze.secret, radius, kx, ky)) {
      const p = cellCenter(maze, maze.secret);
      ctx.save();
      ctx.translate(p.x, p.y + Math.sin(now * 2) * 1.5);
      ctx.fillStyle = 'rgba(255,215,106,0.28)';
      ctx.beginPath(); ctx.arc(0, 0, 19, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#6e4a16';
      ctx.fillRect(-13, -6, 26, 15);
      ctx.fillStyle = '#8a5f1e';
      ctx.beginPath(); ctx.arc(0, -6, 13, Math.PI, 0); ctx.fill();
      ctx.fillStyle = GOLD;
      ctx.fillRect(-2.5, -10, 5, 12);
      ctx.restore();
    }
  }

  function drawExit(run, now, radius, kx, ky) {
    const maze = run.maze;
    const p = cellCenter(maze, maze.exit);
    const seen = visible(run, maze.exit, radius, kx, ky) || run.explored[maze.exit];
    if (!seen) return;
    const pulse = 0.75 + 0.25 * Math.sin(now * 3.2);
    ctx.save();
    ctx.translate(p.x, p.y);
    const halo = ctx.createRadialGradient(0, 0, 4, 0, 0, TILE * 1.5);
    halo.addColorStop(0, 'rgba(255,215,106,' + (0.55 * pulse) + ')');
    halo.addColorStop(1, 'rgba(255,215,106,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(-TILE * 1.5, -TILE * 1.5, TILE * 3, TILE * 3);
    // The dawn gate: a gold arch with sunrise rays, findable in any palette.
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-15, 17); ctx.lineTo(-15, -4);
    ctx.arc(0, -4, 15, Math.PI, 0);
    ctx.lineTo(15, 17);
    ctx.stroke();
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath(); ctx.arc(0, 8, 8.5, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = 'rgba(255,215,106,0.9)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 5; i++) {
      const angle = Math.PI + (i / 4) * Math.PI;
      ctx.beginPath();
      ctx.moveTo(Math.cos(angle) * 12, 8 + Math.sin(angle) * 12);
      ctx.lineTo(Math.cos(angle) * (17 + 3 * pulse), 8 + Math.sin(angle) * (17 + 3 * pulse));
      ctx.stroke();
    }
    ctx.fillStyle = GOLD;
    ctx.font = '700 11px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('DAWN GATE', 0, 31);
    ctx.restore();
  }

  function drawGates(run, now) {
    const maze = run.maze;
    for (const gate of maze.gates) {
      if (gate.open) continue;
      if (!run.explored[gate.a] && !run.explored[gate.b]) continue;
      const a = cellCenter(maze, gate.a);
      const b = cellCenter(maze, gate.b);
      const midX = (a.x + b.x) / 2, midY = (a.y + b.y) / 2;
      const vertical = Math.abs(a.x - b.x) > Math.abs(a.y - b.y);
      ctx.save();
      ctx.translate(midX, midY);
      if (!vertical) ctx.rotate(Math.PI / 2);
      ctx.fillStyle = '#3d2c17';
      ctx.fillRect(-5, -TILE / 2 + 2, 10, TILE - 4);
      ctx.strokeStyle = '#c9a86a';
      ctx.lineWidth = 3;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(0, i * 13 - 6); ctx.lineTo(0, i * 13 + 6);
        ctx.stroke();
      }
      ctx.fillStyle = GOLD;
      ctx.beginPath(); ctx.arc(0, 0, 6.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = INK;
      ctx.beginPath(); ctx.arc(0, -1.5, 2.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(-1.4, -1, 2.8, 5);
      ctx.restore();
      void now;
    }
  }

  function drawWarden(run, warden, now, radius, kx, ky) {
    const dist = Math.hypot(warden.x / TILE - 0.5 - kx, warden.y / TILE - 0.5 - ky);
    if (dist > radius + 0.8) return;
    const sway = Math.sin(warden.phase) * 2.5;
    ctx.save();
    ctx.translate(warden.x + sway, warden.y + Math.sin(now * 2.2 + warden.phase) * 2);
    ctx.fillStyle = 'rgba(4,8,16,0.45)';
    ctx.beginPath(); ctx.ellipse(0, 16, 13, 5, 0, 0, Math.PI * 2); ctx.fill();
    const cloak = ctx.createLinearGradient(0, -20, 0, 18);
    cloak.addColorStop(0, '#22344f');
    cloak.addColorStop(1, '#0a1220');
    ctx.fillStyle = cloak;
    ctx.beginPath();
    ctx.moveTo(0, -21);
    ctx.quadraticCurveTo(14, -12, 12, 16);
    ctx.quadraticCurveTo(6, 11, 0, 16);
    ctx.quadraticCurveTo(-6, 11, -12, 16);
    ctx.quadraticCurveTo(-14, -12, 0, -21);
    ctx.fill();
    ctx.fillStyle = '#d9ecff';
    const blink = Math.sin(now * 0.9 + warden.phase * 3) > 0.96 ? 0.2 : 1;
    ctx.beginPath(); ctx.ellipse(-4.5, -9, 2.2, 2.8 * blink, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(4.5, -9, 2.2, 2.8 * blink, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(143,208,255,0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 4, 7, Math.PI + 0.5, -0.5); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-7, -14); ctx.lineTo(-2.5, -11.5);
    ctx.moveTo(7, -14); ctx.lineTo(2.5, -11.5);
    ctx.stroke();
    ctx.restore();
  }

  function drawKeeper(run, now) {
    const keeper = run.keeper;
    const moving = Math.hypot(keeper.vx, keeper.vy) > 12;
    const bob = moving ? Math.abs(Math.sin(keeper.walkPhase)) * 3 : Math.sin(now * 2) * 1;
    ctx.save();
    ctx.translate(keeper.x, keeper.y - bob);
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath(); ctx.ellipse(0, 16 + bob, 12, 4.5, 0, 0, Math.PI * 2); ctx.fill();
    // Cloak
    const cloak = ctx.createLinearGradient(0, -18, 0, 17);
    cloak.addColorStop(0, '#b5533c');
    cloak.addColorStop(1, '#6e2f22');
    ctx.fillStyle = cloak;
    ctx.beginPath();
    ctx.moveTo(0, -19);
    ctx.quadraticCurveTo(13, -10, 11, 15);
    ctx.quadraticCurveTo(0, 19, -11, 15);
    ctx.quadraticCurveTo(-13, -10, 0, -19);
    ctx.fill();
    // Hood and face
    ctx.fillStyle = '#8a3d2b';
    ctx.beginPath(); ctx.arc(0, -12, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f2c79b';
    ctx.beginPath(); ctx.arc(keeper.facing * 2, -11, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = INK;
    ctx.beginPath(); ctx.arc(keeper.facing * 4.4, -12, 1.3, 0, Math.PI * 2); ctx.fill();
    // Scarf in the theme accent
    const theme = THEMES[FLOORS[run.floorIndex].theme];
    ctx.fillStyle = theme.accent;
    ctx.fillRect(-7, -6, 14, 4.5);
    // The lantern, swinging from the leading hand
    const swing = Math.sin(keeper.walkPhase * 0.9) * (moving ? 5 : 1.5);
    const lx = keeper.facing * 15 + swing * 0.4;
    const ly = 4 + Math.abs(swing) * 0.35;
    ctx.strokeStyle = '#e8c88a';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(keeper.facing * 8, -2); ctx.lineTo(lx, ly - 8); ctx.stroke();
    const flicker = 0.85 + 0.15 * Math.sin(now * 11) * Math.sin(now * 5.3);
    const lampGlow = ctx.createRadialGradient(lx, ly, 1, lx, ly, 26);
    lampGlow.addColorStop(0, 'rgba(255,230,160,' + (0.95 * flicker) + ')');
    lampGlow.addColorStop(1, 'rgba(255,180,80,0)');
    ctx.fillStyle = lampGlow;
    ctx.fillRect(lx - 26, ly - 26, 52, 52);
    ctx.fillStyle = '#3d2c17';
    ctx.fillRect(lx - 5, ly - 8, 10, 3);
    ctx.fillRect(lx - 5, ly + 6, 10, 3);
    ctx.fillStyle = '#ffd76a';
    ctx.fillRect(lx - 4, ly - 5, 8, 11);
    ctx.fillStyle = '#fff6d8';
    ctx.fillRect(lx - 1.8, ly - 3, 3.6, 7);
    ctx.restore();

    // Compass needle: the dawn gate is always worth finding.
    if (run.state === 'playing') {
      const exit = cellCenter(run.maze, run.maze.exit);
      const angle = Math.atan2(exit.y - keeper.y, exit.x - keeper.x);
      const cells = Math.round(Math.hypot(exit.x - keeper.x, exit.y - keeper.y) / TILE);
      ctx.save();
      ctx.translate(keeper.x, keeper.y - 34);
      ctx.rotate(angle);
      ctx.fillStyle = GOLD;
      ctx.beginPath();
      ctx.moveTo(13, 0); ctx.lineTo(2, -4.5); ctx.lineTo(4, 0); ctx.lineTo(2, 4.5);
      ctx.closePath(); ctx.fill();
      ctx.restore();
      ctx.fillStyle = 'rgba(255,215,106,0.92)';
      ctx.font = '700 11px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(cells + ' to dawn', keeper.x, keeper.y - 44);
    }
  }

  function drawParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.age += dt;
      if (p.age >= p.life) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 130 * dt;
      ctx.globalAlpha = 1 - p.age / p.life;
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawPanel(run, now) {
    const pw = panelWidth();
    if (!pw) return;
    const x = width - pw;
    ctx.fillStyle = '#0b0f18';
    ctx.fillRect(x, 0, pw, height);
    ctx.strokeStyle = 'rgba(201,168,106,0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x + 1, 0); ctx.lineTo(x + 1, height); ctx.stroke();
    drawMinimap(run, x + 18, 18, pw - 36, now);
    drawLedger(run, x + 18, 18 + minimapHeight(run, pw - 36) + 80, pw - 36);
  }

  function minimapHeight(run, w) {
    return Math.min(330, w * (run.maze.rows / run.maze.cols));
  }

  function drawMinimap(run, x, y, w, now) {
    const maze = run.maze;
    const h = minimapHeight(run, w);
    ctx.fillStyle = PARCHMENT;
    roundRect(x - 6, y - 6, w + 12, h + 52, 10);
    ctx.fill();
    ctx.strokeStyle = '#a8895a';
    ctx.lineWidth = 2;
    roundRect(x - 6, y - 6, w + 12, h + 52, 10);
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.font = '700 15px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText('THE MAP — fills as you go', x, y + 14);
    const mapY = y + 24;
    const cellW = w / maze.cols;
    const cellH = h / maze.rows;
    ctx.fillStyle = '#d9c491';
    ctx.fillRect(x, mapY, w, h);
    for (let cy = 0; cy < maze.rows; cy++) {
      for (let cx = 0; cx < maze.cols; cx++) {
        const cell = cy * maze.cols + cx;
        if (!run.explored[cell]) continue;
        ctx.fillStyle = '#f4e8c4';
        ctx.fillRect(x + cx * cellW, mapY + cy * cellH, cellW, cellH);
      }
    }
    ctx.strokeStyle = 'rgba(58,42,24,0.85)';
    ctx.lineWidth = Math.max(1.2, cellW * 0.16);
    ctx.beginPath();
    for (let cy = 0; cy < maze.rows; cy++) {
      for (let cx = 0; cx < maze.cols; cx++) {
        const cell = cy * maze.cols + cx;
        if (!run.explored[cell]) continue;
        const walls = maze.walls[cell];
        const left = x + cx * cellW, top = mapY + cy * cellH;
        if (walls & NORTH) { ctx.moveTo(left, top); ctx.lineTo(left + cellW, top); }
        if (walls & WEST) { ctx.moveTo(left, top); ctx.lineTo(left, top + cellH); }
        if (cy === maze.rows - 1 && (walls & SOUTH)) { ctx.moveTo(left, top + cellH); ctx.lineTo(left + cellW, top + cellH); }
        if (cx === maze.cols - 1 && (walls & EAST)) { ctx.moveTo(left + cellW, top); ctx.lineTo(left + cellW, top + cellH); }
      }
    }
    ctx.stroke();
    // Chalk, gates, exit and keeper inked onto the parchment.
    ctx.strokeStyle = '#7a4a8a';
    ctx.lineWidth = 1.8;
    for (const cell of run.chalk) {
      const cx = x + (cellX(maze, cell) + 0.5) * cellW;
      const cy = mapY + (cellY(maze, cell) + 0.5) * cellH;
      ctx.beginPath();
      ctx.moveTo(cx - 3, cy - 3); ctx.lineTo(cx + 3, cy + 3);
      ctx.moveTo(cx + 3, cy - 3); ctx.lineTo(cx - 3, cy + 3);
      ctx.stroke();
    }
    for (const gate of maze.gates) {
      if (gate.open || (!run.explored[gate.a] && !run.explored[gate.b])) continue;
      const gx = x + ((cellX(maze, gate.a) + cellX(maze, gate.b)) / 2 + 0.5) * cellW;
      const gy = mapY + ((cellY(maze, gate.a) + cellY(maze, gate.b)) / 2 + 0.5) * cellH;
      ctx.fillStyle = '#8a5f1e';
      ctx.fillRect(gx - 3, gy - 3, 6, 6);
    }
    if (run.explored[maze.exit]) {
      const ex = x + (cellX(maze, maze.exit) + 0.5) * cellW;
      const ey = mapY + (cellY(maze, maze.exit) + 0.5) * cellH;
      drawStar(ex, ey, 7 + Math.sin(now * 3) * 1.2, '#d99a16');
    }
    // Wardens inside the lantern's reach are inked as cold blue dots.
    for (const warden of run.wardens) {
      const wDist = Math.hypot(warden.x - run.keeper.x, warden.y - run.keeper.y) / TILE;
      if (wDist > lanternRadius(run)) continue;
      ctx.fillStyle = '#3a6ea8';
      ctx.beginPath();
      ctx.arc(x + (warden.x / TILE) * cellW, mapY + (warden.y / TILE) * cellH, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
    const kx = x + (run.keeper.x / TILE) * cellW;
    const ky = mapY + (run.keeper.y / TILE) * cellH;
    ctx.fillStyle = '#b5533c';
    ctx.beginPath(); ctx.arc(kx, ky, 4.6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff6d8';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.font = '600 13px Georgia, serif';
    ctx.fillText(Math.round(exploredShare(run) * 100) + '% mapped', x, mapY + h + 16);
    ctx.textAlign = 'right';
    ctx.fillText(maze.cols + ' × ' + maze.rows, x + w, mapY + h + 16);
    ctx.textAlign = 'left';
  }

  function drawStar(cx, cy, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const angle = -Math.PI / 2 + (i * Math.PI) / 5;
      const rad = i % 2 ? r * 0.45 : r;
      const px = cx + Math.cos(angle) * rad;
      const py = cy + Math.sin(angle) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }

  function drawLedger(run, x, y, w) {
    const floor = FLOORS[run.floorIndex];
    ctx.fillStyle = PARCHMENT;
    ctx.font = '700 17px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText('Floor ' + (run.floorIndex + 1) + ' of 12', x, y);
    ctx.font = 'italic 14px Georgia, serif';
    ctx.fillStyle = '#c9b98a';
    ctx.fillText(floor.name + ' · ' + THEMES[floor.theme].name, x, y + 21);

    const rows = [
      ['Time', formatTime(run.time) + '  (par ' + formatTime(parSeconds(floor)) + ')'],
      ['Steps counted', String(run.steps)],
      ['Score', String(displayScore(run))],
      ['Brass keys', String(run.keysHeld)],
      ['Flares (F)', String(run.flares)],
      ['Wardens', String(run.wardens.length)],
    ];
    ctx.font = '600 15px Georgia, serif';
    rows.forEach(([label, value], i) => {
      const ry = y + 52 + i * 27;
      ctx.fillStyle = '#9fb0c9';
      ctx.fillText(label, x, ry);
      ctx.fillStyle = '#f4e8c4';
      ctx.textAlign = 'right';
      ctx.fillText(value, x + w, ry);
      ctx.textAlign = 'left';
    });

    const oilY = y + 52 + rows.length * 27 + 12;
    ctx.fillStyle = '#9fb0c9';
    ctx.font = '600 15px Georgia, serif';
    ctx.fillText('Lantern oil', x, oilY);
    ctx.fillStyle = '#1c2740';
    roundRect(x, oilY + 9, w, 17, 8);
    ctx.fill();
    const share = Math.max(0, run.oil) / OIL_MAX;
    const oilColor = share > 0.35 ? '#ffb84d' : share > 0.15 ? '#ff8a3c'
      : (Math.sin(performance.now() / 140) > 0 ? '#ff5a3c' : '#c22e14');
    ctx.fillStyle = oilColor;
    if (share > 0) { roundRect(x + 2, oilY + 11, (w - 4) * share, 13, 6); ctx.fill(); }
    ctx.fillStyle = '#f4e8c4';
    ctx.font = '700 13px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(Math.ceil(Math.max(0, run.oil)) + ' oil', x + w / 2, oilY + 22);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#7e8ea8';
    ctx.font = '13px Georgia, serif';
    const hints = [
      'WASD / arrows / hold mouse — walk',
      'Shift — dash (burns oil)   F — flare',
      'C / right-click — chalk a junction',
      'P — pause   R — restart floor',
      'Dead ends hide oil. Wrong turns cost it.',
    ];
    hints.forEach((line, i) => ctx.fillText(line, x, oilY + 58 + i * 20));
  }

  function drawHud(run) {
    const viewW = width - panelWidth();
    ctx.fillStyle = 'rgba(5,8,14,0.62)';
    roundRect(14, 12, 330, 86, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(201,168,106,0.5)';
    ctx.lineWidth = 1.5;
    roundRect(14, 12, 330, 86, 12);
    ctx.stroke();
    ctx.fillStyle = GOLD;
    ctx.font = '700 21px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText('LANTERNFALL', 28, 40);
    ctx.fillStyle = '#f4e8c4';
    ctx.font = '600 15px Georgia, serif';
    ctx.fillText('Floor ' + (run.floorIndex + 1) + '/12 · ' + FLOORS[run.floorIndex].name, 28, 62);
    ctx.fillStyle = '#9fb0c9';
    ctx.font = '600 14px Georgia, serif';
    ctx.fillText('⏱ ' + formatTime(run.time) + '    👣 ' + run.steps + ' steps    ★ ' +
      displayScore(run), 28, 84);
    if (!panelWidth()) drawOilBar(run, viewW);
    if (run.message && run.time < run.messageUntil) {
      ctx.font = 'italic 600 17px Georgia, serif';
      const tw = ctx.measureText(run.message).width;
      ctx.fillStyle = 'rgba(5,8,14,0.72)';
      roundRect(viewW / 2 - tw / 2 - 16, height - 58, tw + 32, 36, 10);
      ctx.fill();
      ctx.fillStyle = '#ffe9b0';
      ctx.textAlign = 'center';
      ctx.fillText(run.message, viewW / 2, height - 34);
      ctx.textAlign = 'left';
    }
  }

  function drawOilBar(run, viewW) {
    const share = Math.max(0, run.oil) / OIL_MAX;
    ctx.fillStyle = 'rgba(5,8,14,0.62)';
    roundRect(viewW - 214, 12, 200, 34, 10);
    ctx.fill();
    ctx.fillStyle = '#1c2740';
    roundRect(viewW - 204, 22, 180, 14, 7);
    ctx.fill();
    ctx.fillStyle = share > 0.2 ? '#ffb84d' : '#ff5a3c';
    if (share > 0) { roundRect(viewW - 202, 24, 176 * share, 10, 5); ctx.fill(); }
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function overlay(alpha) {
    ctx.fillStyle = 'rgba(4,6,11,' + alpha + ')';
    ctx.fillRect(0, 0, width, height);
  }

  function drawTitle(run, now) {
    overlay(0.42);
    const cx = (width - panelWidth()) / 2;
    ctx.textAlign = 'center';
    ctx.fillStyle = GOLD;
    ctx.font = '700 64px Georgia, serif';
    ctx.fillText('LANTERNFALL', cx, height * 0.30);
    ctx.fillStyle = '#f4e8c4';
    ctx.font = 'italic 600 21px Georgia, serif';
    ctx.fillText('The maze drowns behind you. Carry the light to dawn.', cx, height * 0.30 + 38);
    ctx.font = '600 17px Georgia, serif';
    ctx.fillStyle = '#c9d6ea';
    ctx.fillText('12 floors · 3 drowned places · 4 tools · 1 lantern of oil', cx, height * 0.30 + 72);
    ctx.font = '15px Georgia, serif';
    ctx.fillStyle = '#9fb0c9';
    const lines = [
      'Walk with WASD, arrows, or hold the mouse. Shift dashes, F flares, C chalks.',
      'Your map fills as you go. The compass needle always points to the dawn gate.',
      'Oil burns with time and every step — dead ends hide more, wardens drink it.',
    ];
    lines.forEach((line, i) => ctx.fillText(line, cx, height * 0.30 + 108 + i * 24));
    const pulse = 0.65 + 0.35 * Math.sin(now * 3.4);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = GOLD;
    ctx.font = '700 24px Georgia, serif';
    ctx.fillText('Press Enter or click to light the lantern', cx, height * 0.30 + 208);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
    void run;
  }

  function drawReport(run, title, subtitle, prompt) {
    overlay(0.58);
    const cx = width / 2;
    const report = run.clearReport;
    ctx.textAlign = 'center';
    ctx.fillStyle = GOLD;
    ctx.font = '700 46px Georgia, serif';
    ctx.fillText(title, cx, height * 0.26);
    ctx.fillStyle = '#f4e8c4';
    ctx.font = 'italic 600 19px Georgia, serif';
    ctx.fillText(subtitle, cx, height * 0.26 + 36);
    if (report) {
      const rows = [
        ['Time', formatTime(report.time) + '  (par ' + formatTime(report.par) + ')'],
        ['Steps counted', String(report.steps)],
        ['Oil left', Math.ceil(report.oilLeft) + ' / ' + OIL_MAX],
        ['Map filled', Math.round(report.mapped * 100) + '%'],
        ['Floor score', String(report.floorScore)],
        ['Total score', String(report.totalScore)],
      ];
      ctx.font = '600 18px Georgia, serif';
      rows.forEach(([label, value], i) => {
        const ry = height * 0.26 + 84 + i * 32;
        ctx.fillStyle = '#9fb0c9';
        ctx.textAlign = 'right';
        ctx.fillText(label, cx - 18, ry);
        ctx.fillStyle = '#f4e8c4';
        ctx.textAlign = 'left';
        ctx.fillText(value, cx + 18, ry);
      });
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = GOLD;
    ctx.font = '700 22px Georgia, serif';
    ctx.fillText(prompt, cx, height * 0.26 + 84 + 6 * 32 + 34);
    ctx.textAlign = 'left';
  }

  function draw(run, now) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#07090f';
    ctx.fillRect(0, 0, width, height);
    if (!run.maze) return;
    const cam = camera(run);
    drawMaze(run, cam, now);
    drawPanel(run, now);
    drawHud(run);
    if (run.state === 'title') drawTitle(run, now);
    else if (run.state === 'paused') {
      overlay(0.55);
      ctx.fillStyle = GOLD;
      ctx.font = '700 42px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('The lantern waits', width / 2, height / 2 - 12);
      ctx.fillStyle = '#f4e8c4';
      ctx.font = '600 18px Georgia, serif';
      ctx.fillText('P or Esc to walk on · R to restart the floor', width / 2, height / 2 + 28);
      ctx.textAlign = 'left';
    } else if (run.state === 'clear') {
      drawReport(run, 'DAWN GATE REACHED',
        'Floor ' + run.clearReport.floor + ' — ' + run.clearReport.name + ' is behind you',
        'Enter: descend to floor ' + (run.floorIndex + 2));
    } else if (run.state === 'dawn') {
      drawReport(run, 'YOU CARRIED THE DAWN',
        'All twelve floors, one lantern, ' + formatTime(run.totalTime) + ' and ' + run.totalSteps + ' steps',
        'Enter: light the lantern again');
    } else if (run.state === 'dark') {
      drawReport(run, 'THE LIGHT WENT OUT',
        'Floor ' + (run.floorIndex + 1) + ' — ' + FLOORS[run.floorIndex].name + ' keeps its keeper',
        'Enter: relight and retry the floor');
    }
  }

  return {
    draw,
    spawnParticles,
    keeperScreenPos() { return keeperScreen; },
    size() { return { width, height }; },
  };
}
