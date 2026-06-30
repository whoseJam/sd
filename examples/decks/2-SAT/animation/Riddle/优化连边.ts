import * as sd from "@/sd";

import { Dag } from "../common/dag";

const svg = sd.svg();
const C = sd.color();

// STYLE.md §1 palette.
const FOCUS_STROKE = C.blue;
const FOCUS_TINT = "#cfe3f5";
const NEUTRAL = C.darkButtonGrey;

// Geometry constants.
const N = 6;
const COL_X = [-250, -60, 120, 310] as const;
const ROW_GAP = 50;
const TOP_Y = ((N - 1) * ROW_GAP) / 2;
const NODE_R = 18;
const verticalOffset = -24;

// Pedagogical trace: pick one T_i and follow its two bridges to demonstrate
// "O(|S|) edges instead of O(n^2)" claim from ppt.html slide 47.
const TRACE_I = 3;

// Column identity: T = "is key point", F = "is not", P/S = prefix/suffix bridges.
// id namespace: col c, row i -> c * N + i  (i in [1..N]).
const T = (i: number) => 0 * N + i;
const P = (i: number) => 1 * N + i;
const S = (i: number) => 2 * N + i;
const F = (i: number) => 3 * N + i;
const COL_LABEL = ["T", "P", "S", "F"] as const;

const rowY = (i: number) => TOP_Y - (i - 1) * ROW_GAP + verticalOffset;

type Node = { id: number; cx: number; cy: number; label: string };
const nodes: Node[] = [];
for (let c = 0; c < 4; c++) {
  for (let i = 1; i <= N; i++) {
    nodes.push({
      id: c * N + i,
      cx: COL_X[c],
      cy: rowY(i),
      label: `${COL_LABEL[c]}_${i}`,
    });
  }
}

// Edge categories, declared in order so we can stage their reveal across pauses.
// 1. P chain: P_i -> P_{i-1}  (aggregate up the prefix column)
// 2. S chain: S_i -> S_{i+1}  (aggregate down the suffix column)
// 3. Bridge T->P: T_i -> P_{i-1}  for i > 1
// 4. Bridge T->S: T_i -> S_{i+1}  for i < N  (these are the R6-critical bridges)
// 5. Terminal:  P_i -> F_i  and  S_i -> F_i
const chainEdges: Array<[number, number]> = [];
const bridgeEdges: Array<[number, number]> = [];
const terminalEdges: Array<[number, number]> = [];
for (let i = 1; i <= N; i++) {
  if (i > 1) chainEdges.push([P(i), P(i - 1)]);
  if (i < N) chainEdges.push([S(i), S(i + 1)]);
}
for (let i = 1; i <= N; i++) {
  if (i > 1) bridgeEdges.push([T(i), P(i - 1)]);
  if (i < N) bridgeEdges.push([T(i), S(i + 1)]);
}
for (let i = 1; i <= N; i++) {
  terminalEdges.push([P(i), F(i)]);
  terminalEdges.push([S(i), F(i)]);
}

const edges: Array<[number, number]> = [
  ...chainEdges,
  ...bridgeEdges,
  ...terminalEdges,
];

const dag = new Dag({
  targetNode: svg,
  nodes,
  edges,
  radius: NODE_R,
  mathLabel: true,
  fontSize: 12,
});

// Reveal nodes column-by-column outer -> inner (T, F, then P, S). STYLE.md §7.1.1:
// pair-batch symmetric columns so each pause keeps the frame visually balanced.
const COL_REVEAL_ORDER = [0, 3, 1, 2] as const;
const NODE_STAGGER = 18;
function fadeInNodesBalanced() {
  let k = 0;
  for (const c of COL_REVEAL_ORDER) {
    for (let i = 1; i <= N; i++) {
      dag.fadeNode(c * N + i, 1, { delay: k * NODE_STAGGER });
      k++;
    }
  }
}

function revealEdges(
  list: Array<[number, number]>,
  opts: { delay?: number; stagger?: number; duration?: number } = {},
) {
  const delay0 = opts.delay ?? 0;
  const stagger = opts.stagger ?? 24;
  const duration = opts.duration ?? 460;
  list.forEach(([u, v], k) => {
    dag.fadeEdge(u, v, 1, { delay: delay0 + k * stagger, duration });
  });
}

// Compute the set of nodes and edges that T_i transitively reaches via the
// prefix/suffix bridges. The static layout encodes T -> P/S -> ... -> F as a
// single forward-only DAG, so "reach" is just the closure traced here.
function computeReach(i: number): {
  nodes: Set<number>;
  edges: Array<[number, number]>;
} {
  const reachNodes = new Set<number>([T(i)]);
  const reachEdges: Array<[number, number]> = [];
  // Left arm: T_i -> P_{i-1} -> P_{i-2} -> ... -> P_1, with each P_k -> F_k.
  if (i > 1) {
    reachEdges.push([T(i), P(i - 1)]);
    for (let k = i - 1; k >= 1; k--) {
      reachNodes.add(P(k));
      reachNodes.add(F(k));
      reachEdges.push([P(k), F(k)]);
      if (k > 1) reachEdges.push([P(k), P(k - 1)]);
    }
  }
  // Right arm: T_i -> S_{i+1} -> S_{i+2} -> ... -> S_N, with each S_k -> F_k.
  if (i < N) {
    reachEdges.push([T(i), S(i + 1)]);
    for (let k = i + 1; k <= N; k++) {
      reachNodes.add(S(k));
      reachNodes.add(F(k));
      reachEdges.push([S(k), F(k)]);
      if (k < N) reachEdges.push([S(k), S(k + 1)]);
    }
  }
  return { nodes: reachNodes, edges: reachEdges };
}

sd.main(async () => {
  // p1: nodes only, show the four-column scaffold.
  fadeInNodesBalanced();
  await sd.pause();

  // p2: chain edges along the P and S columns.
  revealEdges(chainEdges, { stagger: 28 });
  await sd.pause();

  // p3: bridge edges T -> P_{i-1} and T -> S_{i+1}. The algorithm's core:
  // each T_i now reaches a RANGE of F_j via just two O(1) bridges per T node.
  revealEdges(bridgeEdges, { stagger: 30 });
  await sd.pause();

  // p4: terminal edges P_i -> F_i and S_i -> F_i, closing T -> P/S -> ... -> F.
  revealEdges(terminalEdges, { stagger: 22 });
  await sd.pause();

  // p5: trace TRACE_I's reach in FOCUS blue. The full transitive set is
  // { F_k : k != TRACE_I }, making the "O(|S|) edges yet reaches all F_{!=i}"
  // claim from ppt.html literally visible.
  const reach = computeReach(TRACE_I);
  for (const id of reach.nodes) {
    dag.paint(id, FOCUS_TINT, FOCUS_STROKE, { labelFill: NEUTRAL });
  }
  for (const [u, v] of reach.edges) {
    dag.paintEdge(u, v, FOCUS_STROKE);
  }
  await sd.pause();
});
