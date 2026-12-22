import { EDITOR_COLUMN_SPACING, EDITOR_ROW_SPACING } from './graph';
import type { CanvasPoint } from './document-edits';
import type { EditorSidecar } from './types';

// Where a new card lands. Cards used to fill a fixed three-column grid from the
// top-left corner, so they appeared off screen or on top of cards that had moved.

interface Box extends CanvasPoint { width: number; height: number }

const NODE_SIZE = { width: 340, height: 420 };
const PORT_CARD_SIZE = { width: 250, height: 130 };
const GAP = 24;
const COLUMNS_TO_TRY = 4;
const ROWS_TO_TRY = 12;

function occupiedBoxes(sidecar: EditorSidecar): Box[] {
  return [
    ...Object.values(sidecar.nodes).map((position) => ({ ...NODE_SIZE, x: position.x, y: position.y })),
    ...[sidecar.inputs, sidecar.outputs].flatMap((cards) => Object.values(cards ?? {})
      .map((position) => ({ ...PORT_CARD_SIZE, x: position.x, y: position.y }))),
    ...Object.values(sidecar.notes ?? {}),
  ];
}

function overlaps(left: Box, right: Box): boolean {
  return left.x < right.x + right.width + GAP && right.x < left.x + left.width + GAP
    && left.y < right.y + right.height + GAP && right.y < left.y + left.height + GAP;
}

const snap = (value: number): number => Math.round(value / 16) * 16;

/** The nearest free spot to `desired`, trying the columns to its right, then the rows below. */
export function freePosition(sidecar: EditorSidecar, desired: CanvasPoint): CanvasPoint {
  const occupied = occupiedBoxes(sidecar);
  const origin = { x: snap(desired.x), y: snap(desired.y) };
  for (let row = 0; row < ROWS_TO_TRY; row += 1) {
    for (let column = 0; column < COLUMNS_TO_TRY; column += 1) {
      const candidate = { x: origin.x + column * EDITOR_COLUMN_SPACING, y: origin.y + row * EDITOR_ROW_SPACING };
      const box = { ...NODE_SIZE, ...candidate };
      if (!occupied.some((other) => overlaps(box, other))) return candidate;
    }
  }
  return origin;
}

/** Beside the selected card when there is one, so a workflow grows left to right. */
export function nextNodePosition(
  sidecar: EditorSidecar,
  selectedNodeIds: readonly string[],
  viewCentre: CanvasPoint | null,
): CanvasPoint {
  const selected = selectedNodeIds.length === 1 ? sidecar.nodes[selectedNodeIds[0]] : undefined;
  if (selected) return freePosition(sidecar, { x: selected.x + EDITOR_COLUMN_SPACING, y: selected.y });
  const centred = viewCentre
    ? { x: viewCentre.x - NODE_SIZE.width / 2, y: viewCentre.y - NODE_SIZE.height / 2 }
    : { x: 80, y: 80 };
  return freePosition(sidecar, centred);
}

const REVEAL_MARGIN = 72;

/** How far to slide the view along one axis so a span shows, moving no more than needed. */
export function panIntoView(start: number, end: number, viewStart: number, viewEnd: number, margin = REVEAL_MARGIN): number {
  const room = viewEnd - viewStart - 2 * margin;
  // Something larger than the view shows its start, where its title is.
  if (start < viewStart + margin || end - start > room) return viewStart + margin - start;
  return end > viewEnd - margin ? viewEnd - margin - end : 0;
}

interface Span { left: number; top: number; right: number; bottom: number }

/** The view that centres `bounds` in the free part of the canvas, zooming out when it must but never in. */
export function viewShowing(bounds: Box, area: Span, zoom: number, margin = REVEAL_MARGIN / 2): { x: number; y: number; zoom: number } {
  const width = area.right - area.left;
  const height = area.bottom - area.top;
  const fitting = Math.min(zoom, (width - 2 * margin) / bounds.width, (height - 2 * margin) / bounds.height);
  const next = Math.max(fitting, Math.min(zoom, 0.3));
  return {
    x: area.left + (width - bounds.width * next) / 2 - bounds.x * next,
    y: area.top + (height - bounds.height * next) / 2 - bounds.y * next,
    zoom: next,
  };
}

/** What is left of the canvas beside a side panel, or above a bottom sheet. */
export function uncovered(canvas: Span, panel: Span | undefined): Span {
  const area = { left: 0, top: 0, right: canvas.right - canvas.left, bottom: canvas.bottom - canvas.top };
  if (!panel) return area;
  if (panel.left - canvas.left > area.right / 3) return { ...area, right: panel.left - canvas.left };
  return { ...area, bottom: Math.max(panel.top - canvas.top, 1) };
}
