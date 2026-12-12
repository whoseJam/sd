import { beforeEach, describe, expect, it, vi } from "vitest";

import type * as AnimateModule from "@/animate/animate";

// Contract: every <path> the morph emits must end up with a fill set, or it inherits SVG default
// (black) and the fading char renders black regardless of the Text's fill.

const pushedActions: Array<{
  key: string;
  entity: object;
  from: unknown;
  to: unknown;
}> = [];
const createdPaths: Array<{ attrs: Map<string, unknown> }> = [];
const createdGroups: Array<{ attrs: Map<string, unknown> }> = [];

vi.mock("@/animate/animate", async () => {
  const actual =
    await vi.importActual<typeof AnimateModule>("@/animate/animate");
  return {
    ...actual,
    pushAction: (opts: {
      key: string;
      entity: object;
      from: unknown;
      to: unknown;
    }) => pushedActions.push(opts),
    Animate: {
      ...actual.Animate,
      getAttribute: vi.fn(),
    },
  };
});

vi.mock("@/node/text/text-engine/path", () => ({
  getPaths: vi.fn(),
}));

vi.mock("@/renderer/render-node", () => ({
  RenderNode: {
    createRenderNodeWithTime: () => {
      const group = {
        attrs: new Map<string, unknown>(),
        setAttribute(k: string, v: unknown) {
          group.attrs.set(k, v);
        },
        __animate: () => ({ remove: () => {} }),
      };
      createdGroups.push(group);
      return group;
    },
    createRenderNodeWithoutAction: () => {
      const node = {
        attrs: new Map<string, unknown>(),
        setAttribute(k: string, v: unknown) {
          node.attrs.set(k, v);
        },
      };
      createdPaths.push(node);
      return node;
    },
  },
}));

import { Animate } from "@/animate/animate";
import { getPaths } from "@/node/text/text-engine/path";
import { transformPostProcess } from "@/node/text/text-engine/transform";

function subtext(positions: number[]) {
  return { iterate: (cb: (p: number) => void) => positions.forEach(cb) };
}

function pathView(d: string) {
  return { d, transform: { toString: () => "matrix(1,0,0,1,0,0)" } };
}

function styleEntry(fill: string, stroke: string) {
  return {
    styleAt: () => ({ fill, stroke, strokeWidth: 1, strokeDashArray: [] }),
  };
}

function mockAttrs(
  sourceStyles: unknown,
  targetStyles: unknown,
  opacityL = 1,
  opacityR = 1,
) {
  vi.mocked(Animate.getAttribute).mockImplementation(
    (_e: unknown, key: string, t: number, fallback?: unknown) => {
      if (key === "subtextStyles") return t === 0 ? sourceStyles : targetStyles;
      if (key === "opacity") return t === 0 ? opacityL : opacityR;
      return fallback;
    },
  );
}

function invokeMorph(
  l: number,
  r: number,
  sourceSubs: ReturnType<typeof subtext>[],
  targetSubs: ReturnType<typeof subtext>[],
  textOpacity = 1,
) {
  const text = {
    getOpacity: () => textOpacity,
    getRootRenderNode: () => undefined,
  };
  const fn = transformPostProcess(text as never, {} as never);
  fn.call(
    { timingFunction: () => 0 } as never,
    l,
    r,
    sourceSubs as never,
    targetSubs as never,
  );
}

function fillOn(node: { attrs: Map<string, unknown> } | undefined): unknown {
  if (!node) return undefined;
  if (node.attrs.has("fill")) return node.attrs.get("fill");
  const action = pushedActions.find(
    (a) => a.entity === node && a.key === "fill",
  );
  return action?.to ?? action?.from;
}

beforeEach(() => {
  pushedActions.length = 0;
  createdPaths.length = 0;
  createdGroups.length = 0;
  vi.mocked(getPaths).mockReset();
  vi.mocked(Animate.getAttribute).mockReset();
});

describe("transformPostProcess", () => {
  it("matched chars seed initial fill attr AND push fill action", () => {
    vi.mocked(getPaths)
      .mockReturnValueOnce([pathView("M0,0L10,0")] as never)
      .mockReturnValueOnce([pathView("M0,0L10,5")] as never);
    mockAttrs([styleEntry("#ff0000", "none")], [styleEntry("#00ff00", "none")]);

    invokeMorph(0, 1, [subtext([0])], [subtext([0])]);

    expect(createdPaths).toHaveLength(1);
    const path = createdPaths[0];
    expect(path.attrs.get("fill")).toBe("#ff0000");
    const action = pushedActions.find(
      (a) => a.entity === path && a.key === "fill",
    );
    expect(action).toBeDefined();
    expect(action!.from).toBe("#ff0000");
    expect(action!.to).toBe("#00ff00");
  });

  it("fade-in (sourceIndex undefined) carries target's fill, not SVG default", () => {
    vi.mocked(getPaths)
      .mockReturnValueOnce([] as never)
      .mockReturnValueOnce([pathView("M0,0L10,0")] as never);
    mockAttrs([], [styleEntry("#ff0000", "none")]);

    invokeMorph(0, 1, [subtext([])], [subtext([0])]);

    expect(createdPaths).toHaveLength(1);
    expect(fillOn(createdPaths[0])).toBe("#ff0000");
  });

  it("fade-out (targetIndex undefined) carries source's fill, not SVG default", () => {
    vi.mocked(getPaths)
      .mockReturnValueOnce([pathView("M0,0L10,0")] as never)
      .mockReturnValueOnce([] as never);
    mockAttrs([styleEntry("#00ff00", "none")], []);

    invokeMorph(0, 1, [subtext([0])], [subtext([])]);

    expect(createdPaths).toHaveLength(1);
    expect(fillOn(createdPaths[0])).toBe("#00ff00");
  });

  it("source-path undefined (whitespace glyph) → fade-in path carries target fill", () => {
    vi.mocked(getPaths)
      .mockReturnValueOnce([undefined] as never)
      .mockReturnValueOnce([pathView("M0,0L10,0")] as never);
    mockAttrs([styleEntry("#0000ff", "none")], [styleEntry("#0000ff", "none")]);

    invokeMorph(0, 1, [subtext([0])], [subtext([0])]);

    expect(createdPaths).toHaveLength(1);
    expect(fillOn(createdPaths[0])).toBe("#0000ff");
  });

  it("morph group mirrors Text's opacity (seeded + animated when text fades)", () => {
    vi.mocked(getPaths)
      .mockReturnValueOnce([pathView("M0,0L10,0")] as never)
      .mockReturnValueOnce([pathView("M0,0L10,5")] as never);
    mockAttrs(
      [styleEntry("#ff0000", "none")],
      [styleEntry("#ff0000", "none")],
      0.2,
      0.8,
    );

    invokeMorph(0, 1, [subtext([0])], [subtext([0])]);

    expect(createdGroups).toHaveLength(1);
    expect(createdGroups[0].attrs.get("opacity")).toBe(0.2);
    const opAction = pushedActions.find(
      (a) => a.entity === createdGroups[0] && a.key === "opacity",
    );
    expect(opAction).toBeDefined();
    expect(opAction!.from).toBe(0.2);
    expect(opAction!.to).toBe(0.8);
  });

  it("morph group seeds opacity but skips action when text opacity is static", () => {
    vi.mocked(getPaths)
      .mockReturnValueOnce([pathView("M0,0L10,0")] as never)
      .mockReturnValueOnce([pathView("M0,0L10,5")] as never);
    mockAttrs(
      [styleEntry("#ff0000", "none")],
      [styleEntry("#ff0000", "none")],
      0.5,
      0.5,
    );

    invokeMorph(0, 1, [subtext([0])], [subtext([0])]);

    expect(createdGroups[0].attrs.get("opacity")).toBe(0.5);
    const opAction = pushedActions.find(
      (a) => a.entity === createdGroups[0] && a.key === "opacity",
    );
    expect(opAction).toBeUndefined();
  });

  it("target-path undefined (whitespace glyph) → fade-out path carries source fill", () => {
    vi.mocked(getPaths)
      .mockReturnValueOnce([pathView("M0,0L10,0")] as never)
      .mockReturnValueOnce([undefined] as never);
    mockAttrs([styleEntry("#abcdef", "none")], [styleEntry("#abcdef", "none")]);

    invokeMorph(0, 1, [subtext([0])], [subtext([0])]);

    expect(createdPaths).toHaveLength(1);
    expect(fillOn(createdPaths[0])).toBe("#abcdef");
  });
});

it.each(["enter", "exit"])(
  "preserves the %s glyph transform on a fade-only path",
  (direction) => {
    const glyph = {
      d: "M 0 0 L 1000 1000",
      transform: new DOMMatrix([0.02, 0, 0, -0.02, 100, 50]),
    };
    const entering = direction === "enter";
    vi.mocked(getPaths)
      .mockReturnValueOnce((entering ? [] : [glyph]) as never)
      .mockReturnValueOnce((entering ? [glyph] : []) as never);
    const styles = [styleEntry("#ff0000", "none")];
    mockAttrs(entering ? [] : styles, entering ? styles : []);
    invokeMorph(
      0,
      1,
      [subtext(entering ? [] : [0])],
      [subtext(entering ? [0] : [])],
    );
    expect(createdPaths).toHaveLength(1);
    expect(createdPaths[0].attrs.get("transform")).toBe(glyph.transform);
    expect(
      pushedActions.find((action) => action.key === "opacity"),
    ).toMatchObject({ from: entering ? 0 : 1, to: entering ? 1 : 0 });
  },
);

it("inherits opacity from an owned presentation layer without multiplying it twice", () => {
  vi.mocked(getPaths)
    .mockReturnValueOnce([pathView("M0,0L10,0")] as never)
    .mockReturnValueOnce([pathView("M0,0L10,5")] as never);
  mockAttrs(
    [styleEntry("#ff0000", "none")],
    [styleEntry("#ff0000", "none")],
    0.2,
    0.8,
  );
  const layer = {};
  const text = { getOpacity: () => 0.8, getRootRenderNode: () => layer };
  transformPostProcess(text as never, layer as never).call(
    { timingFunction: () => 0 } as never,
    0,
    1,
    [subtext([0])] as never,
    [subtext([0])] as never,
  );
  expect(createdGroups[0].attrs.get("opacity")).toBe(1);
  expect(
    pushedActions.some(
      (action) =>
        action.entity === createdGroups[0] && action.key === "opacity",
    ),
  ).toBe(false);
});
