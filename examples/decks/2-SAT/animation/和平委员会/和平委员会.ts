import * as sd from "@/sd";

import { Dag } from "../common/dag";

// 和平委员会: each party i has two candidates A_i (odd id), A_i' (even id).
// A hatred pair (a, b) becomes two implication edges a -> another(b) and
// b -> another(a). Animation stages:
//   p1: 4 parties (8 nodes), no edges
//   p2..p5: one hatred pair per pause, both its implication edges revealed
//   p6: SCC coloring (3 components: 2 saturated + 1 dim)

const svg = sd.svg();
const C = sd.color();

// STYLE.md §1 palette
const FOCUS_STROKE = C.blue as sd.SDColor;
const FOCUS_TINT = "#cfe3f5" as unknown as sd.SDColor;
const CONCLUSION_STROKE = C.darkOrange as sd.SDColor;
const CONCLUSION_TINT = "#fdecd9" as unknown as sd.SDColor;
const SKIP_DIM = "#bbb" as unknown as sd.SDColor;
const DIM_TINT = C.white as sd.SDColor;

const NUM_PARTIES = 4;
const COL_X = 140;
const ROW_GAP = 80;
const NODE_R = 24;
const FONT = 12;
const NODE_STAGGER_MS = 24;
const EDGE_STAGGER_MS = 120;
const SCC_PAINT_STAGGER_MS = 80;

// Party i (1..NUM_PARTIES) sits on row (NUM_PARTIES/2 - 0.5 - (i-1)) * ROW_GAP.
// Within a party, the two candidates take left (-COL_X) and right (+COL_X).
// Node ids are 1..2*NUM_PARTIES: ids 2k-1 and 2k belong to party k.
const labels: string[] = [];
for (let party = 1; party <= NUM_PARTIES; party++) {
  labels.push(`A_${party}`, `A_${party}'`);
}
const nodes = labels.map((label, i) => {
  const party = Math.floor(i / 2);
  const cy = (NUM_PARTIES / 2 - 0.5 - party) * ROW_GAP;
  const cx = i % 2 === 0 ? -COL_X : COL_X;
  return { id: i + 1, cx, cy, label };
});

const another = (x: number) => (x % 2 === 1 ? x + 1 : x - 1);

const hatreds: Array<[number, number]> = [
  [1, 4],
  [3, 5],
  [1, 6],
  [4, 2],
];

// Derive implication edges from hatreds, deduplicated.
type Edge = readonly [number, number];
const edgeKey = (e: Edge) => `${e[0]}-${e[1]}`;
const seen = new Set<string>();
const edges: Edge[] = [];
const hatredEdges: Edge[][] = hatreds.map(([a, b]) => {
  const pair: Edge[] = [
    [a, another(b)],
    [b, another(a)],
  ];
  const fresh: Edge[] = [];
  for (const e of pair) {
    if (seen.has(edgeKey(e))) continue;
    seen.add(edgeKey(e));
    edges.push(e);
    fresh.push(e);
  }
  return fresh;
});

const dag = new Dag({
  targetNode: svg,
  nodes,
  edges: edges as Array<[number, number]>,
  radius: NODE_R,
  mathLabel: true,
  fontSize: FONT,
});

// Compute SCCs of the implication graph by Tarjan, so the final-pause
// coloring is derived from the actual edges rather than hand-listed.
// Non-trivial components (size > 1) get accent colors; singletons dim.
function tarjanSCC(
  numNodes: number,
  graph: ReadonlyArray<readonly [number, number]>,
): number[] {
  const adj: number[][] = Array.from({ length: numNodes + 1 }, () => []);
  for (const [u, v] of graph) adj[u].push(v);
  const idx = new Array(numNodes + 1).fill(-1);
  const low = new Array(numNodes + 1).fill(0);
  const onStack = new Array(numNodes + 1).fill(false);
  const comp = new Array(numNodes + 1).fill(-1);
  const stack: number[] = [];
  let nextIdx = 0;
  let nextComp = 0;
  const dfs = (u: number) => {
    idx[u] = low[u] = nextIdx++;
    stack.push(u);
    onStack[u] = true;
    for (const v of adj[u]) {
      if (idx[v] === -1) {
        dfs(v);
        low[u] = Math.min(low[u], low[v]);
      } else if (onStack[v]) {
        low[u] = Math.min(low[u], idx[v]);
      }
    }
    if (low[u] === idx[u]) {
      while (true) {
        const w = stack.pop()!;
        onStack[w] = false;
        comp[w] = nextComp;
        if (w === u) break;
      }
      nextComp++;
    }
  };
  for (let v = 1; v <= numNodes; v++) if (idx[v] === -1) dfs(v);
  return comp;
}

const numNodes = 2 * NUM_PARTIES;
const scc = tarjanSCC(numNodes, edges);
const compSize = new Map<number, number>();
for (let v = 1; v <= numNodes; v++) {
  compSize.set(scc[v], (compSize.get(scc[v]) ?? 0) + 1);
}
// Order non-trivial components by smallest member, so the visually-first
// component (smallest id) gets FOCUS blue and the next gets CONCLUSION orange.
const nonTrivialReps: number[] = [];
const seenComp = new Set<number>();
for (let v = 1; v <= numNodes; v++) {
  const c = scc[v];
  if (compSize.get(c)! > 1 && !seenComp.has(c)) {
    nonTrivialReps.push(c);
    seenComp.add(c);
  }
}
const focusCompId = nonTrivialReps[0];
const conclusionCompId = nonTrivialReps[1];

// Per-node coloring for the SCC-reveal pause. Driven by Tarjan output, not
// hand-listed: focus comp gets FOCUS, the next non-trivial comp gets
// CONCLUSION, everything else dims. Keeps the "≤2 saturated per frame"
// invariant from STYLE.md §1 automatically.
const paintForNode = (nodeId: number) => {
  const c = scc[nodeId];
  if (c === focusCompId) {
    return { fill: FOCUS_TINT, stroke: FOCUS_STROKE };
  }
  if (c === conclusionCompId) {
    return { fill: CONCLUSION_TINT, stroke: CONCLUSION_STROKE };
  }
  return { fill: DIM_TINT, stroke: SKIP_DIM };
};

sd.main(async () => {
  // p1: nodes only. dag.fadeIn would also reveal all edges, so fade only the
  // node layer here and stage edges per hatred pair across p2..p5.
  let nodeDelay = 0;
  for (const n of nodes) {
    dag.fadeNode(n.id, 1, { delay: nodeDelay });
    nodeDelay += NODE_STAGGER_MS;
  }
  await sd.pause();

  // p2..p5: one hatred pair per pause -> reveal both implication edges.
  for (const fresh of hatredEdges) {
    let d = 0;
    for (const [u, v] of fresh) {
      dag.fadeEdge(u, v, 1, { delay: d });
      d += EDGE_STAGGER_MS;
    }
    await sd.pause();
  }

  // p6: SCC coloring. FOCUS blue + CONCLUSION orange + dim grey per
  // STYLE.md §1 (≤2 saturated per frame).
  let d = 0;
  for (const node of nodes) {
    const { fill, stroke } = paintForNode(node.id);
    dag.paint(node.id, fill, stroke, { delay: d, labelFill: stroke });
    d += SCC_PAINT_STAGGER_MS;
  }
  await sd.pause();
});
