import { describe, expect, it } from 'vitest';

import { describeUnreadPlaces, parseUnreadPlaces } from './model-places';

const denied = (path: string) => ({ path, problem: 'denied' as const });

describe('places mere.run could not read', () => {
  it('reads them from the model list', () => {
    expect(parseUnreadPlaces({ inventory: { rows: [], locationIssues: [
      { path: '/Volumes/Models/image', problem: 'denied' },
      { path: '/Volumes/Archive', problem: 'something-new' },
      { problem: 'denied' },
    ] } })).toEqual([denied('/Volumes/Models/image'), { path: '/Volumes/Archive', problem: 'unresponsive' }]);
  });

  it('finds none in an older or missing list', () => {
    expect(parseUnreadPlaces({ inventory: { rows: [] } })).toEqual([]);
    expect(parseUnreadPlaces(undefined)).toEqual([]);
  });

  it('names each drive once and says where to allow access', () => {
    const { summary, advice } = describeUnreadPlaces([denied('/Volumes/Studio Drive/image'), denied('/Volumes/Studio Drive/video'), denied('/Users/me/models')], true);
    expect(summary).toBe('Graph Studio can’t read Studio Drive and /Users/me/models, so models you keep there don’t show up.');
    expect(advice).toBe('To allow access, open System Settings > Privacy & Security > Files & Folders.');
  });

  it('shortens a long list', () => {
    const { summary } = describeUnreadPlaces(['A', 'B', 'C', 'D'].map((name) => denied(`/Volumes/${name}/models`)), true);
    expect(summary).toContain('can’t read A, B, and 2 more, so');
  });

  it('gives advice for each kind of problem, without Mac settings elsewhere', () => {
    const places = [{ path: '/Volumes/A', problem: 'unresponsive' as const }, denied('/Volumes/B')];
    expect(describeUnreadPlaces(places, true).advice).toMatch(/^To allow access.*Make sure the drive is connected, and answer/);
    expect(describeUnreadPlaces(places, false).advice).toBe('Make sure your account can open that location. Make sure the drive is connected.');
  });
});
