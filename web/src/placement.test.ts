import { describe, expect, it } from 'vitest';

import { createSidecar, EDITOR_COLUMN_SPACING, EDITOR_ROW_SPACING } from './graph';
import { freePosition, nextNodePosition, panIntoView } from './placement';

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
