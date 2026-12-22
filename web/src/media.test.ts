import { describe, expect, it } from 'vitest';

import { downloadName, mediaType } from './media';

describe('media files', () => {
  it('recognizes what it can show', () => {
    expect(mediaType('runs/a/Output.JPG')).toBe('image/jpeg');
    expect(mediaType('clip.mov')).toBe('video/quicktime');
    expect(mediaType('notes.txt')).toBeUndefined();
    expect(mediaType('.relay-publications/abc')).toBeUndefined();
  });

  it('names downloads after the result instead of its storage path', () => {
    expect(downloadName('Hero image', { path: 'out/render.png' })).toBe('hero-image.png');
    expect(downloadName('Clip', { path: '.relay-publications/abc', content_type: 'video/mp4' })).toBe('clip.mp4');
    expect(downloadName('Voice', { path: 'x', content_type: 'audio/mpeg; charset=binary' })).toBe('voice.mp3');
    expect(downloadName('Data', { path: 'x' })).toBe('data');
  });
});
