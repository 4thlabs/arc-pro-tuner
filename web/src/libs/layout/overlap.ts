import type { Point } from "./geometry.ts";

/** A box around points: what a quick test of two shapes compares first. */
export type Box = { minX: number; minY: number; maxX: number; maxY: number };

/** The smallest box around `points`. */
export function boxOf(points: readonly Point[]): Box {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const { x, y } of points) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return { minX, minY, maxX, maxY };
}

/** The smallest box around two boxes. */
export function unionOf(a: Box, b: Box): Box {
  return {
    minX: Math.min(a.minX, b.minX),
    minY: Math.min(a.minY, b.minY),
    maxX: Math.max(a.maxX, b.maxX),
    maxY: Math.max(a.maxY, b.maxY),
  };
}

function boxesMeet(a: Box, b: Box): boolean {
  return a.minX <= b.maxX && b.minX <= a.maxX && a.minY <= b.maxY && b.minY <= a.maxY;
}

type Edge = readonly [Point, Point];

/** A shape on the table: its outline's edges, and the box around it. */
export type Shape = { edges: readonly Edge[]; box: Box };

/** The shape of an outline, a closed polygon. */
export function shapeOf(outline: readonly Point[]): Shape {
  const edges = outline.map((point, i): Edge => [point, outline[(i + 1) % outline.length] ?? point]);
  return { edges, box: boxOf(outline) };
}

/** Whether two shapes (simple polygons, convex or not) share some area or touch. */
export function shapesOverlap(a: Shape, b: Shape): boolean {
  if (!boxesMeet(a.box, b.box)) return false;
  const first = a.edges[0]?.[0];
  const other = b.edges[0]?.[0];
  if (!first || !other) return false;
  return edgesCross(a.edges, b.edges) || contains(b.edges, first) || contains(a.edges, other);
}

function edgesCross(a: readonly Edge[], b: readonly Edge[]): boolean {
  return a.some(([p, q]) => b.some(([r, s]) => segmentsMeet(p, q, r, s)));
}

function cross(o: Point, a: Point, b: Point): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

function onSegment(p: Point, q: Point, r: Point): boolean {
  return Math.min(p.x, q.x) <= r.x && r.x <= Math.max(p.x, q.x) && Math.min(p.y, q.y) <= r.y && r.y <= Math.max(p.y, q.y);
}

function segmentsMeet(p1: Point, p2: Point, p3: Point, p4: Point): boolean {
  const d1 = cross(p3, p4, p1);
  const d2 = cross(p3, p4, p2);
  const d3 = cross(p1, p2, p3);
  const d4 = cross(p1, p2, p4);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
  // Collinear: two pieces laid exactly on each other share whole edges.
  return (
    (d1 === 0 && onSegment(p3, p4, p1)) ||
    (d2 === 0 && onSegment(p3, p4, p2)) ||
    (d3 === 0 && onSegment(p1, p2, p3)) ||
    (d4 === 0 && onSegment(p1, p2, p4))
  );
}

/** Whether `point` is inside the polygon, by the even-odd rule. */
function contains(edges: readonly Edge[], point: Point): boolean {
  let inside = false;
  for (const [a, b] of edges) {
    if (a.y > point.y !== b.y > point.y && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}
