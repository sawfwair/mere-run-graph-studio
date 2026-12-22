import { describe, expect, it } from 'vitest';

import { createSidecar, EDITOR_COLUMN_SPACING, EDITOR_ROW_SPACING } from './graph';
import { freePosition, nextNodePosition, panIntoView, uncovered, viewShowing } from './placement';

const sidecar = (nodes: Record<string, { x: number; y: number }>) => ({ ...createSidecar(), nodes });

describe('placement', () => {
  it('uses the asked-for spot when it is free', () => {
    expect(freePosition(sidecar({}), { x: 101, y: 50 })).toEqual({ x: 96, y: 48 });
  });

  it('moves right past other cards, then down a row', () => {
    expect(freePosition(sidecar({ a: { x: 96, y: 96 } }), { x: 96, y: 96 })).toEqual({ x: 96 + EDITOR_COLUMN_SPACING, y: 96 });
    const row = Object.fromEntries([0, 1, 2, 3].map((index) => [`n${index}`, { x: 96 + index * EDITOR_COLUMN_SPACING, y: 96 }]));
    expect(freePosition(sidecar(row), { x: 96, y: 96 })).toEqual({ x: 96, y: 96 + EDITOR_ROW_SPACING });
  });

  it('avoids notes and input cards too', () => {
    const occupied = { ...createSidecar(), inputs: { prompt: { x: 0, y: 0 } }, notes: { note: { x: 420, y: 0, width: 300, height: 200, text: '' } } };
    expect(freePosition(occupied, { x: 0, y: 0 })).toEqual({ x: 840, y: 0 });
  });

  it('grows the workflow to the right of the selected card', () => {
    const document = sidecar({ a: { x: 160, y: 320 } });
    expect(nextNodePosition(document, ['a'], { x: 5000, y: 5000 })).toEqual({ x: 576, y: 320 });
  });

  it('otherwise uses the middle of the view', () => {
    expect(nextNodePosition(sidecar({}), [], { x: 1000, y: 800 })).toEqual({ x: 832, y: 592 });
    expect(nextNodePosition(sidecar({}), [], null)).toEqual({ x: 80, y: 80 });
  });
});

describe('panIntoView', () => {
  it('leaves something already in view alone', () => {
    expect(panIntoView(200, 400, 0, 1000, 50)).toBe(0);
  });

  it('moves only as far as needed', () => {
    expect(panIntoView(900, 1100, 0, 1000, 50)).toBe(-150);
    expect(panIntoView(-100, 100, 0, 1000, 50)).toBe(150);
  });

  it('shows the start of something larger than the view', () => {
    expect(panIntoView(300, 2000, 0, 1000, 50)).toBe(-250);
  });
});

describe('showing what changed', () => {
  const canvas = { left: 100, top: 50, right: 1100, bottom: 850 };

  it('uses the room beside a side panel or above a bottom sheet', () => {
    expect(uncovered(canvas, undefined)).toEqual({ left: 0, top: 0, right: 1000, bottom: 800 });
    expect(uncovered(canvas, { left: 700, top: 60, right: 1090, bottom: 500 })).toMatchObject({ right: 600, bottom: 800 });
    expect(uncovered({ left: 0, top: 200, right: 390, bottom: 800 }, { left: 0, top: 500, right: 390, bottom: 840 })).toMatchObject({ right: 390, bottom: 300 });
  });

  it('centres the changed cards and zooms out only when they do not fit', () => {
    const area = { left: 0, top: 0, right: 600, bottom: 800 };
    const near = viewShowing({ x: 1000, y: 0, width: 200, height: 200 }, area, 1);
    expect(near).toEqual({ x: -800, y: 300, zoom: 1 });
    const wide = viewShowing({ x: 0, y: 0, width: 1056, height: 200 }, area, 1);
    expect(wide.zoom).toBeCloseTo(0.5);
    expect(wide.x).toBeCloseTo(36);
  });
});
