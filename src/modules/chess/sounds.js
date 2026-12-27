const SOUND_KINDS = {
  move: { frequency: 420, duration: 0.05, type: 'triangle' },
  capture: { frequency: 280, duration: 0.08, type: 'square' },
  check: { frequency: 620, duration: 0.09, type: 'sine' },
  castle: { frequency: 360, duration: 0.1, type: 'triangle' },
};

let prefs = { enabled: true, volume: 0.28 };
let context = null;

export function chessSoundPrefs() {
  return { ...prefs };
}

export function setChessSoundPrefs(next = {}) {
  prefs = {
    enabled: next.enabled !== false,
    volume: Math.max(0, Math.min(1, Number(next.volume ?? prefs.volume))),
  };
  return chessSoundPrefs();
}

export function soundKindForMove(played, gameAfter) {
  if (!played) return 'move';
  if (gameAfter?.inCheck?.()) return 'check';
  if (played.flags?.includes('k') || played.flags?.includes('q')) return 'castle';
  if (played.captured) return 'capture';
  return 'move';
}

function audioContext() {
  const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Ctor) return null;
  if (!context) context = new Ctor();
  return context;
}

export function playChessSound(kind = 'move') {
  if (!prefs.enabled || prefs.volume <= 0) return;
  const spec = SOUND_KINDS[kind] || SOUND_KINDS.move;
  try {
    const ctx = audioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') void ctx.resume();
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = spec.type;
    oscillator.frequency.value = spec.frequency;
    gain.gain.value = prefs.volume * 0.18;
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(prefs.volume * 0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + spec.duration);
    oscillator.start(now);
    oscillator.stop(now + spec.duration + 0.01);
  } catch {
    // Sound is optional; a blocked audio context must not interrupt play.
  }
}

export function playMoveSound(played, gameAfter) {
  playChessSound(soundKindForMove(played, gameAfter));
}
