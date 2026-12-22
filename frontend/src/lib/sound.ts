/**
 * The sound of a wooden piece on a wooden board, made on the spot so there is no file to load.
 * Off for anyone who turns it off; the choice stays on that device.
 */
export type MoveSound = 'move' | 'capture' | 'check' | 'end';

const KEY = 'sjakkportal.sound';
let context: AudioContext | null = null;
const listeners = new Set<() => void>();

export function soundOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setSound(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // Private mode: the choice lasts for this page only.
  }
  listeners.forEach((listener) => listener());
}

export function onSoundChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Which sound a move makes, read from its notation. */
export function soundOf(san: string): MoveSound {
  if (san.endsWith('#')) return 'end';
  if (san.endsWith('+')) return 'check';
  return san.includes('x') ? 'capture' : 'move';
}

function knock(audio: AudioContext, at: number, pitch: number, loudness: number) {
  // A short burst of noise through a narrow filter: a tap on wood.
  const length = Math.floor(audio.sampleRate * 0.09);
  const buffer = audio.createBuffer(1, length, audio.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) samples[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length / 9));
  const source = audio.createBufferSource();
  source.buffer = buffer;
  const wood = audio.createBiquadFilter();
  wood.type = 'bandpass';
  wood.frequency.value = pitch;
  wood.Q.value = 2.2;
  const volume = audio.createGain();
  volume.gain.value = loudness;
  source.connect(wood).connect(volume).connect(audio.destination);
  source.start(at);
}

export function playSound(sound: MoveSound): void {
  if (!soundOn() || typeof AudioContext === 'undefined') return;
  try {
    context ??= new AudioContext();
    if (context.state === 'suspended') void context.resume();
    const now = context.currentTime;
    knock(context, now, sound === 'capture' ? 620 : 420, sound === 'capture' ? 1.5 : 1.1);
    if (sound === 'capture') knock(context, now + 0.045, 340, 1.1);
    if (sound === 'check' || sound === 'end') knock(context, now + 0.09, 900, 0.8);
    if (sound === 'end') knock(context, now + 0.2, 300, 1.4);
  } catch {
    // No sound is never worth an error.
  }
}
