(function () {
  'use strict';
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  if (isNode) { require('./directions.js'); }
  const M = globalThis.Mobyard || (globalThis.Mobyard = {});

  // Keyboard mapping from §2.3. Later actions are mapped so they can be wired in.
  const KEYMAP = {
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    Space: 'attack', KeyJ: 'attack',
    ShiftLeft: 'strafe', ShiftRight: 'strafe',
    Digit1: 'slot1', Digit2: 'slot2', Digit3: 'slot3', Digit4: 'slot4', Digit5: 'slot5', Digit6: 'slot6',
    KeyF: 'fullscreen',
    KeyQ: 'prev', KeyE: 'next',
    KeyK: 'pearl', KeyC: 'pearl',
    Escape: 'pause', KeyP: 'pause',
    KeyM: 'mute',
    Enter: 'confirm', NumpadEnter: 'confirm',
  };
  const CONFIRM = new Set(['Enter', 'NumpadEnter', 'Space']);
  // Keys read only by menus; they have no action in play.
  const MENU_KEYS = new Set(['KeyZ']);
  const known = (code) => !!KEYMAP[code] || MENU_KEYS.has(code);

  // Tracks physical keys so the logic can see holds and fresh presses.
  function createInput() {
    const held = new Set();
    let pressed = [];
    let released = [];
    const input = {
      held,
      keyDown(code) {
        if (!known(code)) return false;
        if (!held.has(code)) { held.add(code); pressed.push(code); }
        return true;
      },
      keyUp(code) {
        if (!known(code)) return false;
        if (held.delete(code)) released.push(code);
        return true;
      },
      clear() { for (const c of held) released.push(c); held.clear(); pressed = []; },
      // Snapshot for one logic step; consumes fresh presses.
      poll() {
        const on = new Set();
        for (const c of held) on.add(KEYMAP[c]);
        const fresh = pressed;
        pressed = [];
        const up = released;
        released = [];
        return {
          x: (on.has('right') ? 1 : 0) - (on.has('left') ? 1 : 0),
          y: (on.has('down') ? 1 : 0) - (on.has('up') ? 1 : 0),
          attack: on.has('attack') || fresh.some((c) => KEYMAP[c] === 'attack'),
          strafe: on.has('strafe'),
          confirmPressed: fresh.some((c) => CONFIRM.has(c)),
          held: Array.from(held),
          pressed: fresh,
          released: up,
        };
      },
    };
    return input;
  }
  M.Input = { KEYMAP, CONFIRM, MENU_KEYS, createInput };

  if (isNode) module.exports = M;
})();
