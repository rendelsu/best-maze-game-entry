// Synthesized sound: no audio files, no network. A low water drone under
// everything, soft steps, glass and brass for pickups, a bell for the gate.
// Created on the first gesture, as browsers require; every failure is silent.

export function createAudio() {
  let ctx = null;
  let master = null;
  let droneNodes = null;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return true; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
      return true;
    } catch (err) {
      return false;
    }
  }

  function tone(freq, seconds, type, volume, slideTo, delay) {
    if (!ctx) return;
    const start = ctx.currentTime + (delay || 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + seconds);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume || 0.15, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    osc.connect(gain).connect(master);
    osc.start(start);
    osc.stop(start + seconds + 0.05);
  }

  function noise(seconds, volume, filterFreq, delay) {
    if (!ctx) return;
    const start = ctx.currentTime + (delay || 0);
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq || 900;
    const gain = ctx.createGain();
    gain.gain.value = volume || 0.1;
    source.connect(filter).connect(gain).connect(master);
    source.start(start);
  }

  return {
    unlock() {
      if (!ensure() || droneNodes) return;
      // The water: two detuned low sines through a slow swell.
      const gain = ctx.createGain();
      gain.gain.value = 0.035;
      const a = ctx.createOscillator(); a.type = 'sine'; a.frequency.value = 55;
      const b = ctx.createOscillator(); b.type = 'sine'; b.frequency.value = 82.4;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
      const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.018;
      lfo.connect(lfoGain).connect(gain.gain);
      a.connect(gain); b.connect(gain);
      gain.connect(master);
      a.start(); b.start(); lfo.start();
      droneNodes = { a, b, lfo, gain };
    },
    play(eventType) {
      if (!ctx) return;
      switch (eventType) {
        case 'step': noise(0.05, 0.025, 500); break;
        case 'flask': tone(880, 0.18, 'sine', 0.12, 1320); tone(1760, 0.22, 'sine', 0.05, null, 0.05); break;
        case 'key': tone(1560, 0.12, 'triangle', 0.14); tone(2090, 0.2, 'triangle', 0.12, null, 0.09); break;
        case 'secret': [660, 880, 1100, 1320].forEach((f, i) => tone(f, 0.3, 'triangle', 0.12, null, i * 0.09)); break;
        case 'gate': tone(196, 0.7, 'triangle', 0.2, 147); noise(0.5, 0.08, 400); tone(392, 0.6, 'sine', 0.1, null, 0.12); break;
        case 'locked': tone(140, 0.16, 'square', 0.06, 110); noise(0.08, 0.06, 1200); break;
        case 'flare': noise(0.4, 0.12, 2600); tone(520, 0.5, 'sawtooth', 0.04, 1040); break;
        case 'chalk': noise(0.09, 0.05, 3200); break;
        case 'wardenHit': tone(220, 0.4, 'sawtooth', 0.16, 82); noise(0.3, 0.14, 700); break;
        case 'deadEnd': tone(98, 0.35, 'sine', 0.14, 73); noise(0.12, 0.04, 300); break;
        case 'lowOil': tone(1175, 0.16, 'triangle', 0.1); tone(1175, 0.16, 'triangle', 0.1, null, 0.22); break;
        case 'dark': tone(330, 1.4, 'sine', 0.16, 55); break;
        case 'clear': [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.8, 'triangle', 0.14, null, i * 0.13)); break;
        case 'start': tone(392, 0.35, 'triangle', 0.12); tone(587, 0.45, 'triangle', 0.12, null, 0.12); break;
        default: break;
      }
    },
  };
}
