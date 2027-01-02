let audioContext;

const profiles = {
  slash: [520, 160, 'sawtooth'], thunder: [110, 48, 'triangle'], fire: [180, 72, 'sawtooth'],
  heal: [440, 760, 'sine'], shield: [260, 390, 'triangle'], detonate: [90, 44, 'square'],
  domain: [130, 260, 'sine'], breakthrough: [190, 620, 'triangle'], victory: [330, 660, 'sine'], defeat: [220, 82, 'sine']
};

export function playCombatSfx(kind, enabled = true) {
  if (!enabled || !profiles[kind]) return;
  try {
    const AudioCtor = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioCtor) return;
    audioContext ||= new AudioCtor();
    if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
    const [start, end, type] = profiles[kind];
    const now = audioContext.currentTime;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(start, now);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, end), now + 0.12);
    gain.gain.setValueAtTime(0.035, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start(now);
    oscillator.stop(now + 0.15);
  } catch { /* Audio is an optional enhancement. */ }
}
