import * as sd from "@/sd";

import { Dag } from "../common/dag";

const svg = sd.svg();
const C = sd.color();
const E = sd.easing();

// STYLE.md §1 palette.
const NEUTRAL = C.darkButtonGrey as sd.SDColor;
const CONCLUSION = C.darkOrange as sd.SDColor;

// Geometry.
const BLOB_R = 42;
const TAG_GAP = 8; // pixels of clearance between blob border and bel-label left edge
const TAG_FS = 13;
const DOT_R = 5;
const TINY_INNER_RATIO = 0.55;
const TINY_NODE_COUNT = 4;
const SW_TINY_EDGE = 0.8;

// Durations.
const DUR_TINY_FADE = 460;
const DUR_TAG_FADE = 360;
const STAGGER_TINY = 10;
const STAGGER_TAG = 120;

interface SccBlob {
  id: number;
  cx: number;
  cy: number;
  bel: number;
}

const blobs: SccBlob[] = [
  { id: 1, cx: 0, cy: 100, bel: 4 },
  { id: 2, cx: -220, cy: 0, bel: 3 },
  { id: 3, cx: 220, cy: 0, bel: 2 },
  { id: 4, cx: 0, cy: -100, bel: 1 },
];

const edges: Array<[number, number]> = [
  [1, 2],
  [2, 3],
  [2, 4],
  [3, 4],
];

const dag = new Dag({
  targetNode: svg,
  nodes: blobs.map((b) => ({ id: b.id, cx: b.cx, cy: b.cy, label: "" })),
  edges,
  radius: BLOB_R,
});

function makeTinyCycle(cx: number, cy: number, count: number) {
  const innerR = BLOB_R * TINY_INNER_RATIO;
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < count; i++) {
    const ang = -Math.PI / 2 + (i / count) * 2 * Math.PI;
    pts.push({
      x: cx + innerR * Math.cos(ang),
      y: cy + innerR * Math.sin(ang),
    });
  }
  const elems: sd.SDNode[] = [];
  for (const p of pts) {
    elems.push(
      new sd.Circle({
        targetNode: svg,
        cx: p.x,
        cy: p.y,
        r: DOT_R,
        fill: NEUTRAL,
        stroke: NEUTRAL,
        strokeWidth: 0,
        opacity: 0,
      }),
    );
  }
  for (let i = 0; i < count; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % count];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy) || 1;
    const ux = dx / dist;
    const uy = dy / dist;
    const ax = a.x + ux * DOT_R;
    const ay = a.y + uy * DOT_R;
    const bx = b.x - ux * DOT_R;
    const by = b.y - uy * DOT_R;
    elems.push(
      new sd.Path({
        targetNode: svg,
        d: `M ${ax} ${ay} L ${bx} ${by}`,
        stroke: NEUTRAL,
        strokeWidth: SW_TINY_EDGE,
        fill: "none",
        opacity: 0,
      }),
    );
  }
  return elems;
}

const tinies: sd.SDNode[] = [];
for (const b of blobs)
  tinies.push(...makeTinyCycle(b.cx, b.cy, TINY_NODE_COUNT));

// bel labels positioned outside each blob, hand-picked per node to avoid the diamond's edges.
// dag.setTag clips short labels behind the blob border; we place each label explicitly instead.
// Left/right blobs: label sits outside the blob on the away-from-center side, lifted UP off the
// horizontal edge that runs along y=0. Top/bottom blobs: label sits above/below the blob.
const TAG_POS: Record<number, { dx: number; dy: number }> = {
  1: { dx: 0, dy: BLOB_R + TAG_GAP + 6 }, // top blob -> label above
  2: { dx: -(BLOB_R + TAG_GAP + 18), dy: -16 }, // left blob -> label to left, lifted above edge
  3: { dx: BLOB_R + TAG_GAP + 18, dy: -16 }, // right blob -> label to right, lifted above edge
  4: { dx: 0, dy: -(BLOB_R + TAG_GAP + 6) }, // bottom blob -> label below
};

const belLabels = new Map<number, sd.Math>();
for (const b of blobs) {
  const off = TAG_POS[b.id];
  belLabels.set(
    b.id,
    new sd.Math({
      targetNode: svg,
      text: `bel=${b.bel}`,
      cx: b.cx + off.dx,
      cy: b.cy + off.dy,
      fontSize: TAG_FS,
      fill: CONCLUSION,
      opacity: 0,
    }),
  );
}

sd.main(async () => {
  dag.fadeIn({ delay: 0 });
  // STYLE.md §6.1: tiny-cycle paths are edge-like, enter ≥ 400ms.
  tinies.forEach((el, i) => {
    el.startAnimate({
      delay: 100 + i * STAGGER_TINY,
      duration: DUR_TINY_FADE,
      easing: E.easeOut,
    })
      .setOpacity(1)
      .endAnimate();
  });
  await sd.pause();
  // Reveal bel tags in path-end -> path-start order (smallest bel first) since
  // that is the conclusion the prose makes: "bel 小的位于有向路径末端".
  const byBelAsc = [...blobs].sort((a, b) => a.bel - b.bel);
  byBelAsc.forEach((b, idx) => {
    belLabels
      .get(b.id)!
      .startAnimate({
        delay: idx * STAGGER_TAG,
        duration: DUR_TAG_FADE,
        easing: E.easeOut,
      })
      .setOpacity(1)
      .endAnimate();
  });
  await sd.pause();
});
