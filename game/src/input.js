// Keyboard and mouse, one steering vector out. WASD/arrows walk, holding
// the mouse steers the keeper toward the pointer, Shift/Space dashes,
// F throws a flare, C chalks the junction, P/Esc pauses, Enter confirms.

const KEY_DIRS = {
  KeyW: [0, -1], ArrowUp: [0, -1],
  KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
};

export function createInput(canvas) {
  const held = new Set();
  const pressed = new Set();
  const pointer = { x: 0, y: 0, down: false, seen: false };

  window.addEventListener('keydown', (event) => {
    if (KEY_DIRS[event.code] || event.code === 'Space') event.preventDefault();
    if (!event.repeat) pressed.add(event.code);
    held.add(event.code);
  });
  window.addEventListener('keyup', (event) => held.delete(event.code));
  window.addEventListener('blur', () => { held.clear(); pointer.down = false; });

  canvas.addEventListener('pointermove', (event) => {
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.seen = true;
  });
  canvas.addEventListener('pointerdown', (event) => {
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.seen = true;
    if (event.button === 0) { pointer.down = true; pressed.add('MouseLeft'); }
    if (event.button === 2) pressed.add('MouseRight');
  });
  window.addEventListener('pointerup', (event) => {
    if (event.button === 0) pointer.down = false;
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    pointer,
    // keeperScreen: where the keeper is drawn, for mouse steering.
    read(keeperScreen) {
      let moveX = 0, moveY = 0;
      for (const code of held) {
        const dir = KEY_DIRS[code];
        if (dir) { moveX += dir[0]; moveY += dir[1]; }
      }
      if (moveX === 0 && moveY === 0 && pointer.down && keeperScreen) {
        const dx = pointer.x - keeperScreen.x;
        const dy = pointer.y - keeperScreen.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 14) { moveX = dx / dist; moveY = dy / dist; }
      }
      const input = {
        moveX, moveY,
        dash: held.has('ShiftLeft') || held.has('ShiftRight') || held.has('Space'),
        flare: pressed.has('KeyF'),
        chalk: pressed.has('KeyC') || pressed.has('MouseRight'),
        pause: pressed.has('KeyP') || pressed.has('Escape'),
        confirm: pressed.has('Enter') || pressed.has('Space') || pressed.has('MouseLeft'),
        restart: pressed.has('KeyR'),
      };
      pressed.clear();
      return input;
    },
  };
}
