import { describe, expect, it } from "vitest";
import { checkLayout } from "#libs/layout";
import { EventLog } from "#modules/common/api/event-log.ts";
import { LayoutEditor } from "#modules/layout/api/layout-editor.ts";

const OVAL = ["C8435", "C8206", "C8206", "C8206", "C8206", "C8205", "C8206", "C8206", "C8206", "C8206"];

function editorWith(refs: readonly string[] = []) {
  const log = new EventLog();
  const editor = new LayoutEditor(log);
  for (const ref of refs) editor.add(ref);
  return { editor, log };
}

describe("LayoutEditor", () => {
  it("adds each piece after the last one: an oval closes", () => {
    const { editor } = editorWith(OVAL);

    expect(checkLayout(editor.state.pieces)).toMatchObject({ closed: true, valid: true });
    expect(editor.state.selected).toBe(editor.state.pieces.at(-1)?.id);
  });

  it("adds a piece after the selected one", () => {
    const { editor } = editorWith(["C8435", "C8205", "C8205"]);
    editor.select(editor.state.pieces[0]?.id ?? null);

    editor.add("C8207");

    const check = checkLayout(editor.state.pieces);
    expect(check.freeEnds.map((end) => end.pieceId)).toEqual(["p3", "p4"]);
  });

  it("adds a piece dropped near a free end to it, and one dropped far away where it is dropped", () => {
    const { editor } = editorWith(["C8435"]);

    editor.add("C8205", { x: 380, y: 40 });
    editor.add("C8205", { x: 2000, y: 1000 });

    const [, joined, apart] = editor.state.pieces;
    expect(joined).toMatchObject({ x: 350, y: 0, heading: 0 });
    expect(apart).toMatchObject({ x: 2000, y: 1000, heading: 0 });
  });

  it("joins a dragged piece to the free end it is dropped near", () => {
    const { editor } = editorWith(["C8435", "C8205"]);
    const id = editor.state.pieces[1]?.id ?? "";

    editor.moveTo(id, { x: 1000, y: 500 });
    expect(checkLayout(editor.state.pieces).freeEnds).toHaveLength(4);
    editor.moveTo(id, { x: 340, y: 30 });
    editor.drop(id);

    expect(editor.state.pieces[1]).toMatchObject({ x: 350, y: 0, heading: 0 });
  });

  it("turns the selected piece around its middle, flips a curve, and removes it", () => {
    const { editor } = editorWith(["C8205"]);

    editor.rotate(4);
    expect(editor.state.pieces[0]).toMatchObject({ heading: 4, x: 175, y: -175 });

    editor.add("C8206");
    editor.flip();
    expect(editor.state.pieces[1]?.turn).toBe("left");

    editor.remove();
    expect(editor.state.pieces).toHaveLength(1);
    expect(editor.state.selected).toBeNull();
  });

  it("loads a layout without the pieces the catalog does not know, and says so", () => {
    const { editor, log } = editorWith(["C8205"]);
    const before = editor.state.revision;

    editor.load({
      name: "Shared",
      seed: 3,
      pieces: [
        { ref: "C8205", x: 0, y: 0, heading: 0, turn: "right" },
        { ref: "X9999", x: 0, y: 0, heading: 0, turn: "right" },
      ],
    });

    expect(editor.state).toMatchObject({ name: "Shared", seed: 3, selected: null, revision: before + 1 });
    expect(editor.laidPieces()).toEqual([{ ref: "C8205", x: 0, y: 0, heading: 0, turn: "right" }]);
    expect(log.state[0]).toMatchObject({ level: "error", message: "Layout “Shared”: 1 unknown pieces left out" });
  });

  it("generates a layout from a seed, or says why it cannot", () => {
    const { editor, log } = editorWith();
    const options = { pieces: 12, table: { width: 3000, depth: 1800 }, style: "fast" as const, seed: 5 };

    expect(editor.generate({ ...options, inventory: { C8435: 1, C8205: 3, C8206: 8 } })).toBe(true);
    expect(editor.state.seed).toBe(5);
    expect(checkLayout(editor.state.pieces).valid).toBe(true);

    expect(editor.generate({ ...options, inventory: { C8205: 3, C8206: 8 } })).toBe(false);
    expect(log.state[0]).toMatchObject({ level: "error", message: "No layout: add the powerbase to the pieces owned" });
  });

  it("forgets the seed of a generated layout once its pieces change by hand", () => {
    const options = { pieces: 12, table: { width: 3000, depth: 1800 }, style: "fast" as const };
    const inventory = { C8435: 1, C8205: 3, C8206: 8 };
    const changes: ((editor: LayoutEditor) => void)[] = [
      (editor) => editor.add("C8207"),
      (editor) => editor.moveTo(editor.state.selected ?? "", { x: 5000, y: 0 }),
      (editor) => editor.rotate(),
      (editor) => editor.flip(),
      (editor) => editor.remove(),
    ];

    for (const change of changes) {
      const { editor } = editorWith();
      editor.generate({ ...options, inventory, seed: 5 });
      editor.select(editor.state.pieces.find((piece) => piece.ref === "C8206")?.id ?? null);
      expect(editor.state.seed).toBe(5);

      change(editor);

      expect(editor.state.seed).toBeNull();
    }
  });
});
