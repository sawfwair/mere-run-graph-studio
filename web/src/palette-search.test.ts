import { describe, expect, it } from 'vitest';
import { searchGroups } from './palette-search';

const groups = [
  { title: 'Actions', items: [
    { title: 'Run as app', subtitle: 'Run the workflow with a form' },
    { title: 'Appearance: Match system', keywords: 'theme color mode' },
    { title: 'Appearance: Light', keywords: 'theme color mode' },
    { title: 'Appearance: Dark', keywords: 'theme color mode' },
  ] },
  { title: 'Add node', items: [
    { title: 'Describe an image', keywords: 'vision' },
    { title: 'Image to video', keywords: 'animate' },
    { title: 'Upscale', subtitle: 'Make an image larger' },
  ] },
  { title: 'Templates', items: [] },
];
const titles = (search: string) => searchGroups(groups, search).flatMap((group) => group.items.map((item) => item.title));

describe('searchGroups', () => {
  it('puts the closest name first, because Return picks it', () => {
    expect(titles('Appearance: Light')[0]).toBe('Appearance: Light');
    expect(titles('dark')[0]).toBe('Appearance: Dark');
    expect(titles('dark mode')).toEqual(['Appearance: Dark']);
    expect(titles('image')).toEqual(['Image to video', 'Describe an image', 'Upscale']);
  });

  it('moves the group with the best match to the top', () => {
    expect(searchGroups(groups, 'up').map((group) => group.title)).toEqual(['Add node']);
    expect(searchGroups([...groups].reverse(), 'app').map((group) => group.title)[0]).toBe('Actions');
  });

  it('keeps the original order when items fit equally well', () => {
    expect(titles('theme')).toEqual(['Appearance: Match system', 'Appearance: Light', 'Appearance: Dark']);
  });

  it('shows everything for an empty search, without empty groups, and nothing for a miss', () => {
    expect(searchGroups(groups, '  ').map((group) => group.title)).toEqual(['Actions', 'Add node']);
    expect(titles('zebra')).toEqual([]);
  });
});
