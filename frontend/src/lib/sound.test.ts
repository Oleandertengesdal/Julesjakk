import { afterEach, describe, expect, it, vi } from 'vitest';
import { onSoundChanged, playSound, setSound, soundOf, soundOn } from './sound';

afterEach(() => { localStorage.clear(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('move sounds', () => {
  it('tells moves apart by their notation', () => {
    expect(['e4', 'Nxe5', 'O-O', 'Qh5+', 'Qxf7#'].map(soundOf)).toEqual(['move', 'capture', 'move', 'check', 'end']);
  });

  it('is on until someone turns it off, and remembers that', () => {
    const heard = vi.fn();
    const stop = onSoundChanged(heard);
    expect(soundOn()).toBe(true);
    setSound(false);
    expect(soundOn()).toBe(false);
    expect(heard).toHaveBeenCalledTimes(1);
    stop();
    setSound(true);
    expect(soundOn()).toBe(true);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('knocks once for a move and more for the rest, never when it is off, and never fails', () => {
    const start = vi.fn();
    const node = () => ({ connect: vi.fn((next: unknown) => next), frequency: {}, Q: {}, gain: {}, start });
    vi.stubGlobal('AudioContext', class {
      state = 'suspended'; sampleRate = 1000; currentTime = 0; destination = {};
      resume = vi.fn(async () => {});
      createBuffer = () => ({ getChannelData: () => new Float32Array(90) });
      createBufferSource = node; createBiquadFilter = node; createGain = node;
    });
    playSound('move');
    expect(start).toHaveBeenCalledTimes(1);
    playSound('end');
    expect(start).toHaveBeenCalledTimes(4);
    setSound(false);
    playSound('capture');
    expect(start).toHaveBeenCalledTimes(4);
    setSound(true);
    start.mockImplementation(() => { throw new Error('no speaker'); });
    expect(() => playSound('capture')).not.toThrow();
  });

  it('works where the browser keeps no settings', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('private'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('private'); });
    expect(soundOn()).toBe(true);
    expect(() => setSound(false)).not.toThrow();
  });
});
