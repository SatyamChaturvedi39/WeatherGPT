import { afterEach, describe, expect, it, vi } from 'vitest';
import { getBrowserCoords } from './geolocation';

describe('getBrowserCoords', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('rejects when the permission prompt is never answered', async () => {
    vi.useFakeTimers();
    // getCurrentPosition never calls back: the user ignores the prompt.
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: () => {} } });

    const pending = getBrowserCoords(8000);
    const assertion = expect(pending).rejects.toThrow('timed out');
    await vi.advanceTimersByTimeAsync(8000);
    await assertion;
  });

  it('resolves with coordinates when the browser answers', async () => {
    vi.stubGlobal('navigator', {
      geolocation: {
        getCurrentPosition: (ok: PositionCallback) =>
          ok({ coords: { latitude: 12.9, longitude: 77.6 } } as GeolocationPosition),
      },
    });

    await expect(getBrowserCoords()).resolves.toEqual({ latitude: 12.9, longitude: 77.6 });
  });
});
