import * as sd from "@/sd";

const svg = sd.svg();
const C = sd.color();
const E = sd.easing();

// Two-node u --- v sketch. Per STYLE.md §4.3 the input edge is UNDIRECTED
// (Riddle's graph), so no arrowhead. The implication arrows F_u -> T_v and
// F_v -> T_u live in the ppt.html <ul> as text, not in this sketch.
const NEUTRAL = C.darkButtonGrey;
const HALF_GAP = 60;
const NODE_R = 22;
const FONT_SIZE = 16;
const NODE_DUR = 360;
const EDGE_DUR = 460;

const positions: Array<{ cx: number; label: string }> = [
  { cx: -HALF_GAP, label: "u" },
  { cx: HALF_GAP, label: "v" },
];

const circles = positions.map(
  (p) =>
    new sd.Circle({
      targetNode: svg,
      cx: p.cx,
      cy: 0,
      r: NODE_R,
      fill: C.white,
      stroke: NEUTRAL,
      strokeWidth: 1.4,
      opacity: 0,
    }),
);
const labels = positions.map(
  (p) =>
    new sd.Math({
      targetNode: svg,
      text: p.label,
      cx: p.cx,
      cy: 0,
      fontSize: FONT_SIZE,
      fill: NEUTRAL,
      opacity: 0,
    }),
);

// Edge endpoints sit on the node borders per STYLE.md §4.2.
const edge = new sd.Path({
  targetNode: svg,
  d: `M ${-HALF_GAP + NODE_R} 0 L ${HALF_GAP - NODE_R} 0`,
  stroke: NEUTRAL,
  strokeWidth: 1.2,
  fill: "none",
  opacity: 0,
});

sd.main(async () => {
  for (const c of circles) {
    c.startAnimate({ duration: NODE_DUR, easing: E.easeOut })
      .setOpacity(1)
      .endAnimate();
  }
  for (const l of labels) {
    l.startAnimate({ duration: NODE_DUR, easing: E.easeOut })
      .setOpacity(1)
      .endAnimate();
  }
  edge
    .startAnimate({ delay: 120, duration: EDGE_DUR, easing: E.easeOut })
    .setOpacity(1)
    .endAnimate();
  await sd.pause();
});
