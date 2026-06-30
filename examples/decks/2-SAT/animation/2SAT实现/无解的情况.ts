import * as sd from "@/sd";

// Y_i ↔ N_i SCC: Y_i -> ... -> N_i -> ... -> Y_i. Two ellipses stand in for
// the implication chain that closes the cycle.
const svg = sd.svg();
const C = sd.color();
const E = sd.easing();

// STYLE.md §1 palette.
const NEUTRAL = C.darkButtonGrey as sd.SDColor;
const IDLE_FILL = C.white as sd.SDColor;

// Geometry.
const R = 24;
const FS_LABEL = 16;
const FS_ELLIPSIS = 16;
const HEAD_SIZE = 6;
const SW_NODE = 1.4;
const SW_EDGE = 1.2;
// Diamond layout (STYLE.md §7.1): Y/N on vertical axis, ellipsis chains on horizontal.
const VY = 50;
const HX = 110;

// Durations.
const STAGGER = 24;
const DUR_FADE = 460;

interface Pt {
  cx: number;
  cy: number;
}

const Y: Pt = { cx: 0, cy: VY };
const N: Pt = { cx: 0, cy: -VY };
const L: Pt = { cx: -HX, cy: 0 };
const Rt: Pt = { cx: HX, cy: 0 };

function circle(p: Pt) {
  return new sd.Circle({
    targetNode: svg,
    cx: p.cx,
    cy: p.cy,
    r: R,
    fill: IDLE_FILL,
    stroke: NEUTRAL,
    strokeWidth: SW_NODE,
    opacity: 0,
  });
}

function mathLabel(text: string, p: Pt) {
  return new sd.Math({
    targetNode: svg,
    text,
    cx: p.cx,
    cy: p.cy,
    fontSize: FS_LABEL,
    fill: NEUTRAL,
    opacity: 0,
  });
}

function ellipsis(p: Pt) {
  return new sd.Text({
    targetNode: svg,
    text: "...",
    cx: p.cx,
    cy: p.cy,
    fontSize: FS_ELLIPSIS,
    fill: NEUTRAL,
    opacity: 0,
  });
}

// Endpoint-on-border arrow per STYLE.md §4.2 + filled head per §4.3.
function arrow(a: Pt, b: Pt): [sd.Path, sd.Path] {
  const dx = b.cx - a.cx;
  const dy = b.cy - a.cy;
  const dist = Math.hypot(dx, dy) || 1;
  const ux = dx / dist;
  const uy = dy / dist;
  const ax = a.cx + ux * R;
  const ay = a.cy + uy * R;
  const bx = b.cx - ux * R;
  const by = b.cy - uy * R;
  const line = new sd.Path({
    targetNode: svg,
    d: `M ${ax} ${ay} L ${bx} ${by}`,
    stroke: NEUTRAL,
    strokeWidth: SW_EDGE,
    fill: "none",
    opacity: 0,
  });
  const px = -uy;
  const py = ux;
  const h1x = bx - ux * HEAD_SIZE + px * (HEAD_SIZE / 2);
  const h1y = by - uy * HEAD_SIZE + py * (HEAD_SIZE / 2);
  const h2x = bx - ux * HEAD_SIZE - px * (HEAD_SIZE / 2);
  const h2y = by - uy * HEAD_SIZE - py * (HEAD_SIZE / 2);
  const head = new sd.Path({
    targetNode: svg,
    d: `M ${bx} ${by} L ${h1x} ${h1y} L ${h2x} ${h2y} Z`,
    stroke: NEUTRAL,
    strokeWidth: 1,
    fill: NEUTRAL,
    opacity: 0,
  });
  return [line, head];
}

const nodes: sd.SDNode[] = [
  circle(Y),
  circle(N),
  mathLabel("Y_i", Y),
  mathLabel("N_i", N),
  ellipsis(L),
  ellipsis(Rt),
];

// Cycle Y -> L -> N -> R -> Y illustrates Y_i ⇌ N_i SCC.
const cycle: Array<[Pt, Pt]> = [
  [Y, L],
  [L, N],
  [N, Rt],
  [Rt, Y],
];
const edges: sd.SDNode[] = cycle.flatMap(([a, b]) => arrow(a, b));

sd.main(async () => {
  const all = [...nodes, ...edges];
  // STYLE.md §6.1: mixed nodes+edges, take the edge minimum ≥ 400ms.
  all.forEach((el, i) => {
    el.startAnimate({
      delay: i * STAGGER,
      duration: DUR_FADE,
      easing: E.easeOut,
    })
      .setOpacity(1)
      .endAnimate();
  });
  await sd.pause();
});
