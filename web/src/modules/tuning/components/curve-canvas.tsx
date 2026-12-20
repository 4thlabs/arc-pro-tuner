import { type PointerEvent, useEffect, useRef, useState } from "react";
import { PROFILE_LENGTH } from "#libs/powerbase";

// Inner padding (canvas pixels) and colors.
const GRAPH = { pad: 24, grid: "#22272d", reference: "#3a414a", label: "#6b737d", cap: "rgba(255, 255, 255, .04)" };
const WIDTH = 600;
const HEIGHT = 300;

type CurveCanvasProps = {
  values: readonly number[];
  /** The power cap, in percent: what the powerbase cuts off is shaded. */
  power: number;
  color: string;
  /** The live trigger notch, or null without a controller. */
  trigger: number | null;
  /** A curve drawn with a finger or the mouse, once the pointer is up: resolves to whether it was written. */
  onDraw: (values: number[]) => Promise<boolean>;
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** The throttle curve: trigger notch to output. It can be drawn on. */
export function CurveCanvas({ values, power, color, trigger, onDraw }: CurveCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // The curve being drawn, then kept until the storage gives it back (or could not write it): the old one must not
  // flash, and a stroke drawn meanwhile adds to it.
  const [draft, setDraft] = useState<number[] | null>(null);
  const drawing = useRef(false);
  const last = useRef<{ i: number; v: number } | null>(null);
  const shown = draft ?? values;

  useEffect(() => {
    if (draft && !drawing.current && draft.every((v, i) => v === values[i])) setDraft(null);
  }, [draft, values]);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (ctx) drawCurve(ctx, shown, power, color, trigger);
  }, [shown, power, color, trigger]);

  // Pointer position to (notch, value), in canvas pixels so the padding matches drawCurve.
  const pointAt = (event: PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const { pad } = GRAPH;
    const cx = ((event.clientX - rect.left) * WIDTH) / rect.width;
    const cy = ((event.clientY - rect.top) * HEIGHT) / rect.height;
    const i = Math.round(((cx - pad) / (WIDTH - 2 * pad)) * (PROFILE_LENGTH - 1));
    const v = Math.round(((HEIGHT - pad - cy) / (HEIGHT - 2 * pad)) * 255);
    return { i: clamp(i, 0, PROFILE_LENGTH - 1), v: clamp(v, 0, 255) };
  };

  const paint = (event: PointerEvent<HTMLCanvasElement>, base: readonly number[]) => {
    const point = pointAt(event);
    const from = last.current ?? point;
    const next = [...base];
    const steps = Math.max(1, Math.abs(point.i - from.i));
    for (let s = 0; s <= steps; s++) {
      const i = Math.round(from.i + ((point.i - from.i) * s) / steps);
      next[i] = Math.round(from.v + ((point.v - from.v) * s) / steps);
    }
    last.current = point;
    setDraft(next);
  };

  return (
    <canvas
      ref={canvasRef}
      width={WIDTH}
      height={HEIGHT}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        drawing.current = true;
        last.current = null;
        paint(event, draft ?? values);
      }}
      onPointerMove={(event) => {
        if (draft && event.currentTarget.hasPointerCapture(event.pointerId)) paint(event, draft);
      }}
      onPointerUp={() => {
        drawing.current = false;
        last.current = null;
        if (!draft) return;
        // Nothing changed: nothing to write, nor to wait for.
        if (draft.every((v, i) => v === values[i])) {
          setDraft(null);
          return;
        }
        // If it could not be written, the kept curve shows again.
        const drawn = draft;
        void onDraw(drawn).then((written) => {
          if (!written) setDraft((current) => (current === drawn ? null : current));
        });
      }}
    />
  );
}

function drawCurve(
  ctx: CanvasRenderingContext2D,
  values: readonly number[],
  power: number,
  color: string,
  trigger: number | null,
) {
  const { pad } = GRAPH;
  const w = WIDTH;
  const h = HEIGHT;
  const x = (i: number) => pad + ((w - 2 * pad) * i) / (PROFILE_LENGTH - 1);
  const y = (v: number) => h - pad - ((h - 2 * pad) * v) / 255;
  const line = (x1: number, y1: number, x2: number, y2: number) => {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  };

  ctx.clearRect(0, 0, w, h);

  ctx.strokeStyle = GRAPH.grid;
  ctx.lineWidth = 1;
  for (let k = 0; k <= 4; k++) {
    const gx = pad + ((w - 2 * pad) * k) / 4;
    const gy = pad + ((h - 2 * pad) * k) / 4;
    line(pad, gy, w - pad, gy);
    line(gx, pad, gx, h - pad);
  }

  // Factory linear profile, for reference.
  ctx.setLineDash([6, 6]);
  ctx.strokeStyle = GRAPH.reference;
  line(x(0), y(3), x(PROFILE_LENGTH - 1), y(255));
  ctx.setLineDash([]);

  // The powerbase caps the curve with the power setting: shade what is cut off.
  const cap = y((power / 100) * 255);
  ctx.fillStyle = GRAPH.cap;
  ctx.fillRect(pad, pad, w - 2 * pad, cap - pad);

  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.beginPath();
  values.forEach((v, i) => (i ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v))));
  ctx.stroke();

  if (trigger !== null) {
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(x(trigger), y(values[trigger] ?? 0), 7, 0, 2 * Math.PI);
    ctx.fill();
  }

  ctx.fillStyle = GRAPH.label;
  ctx.font = "20px system-ui";
  ctx.fillText("trigger →", w - pad - 110, h - 4);
  ctx.save();
  ctx.translate(16, pad + 70);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText("output", 0, 0);
  ctx.restore();
}
