import { type DragEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import {
  boxOf,
  footprintOf,
  LANE_OFFSET,
  type LayoutCheck,
  laneOf,
  type Point,
  type PlacedPiece,
  resolvePieces,
} from "#libs/layout";
import { useLayoutEditor, useLayoutEditorState } from "#modules/layout/hooks/use-layout.ts";

/** The type of a palette piece dragged onto the table: its reference. */
export const PIECE_DRAG_TYPE = "application/x-arc-piece";

type View = { x: number; y: number; width: number; height: number };
type Gesture =
  | { kind: "pan"; from: Point; view: View; scale: number }
  | { kind: "drag"; id: string; offset: Point; moved: boolean };

/** The space around a layout when it is framed, in mm. */
const FRAME_MARGIN = 300;
/** What an empty table shows: 3 m by 1.8 m, around the start. */
const EMPTY_VIEW: View = { x: -1000, y: -900, width: 3000, height: 1800 };
const ZOOM_STEP = 1.25;

/**
 * The layout on the table, in SVG, in mm: a piece is selected by a click, and dragged; a piece from the palette is
 * dropped on it. The background pans, the wheel zooms. It frames the layout when it is created: the page gives it a new
 * `key` when a whole layout comes in.
 */
export function LayoutCanvas({ check }: { check: LayoutCheck }) {
  const editor = useLayoutEditor();
  const pieces = useLayoutEditorState((state) => state.pieces);
  const selected = useLayoutEditorState((state) => state.selected);
  const [view, setView] = useState<View>(() => frame(pieces));
  const svg = useRef<SVGSVGElement>(null);
  const gesture = useRef<Gesture | null>(null);

  const toTable = (clientX: number, clientY: number): Point => {
    const element = svg.current;
    const matrix = element?.getScreenCTM?.();
    if (matrix) {
      const point = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
      return { x: point.x, y: point.y };
    }
    // No screen matrix (a test's DOM): as if the view filled the element.
    const rect = element?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: view.x, y: view.y };
    return {
      x: view.x + ((clientX - rect.left) / rect.width) * view.width,
      y: view.y + ((clientY - rect.top) / rect.height) * view.height,
    };
  };

  const zoom = (factor: number, around: Point = { x: view.x + view.width / 2, y: view.y + view.height / 2 }) =>
    setView((current) => ({
      x: around.x - (around.x - current.x) * factor,
      y: around.y - (around.y - current.y) * factor,
      width: current.width * factor,
      height: current.height * factor,
    }));

  // React's wheel listener is passive: it cannot keep the page from scrolling while the table zooms. Added again when
  // the view changes, which `toTable` reads.
  useEffect(() => {
    const element = svg.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      zoom(Math.exp(event.deltaY * 0.001), toTable(event.clientX, event.clientY));
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  });

  const startPan = (event: PointerEvent<SVGSVGElement>) => {
    if (event.target !== event.currentTarget && !(event.target instanceof SVGRectElement)) return;
    editor.select(null);
    const rect = event.currentTarget.getBoundingClientRect();
    const scale = rect.width > 0 && rect.height > 0 ? Math.max(view.width / rect.width, view.height / rect.height) : 1;
    gesture.current = { kind: "pan", from: { x: event.clientX, y: event.clientY }, view, scale };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const startDrag = (event: PointerEvent<SVGGElement>, piece: PlacedPiece) => {
    event.stopPropagation();
    editor.select(piece.id);
    const point = toTable(event.clientX, event.clientY);
    gesture.current = { kind: "drag", id: piece.id, offset: { x: point.x - piece.x, y: point.y - piece.y }, moved: false };
    svg.current?.setPointerCapture?.(event.pointerId);
  };

  const move = (event: PointerEvent<SVGSVGElement>) => {
    const current = gesture.current;
    if (current?.kind === "pan") {
      const { from, view: start, scale } = current;
      setView({
        ...start,
        x: start.x - (event.clientX - from.x) * scale,
        y: start.y - (event.clientY - from.y) * scale,
      });
    } else if (current?.kind === "drag") {
      const point = toTable(event.clientX, event.clientY);
      current.moved = true;
      editor.moveTo(current.id, { x: point.x - current.offset.x, y: point.y - current.offset.y });
    }
  };

  const end = () => {
    const current = gesture.current;
    gesture.current = null;
    if (current?.kind === "drag" && current.moved) editor.drop(current.id);
  };

  const dragOver = (event: DragEvent<SVGSVGElement>) => {
    if (event.dataTransfer.types.includes(PIECE_DRAG_TYPE)) event.preventDefault();
  };

  const dropPiece = (event: DragEvent<SVGSVGElement>) => {
    const ref = event.dataTransfer.getData(PIECE_DRAG_TYPE);
    if (!ref) return;
    event.preventDefault();
    editor.add(ref, toTable(event.clientX, event.clientY));
  };

  const overlapping = new Set(check.overlapping);
  return (
    <div className="layout-canvas">
      <div className="canvas-tools">
        <button type="button" className="icon" aria-label="Zoom in" title="Zoom in" onClick={() => zoom(1 / ZOOM_STEP)}>
          +
        </button>
        <button type="button" className="icon" aria-label="Zoom out" title="Zoom out" onClick={() => zoom(ZOOM_STEP)}>
          −
        </button>
        <button type="button" onClick={() => setView(frame(pieces))}>
          Fit
        </button>
      </div>
      <svg
        ref={svg}
        role="application"
        aria-label="Layout"
        viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`}
        onPointerDown={startPan}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onDragOver={dragOver}
        onDrop={dropPiece}
      >
        <defs>
          <pattern id="table-grid" width="350" height="350" patternUnits="userSpaceOnUse">
            <path d="M 350 0 L 0 0 0 350" className="grid-line" />
          </pattern>
        </defs>
        <rect x={view.x} y={view.y} width={view.width} height={view.height} fill="url(#table-grid)" />
        {resolvePieces(pieces).map((piece) => (
          <g
            key={piece.id}
            role="button"
            tabIndex={0}
            aria-label={piece.spec.name}
            aria-pressed={piece.id === selected}
            className={pieceClass(piece.spec.kind, piece.id === selected, overlapping.has(piece.id))}
            onPointerDown={(event) => startDrag(event, piece)}
            onFocus={() => editor.select(piece.id)}
          >
            <polygon points={pointsOf(footprintOf(piece))} />
            <polyline className="lane" points={pointsOf(laneOf(piece, LANE_OFFSET))} />
            <polyline className="lane" points={pointsOf(laneOf(piece, -LANE_OFFSET))} />
          </g>
        ))}
        {check.freeEnds.map(({ pieceId, end: which, pose }) => (
          <circle key={`${pieceId}-${which}`} className="free-end" cx={pose.x} cy={pose.y} r={20} />
        ))}
      </svg>
    </div>
  );
}

function pieceClass(kind: string, selected: boolean, overlapping: boolean): string {
  return ["piece", kind, selected ? "selected" : "", overlapping ? "overlapping" : ""].filter(Boolean).join(" ");
}

function pointsOf(points: readonly Point[]): string {
  return points.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
}

/** The view that shows the whole layout, or an empty table. */
function frame(pieces: readonly PlacedPiece[]): View {
  const outline = resolvePieces(pieces).flatMap(footprintOf);
  if (outline.length === 0) return EMPTY_VIEW;
  const box = boxOf(outline);
  return {
    x: box.minX - FRAME_MARGIN,
    y: box.minY - FRAME_MARGIN,
    width: box.maxX - box.minX + 2 * FRAME_MARGIN,
    height: box.maxY - box.minY + 2 * FRAME_MARGIN,
  };
}
