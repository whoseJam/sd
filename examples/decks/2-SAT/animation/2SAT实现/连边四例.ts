import * as sd from "@/sd";

// 4 implication cases on the same 4-node frame, one edge revealed per pause.
// Layout: Y_i (TL), N_i (TR), Y_j (BL), N_j (BR).
// case1 Y_iY_j: Y_i -> Y_j   (left vertical, straight)
// case2 Y_iN_j: Y_i -> N_j   (TL -> BR diagonal, curves upward to dodge case3)
// case3 N_iY_j: N_i -> Y_j   (TR -> BL diagonal, curves downward to dodge case2)
// case4 N_iN_j: N_i -> N_j   (right vertical, straight)

const svg = sd.svg();
const C = sd.color();
const E = sd.easing();

// STYLE.md §1 palette.
const NEUTRAL = C.darkButtonGrey as sd.SDColor;
const FOCUS_STROKE = C.blue as sd.SDColor;
const FOCUS_TINT = "#cfe3f5" as unknown as sd.SDColor;
const IDLE_FILL = C.white as sd.SDColor;

// Geometry.
const R = 22;
const FS_LABEL = 18;
const HEAD_SIZE = 7;
// Strict 2x2 rectangle (STYLE.md §7.1): nodes at (±HX, ±HY).
const HX = 110;
const HY = 55;

// Stroke widths.
const SW_NODE_IDLE = 1.4;
const SW_NODE_FOCUS = 2.2;
const SW_EDGE_DIM = 1.2;
const SW_EDGE_FOCUS = 2;

// Durations.
const DUR_NODE_FADE = 360;
const DUR_EDGE_FADE = 460;
const DUR_PAINT = 220;

interface NodeSpec {
  id: number;
  cx: number;
  cy: number;
  label: string;
}

const nodes: NodeSpec[] = [
  { id: 1, cx: -HX, cy: HY, label: "Y_i" }, // top-left (math-y up)
  { id: 2, cx: HX, cy: HY, label: "N_i" }, // top-right
  { id: 3, cx: -HX, cy: -HY, label: "Y_j" }, // bottom-left
  { id: 4, cx: HX, cy: -HY, label: "N_j" }, // bottom-right
];

const byId = new Map<number, NodeSpec>();
for (const n of nodes) byId.set(n.id, n);

const circles = new Map<number, sd.Circle>();
const labels = new Map<number, sd.Math>();
for (const n of nodes) {
  circles.set(
    n.id,
    new sd.Circle({
      targetNode: svg,
      cx: n.cx,
      cy: n.cy,
      r: R,
      fill: IDLE_FILL,
      stroke: NEUTRAL,
      strokeWidth: SW_NODE_IDLE,
      opacity: 0,
    }),
  );
  labels.set(
    n.id,
    new sd.Math({
      targetNode: svg,
      text: n.label,
      cx: n.cx,
      cy: n.cy,
      fontSize: FS_LABEL,
      fill: NEUTRAL,
      opacity: 0,
    }),
  );
}

interface EdgeSpec {
  from: number;
  to: number;
  // If undefined, draw straight. Else cubic Bezier control offset perpendicular to chord midpoint.
  curve?: number;
}

// case order matches reveal fragments
const cases: EdgeSpec[] = [
  { from: 1, to: 3 }, // Y_i -> Y_j, straight (left side)
  { from: 1, to: 4, curve: 38 }, // Y_i -> N_j, bow upward
  { from: 2, to: 3, curve: -38 }, // N_i -> Y_j, bow downward
  { from: 2, to: 4 }, // N_i -> N_j, straight (right side)
];

interface EdgeArt {
  line: sd.Path;
  head: sd.Path;
}

function buildEdge(spec: EdgeSpec): EdgeArt {
  const a = byId.get(spec.from)!;
  const b = byId.get(spec.to)!;
  const dx = b.cx - a.cx;
  const dy = b.cy - a.cy;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  // endpoints on the node BORDER
  const x1 = a.cx + ux * R;
  const y1 = a.cy + uy * R;
  const x2 = b.cx - ux * R;
  const y2 = b.cy - uy * R;
  // tangent direction at endpoints (for arrowhead direction).
  let tdx = x2 - x1;
  let tdy = y2 - y1;
  let d: string;
  if (spec.curve === undefined || spec.curve === 0) {
    d = `M ${x1} ${y1} L ${x2} ${y2}`;
  } else {
    // perpendicular to chord (math-y axis: +y up). Pick a sign so positive curve = "bow upward in screen".
    // In screen space, screen-y = -math-y, so "upward" means +math-y. Perp to (ux, uy) = (-uy, ux).
    const px = -uy;
    const py = ux;
    const mx = (x1 + x2) / 2 + px * spec.curve;
    const my = (y1 + y2) / 2 + py * spec.curve;
    // cubic with two control points roughly at 1/3 and 2/3 along + perpendicular offset
    const c1x = x1 + (mx - x1) * 0.6;
    const c1y = y1 + (my - y1) * 0.6;
    const c2x = x2 + (mx - x2) * 0.6;
    const c2y = y2 + (my - y2) * 0.6;
    d = `M ${x1} ${y1} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${x2} ${y2}`;
    // recompute tangent at endpoint for arrowhead direction (approx using c2 -> end)
    tdx = x2 - c2x;
    tdy = y2 - c2y;
  }
  const line = new sd.Path({
    targetNode: svg,
    d,
    stroke: NEUTRAL,
    strokeWidth: 1.6,
    fill: "none",
    opacity: 0,
  });
  const tlen = Math.hypot(tdx, tdy) || 1;
  const tx = tdx / tlen;
  const ty = tdy / tlen;
  const perpX = -ty;
  const perpY = tx;
  const h1x = x2 - tx * HEAD_SIZE + perpX * (HEAD_SIZE / 2);
  const h1y = y2 - ty * HEAD_SIZE + perpY * (HEAD_SIZE / 2);
  const h2x = x2 - tx * HEAD_SIZE - perpX * (HEAD_SIZE / 2);
  const h2y = y2 - ty * HEAD_SIZE - perpY * (HEAD_SIZE / 2);
  const head = new sd.Path({
    targetNode: svg,
    d: `M ${x2} ${y2} L ${h1x} ${h1y} L ${h2x} ${h2y} Z`,
    stroke: NEUTRAL,
    strokeWidth: 1,
    fill: NEUTRAL,
    opacity: 0,
  });
  return { line, head };
}

const edgeArts: EdgeArt[] = cases.map(buildEdge);

interface NodePaint {
  stroke: sd.SDColor;
  fill: sd.SDColor;
  strokeWidth: number;
}
const NODE_FOCUS: NodePaint = {
  stroke: FOCUS_STROKE,
  fill: FOCUS_TINT,
  strokeWidth: SW_NODE_FOCUS,
};
const NODE_IDLE: NodePaint = {
  stroke: NEUTRAL,
  fill: IDLE_FILL,
  strokeWidth: SW_NODE_IDLE,
};

function paintNode(id: number, p: NodePaint, delay: number) {
  circles
    .get(id)!
    .startAnimate({ delay, duration: DUR_PAINT, easing: E.easeOut })
    .setFill(p.fill)
    .setStroke(p.stroke)
    .setStrokeWidth(p.strokeWidth)
    .endAnimate();
}

interface EdgePaint {
  color: sd.SDColor;
  strokeWidth: number;
  opacity?: number;
}
const EDGE_FOCUS: EdgePaint = {
  color: FOCUS_STROKE,
  strokeWidth: SW_EDGE_FOCUS,
  opacity: 1,
};
const EDGE_DIM: EdgePaint = {
  color: NEUTRAL,
  strokeWidth: SW_EDGE_DIM,
};

function paintEdge(art: EdgeArt, p: EdgePaint, delay: number, dur: number) {
  const lineAnim = art.line
    .startAnimate({ delay, duration: dur, easing: E.easeOut })
    .setStroke(p.color)
    .setStrokeWidth(p.strokeWidth);
  if (p.opacity !== undefined) lineAnim.setOpacity(p.opacity);
  lineAnim.endAnimate();
  const headAnim = art.head
    .startAnimate({ delay, duration: dur, easing: E.easeOut })
    .setFill(p.color)
    .setStroke(p.color);
  if (p.opacity !== undefined) headAnim.setOpacity(p.opacity);
  headAnim.endAnimate();
}

sd.main(async () => {
  // setup: fade in nodes. STYLE.md §6.1: node enter fade ≥ 320ms.
  const stagger = 40;
  nodes.forEach((n, i) => {
    const d = i * stagger;
    circles
      .get(n.id)!
      .startAnimate({ delay: d, duration: DUR_NODE_FADE, easing: E.easeOut })
      .setOpacity(1)
      .endAnimate();
    labels
      .get(n.id)!
      .startAnimate({ delay: d, duration: DUR_NODE_FADE, easing: E.easeOut })
      .setOpacity(1)
      .endAnimate();
  });
  await sd.pause();

  // 4 cases, each pause: highlight active pair + reveal active edge,
  // dim the previously-highlighted pair so only the current case pops.
  for (let i = 0; i < cases.length; i++) {
    if (i > 0) {
      const prev = cases[i - 1];
      for (const id of [prev.from, prev.to]) paintNode(id, NODE_IDLE, 0);
      paintEdge(edgeArts[i - 1], EDGE_DIM, 0, DUR_PAINT);
    }
    const cur = cases[i];
    for (const id of [cur.from, cur.to]) paintNode(id, NODE_FOCUS, 0);
    paintEdge(edgeArts[i], EDGE_FOCUS, 0, DUR_EDGE_FADE);
    await sd.pause();
  }
});
