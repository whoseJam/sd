import type { BoxNode } from "@whosejam/sd-core";

import { Circle, Group, Line, Text, color, svg } from "@whosejam/sd-core";
import { layout } from "@whosejam/sd-layout";

export type NodeId = string | number;
export interface GraphNode {
  id: NodeId;
  label?: string | number;
}
export interface GraphEdge {
  source: NodeId;
  target: NodeId;
}
export interface GraphOptions {
  nodes: readonly GraphNode[];
  edges?: readonly GraphEdge[];
  targetNode?: Group;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  radius?: number;
}
export interface NodeView {
  readonly body: Circle;
  readonly label: Text;
}
interface NodeEntry extends NodeView {
  id: NodeId;
}
interface EdgeEntry extends GraphEdge {
  line: Line;
}

export class GraphView {
  readonly group: Group;
  protected nodes = new Map<string, NodeEntry>();
  protected edges = new Map<string, EdgeEntry>();
  protected width: number;
  protected height: number;
  private edgeLayer: Group;
  private nodeLayer: Group;
  private radius: number;
  private x: number;
  private y: number;

  constructor(options: GraphOptions) {
    const ids = new Set(options.nodes.map((node) => String(node.id)));
    if (ids.size !== options.nodes.length)
      throw new Error("Graph node IDs must be unique after string conversion");
    const edgeIds = new Set<string>();
    for (const edge of options.edges ?? []) {
      if (String(edge.source) === String(edge.target))
        throw new Error("Self-loops require a custom Path");
      if (!ids.has(String(edge.source)) || !ids.has(String(edge.target)))
        throw new Error("Graph edge references an unknown node");
      const key = this.edgeKey(edge.source, edge.target);
      if (edgeIds.has(key)) throw new Error("Duplicate graph edge");
      edgeIds.add(key);
    }
    this.width = options.width ?? 320;
    this.height = options.height ?? 200;
    this.radius = options.radius ?? 18;
    this.x = options.x ?? 0;
    this.y = options.y ?? 0;
    if (
      ![this.width, this.height, this.radius].every(
        (value) => Number.isFinite(value) && value > 0,
      ) ||
      ![this.x, this.y].every(Number.isFinite)
    )
      throw new RangeError("Graph sizes must be finite and positive");
    this.group = new Group({ targetNode: options.targetNode ?? svg() });
    this.group
      .getRootRenderNode()
      .element()
      .setAttribute("data-sd-component", "graph");
    this.edgeLayer = new Group({ targetNode: this.group });
    this.nodeLayer = new Group({ targetNode: this.group });
    for (const node of options.nodes) this.createNode(node);
    for (const edge of options.edges ?? [])
      this.createEdge(edge.source, edge.target);
    this.layoutCircle();
  }

  protected edgeKey(source: NodeId, target: NodeId): string {
    return JSON.stringify([String(source), String(target)]);
  }
  getNode(id: NodeId): NodeView {
    const node = this.nodes.get(String(id));
    if (!node) throw new Error(`Unknown graph node: ${id}`);
    return node;
  }
  getEdge(source: NodeId, target: NodeId): Line {
    const edge = this.edges.get(this.edgeKey(source, target));
    if (!edge) throw new Error(`Unknown graph edge: ${source} -> ${target}`);
    return edge.line;
  }
  getNodeIds(): NodeId[] {
    return [...this.nodes.values()].map((node) => node.id);
  }
  getEdges(): GraphEdge[] {
    return [...this.edges.values()].map(({ source, target }) => ({
      source,
      target,
    }));
  }

  private createNode(node: GraphNode): void {
    const palette = color();
    const body = new Circle({
      targetNode: this.nodeLayer,
      r: this.radius,
      fill: palette.white,
      stroke: palette.steelBlue,
      strokeWidth: 2,
    });
    const label = new Text({
      targetNode: this.nodeLayer,
      text: String(node.label ?? node.id),
      fontSize: 18,
      fill: palette.black,
    });
    body
      .getRootRenderNode()
      .element()
      .setAttribute("data-sd-node", String(node.id));
    this.nodes.set(String(node.id), { id: node.id, body, label });
  }
  private createEdge(source: NodeId, target: NodeId): void {
    const first = this.getNode(source).body;
    const second = this.getNode(target).body;
    const line = new Line({
      targetNode: this.edgeLayer,
      x1: first.getCx(),
      y1: first.getCy(),
      x2: second.getCx(),
      y2: second.getCy(),
      stroke: color().slateGrey,
      strokeWidth: 2,
    });
    this.edges.set(this.edgeKey(source, target), { source, target, line });
  }
  protected syncGeometry(): void {
    for (const node of this.nodes.values())
      node.label.setCenter(node.body.getCx(), node.body.getCy());
    for (const edge of this.edges.values()) {
      const source = this.getNode(edge.source).body;
      const target = this.getNode(edge.target).body;
      edge.line
        .setX1(source.getCx())
        .setY1(source.getCy())
        .setX2(target.getCx())
        .setY2(target.getCy());
    }
  }
  layoutCircle(): this {
    [...this.nodes.values()].forEach((node, index) => {
      const angle = Math.PI / 2 + (2 * Math.PI * index) / this.nodes.size;
      node.body.setCx(
        this.x +
          (this.nodes.size === 1
            ? this.width / 2
            : this.width / 2 + (this.width / 2) * Math.cos(angle)),
      );
      node.body.setCy(
        this.y +
          (this.nodes.size === 1
            ? this.height / 2
            : this.height / 2 + (this.height / 2) * Math.sin(angle)),
      );
    });
    this.syncGeometry();
    return this;
  }
  layoutDAG(edges: readonly GraphEdge[] = this.getEdges()): this {
    for (const edge of edges) {
      this.getNode(edge.source);
      this.getNode(edge.target);
    }
    const nodes = [...this.nodes.values()];
    const ids = new Map<BoxNode, NodeId>(
      nodes.map((node) => [node.body, node.id]),
    );
    layout().DAGLayout(
      nodes.map((node) => node.body),
      [...edges],
      {
        x: this.x,
        y: this.y,
        width: this.width,
        height: this.height,
        direction: "BT",
        getNodeId: (node) => ids.get(node),
        getLinkSourceId: (edge) => edge.source,
        getLinkTargetId: (edge) => edge.target,
      },
    );
    if (
      nodes.length &&
      new Set(nodes.map((node) => node.body.getCx())).size === 1
    )
      for (const node of nodes) node.body.setCx(this.x + this.width / 2);
    if (nodes.length === 1) nodes[0].body.setCy(this.y + this.height / 2);
    this.syncGeometry();
    return this;
  }
  moveNode(id: NodeId, x: number, y: number): this {
    if (![x, y].every(Number.isFinite))
      throw new RangeError("Node coordinates must be finite");
    this.getNode(id)
      .body.setCx(this.x + x)
      .setCy(this.y + y);
    this.syncGeometry();
    return this;
  }
  addNode(node: GraphNode): this {
    if (this.nodes.has(String(node.id)))
      throw new Error(`Duplicate graph node: ${node.id}`);
    this.createNode(node);
    return this.layoutCircle();
  }
  addEdge(source: NodeId, target: NodeId): this {
    this.getNode(source);
    this.getNode(target);
    if (String(source) === String(target))
      throw new Error("Self-loops require a custom Path");
    if (this.edges.has(this.edgeKey(source, target)))
      throw new Error("Duplicate graph edge");
    this.createEdge(source, target);
    return this;
  }
  removeEdge(source: NodeId, target: NodeId): this {
    const line = this.getEdge(source, target);
    this.edges.delete(this.edgeKey(source, target));
    line.remove();
    return this;
  }
  removeNode(id: NodeId): this {
    const node = this.getNode(id);
    for (const edge of [...this.edges.values()])
      if (
        String(edge.source) === String(id) ||
        String(edge.target) === String(id)
      )
        this.removeEdge(edge.source, edge.target);
    this.nodes.delete(String(id));
    node.body.remove();
    node.label.remove();
    return this.layoutCircle();
  }
  remove(): void {
    this.group.remove();
  }
}

export class TreeView {
  private readonly graph: GraphView;
  private root: NodeId;

  constructor(options: GraphOptions & { root: NodeId }) {
    TreeView.orient(
      options.nodes.map((node) => node.id),
      options.edges ?? [],
      options.root,
    );
    this.graph = new GraphView(options);
    this.graph.group
      .getRootRenderNode()
      .element()
      .setAttribute("data-sd-component", "tree");
    this.root = options.root;
    this.reroot(options.root);
  }
  get group(): Group {
    return this.graph.group;
  }
  getNode(id: NodeId): NodeView {
    return this.graph.getNode(id);
  }
  getEdge(source: NodeId, target: NodeId): Line {
    const edge = this.graph
      .getEdges()
      .find(
        (entry) =>
          (String(entry.source) === String(source) &&
            String(entry.target) === String(target)) ||
          (String(entry.source) === String(target) &&
            String(entry.target) === String(source)),
      );
    if (!edge) throw new Error(`Unknown tree edge: ${source} - ${target}`);
    return this.graph.getEdge(edge.source, edge.target);
  }
  getNodeIds(): NodeId[] {
    return this.graph.getNodeIds();
  }
  private static orient(
    ids: readonly NodeId[],
    edges: readonly GraphEdge[],
    root: NodeId,
  ): GraphEdge[] {
    const adjacency = new Map(ids.map((id) => [String(id), [] as NodeId[]]));
    if (!adjacency.has(String(root))) throw new Error("Tree root must exist");
    if (edges.length !== ids.length - 1)
      throw new Error("Tree must have exactly n-1 edges");
    for (const edge of edges) {
      const source = adjacency.get(String(edge.source));
      const target = adjacency.get(String(edge.target));
      if (!source || !target)
        throw new Error("Tree edge references an unknown node");
      source.push(edge.target);
      target.push(edge.source);
    }
    const visited = new Set([String(root)]);
    const queue = [root];
    const oriented: GraphEdge[] = [];
    for (let index = 0; index < queue.length; index++)
      for (const child of adjacency.get(String(queue[index]))) {
        if (visited.has(String(child))) continue;
        visited.add(String(child));
        queue.push(child);
        oriented.push({ source: queue[index], target: child });
      }
    if (visited.size !== ids.length)
      throw new Error("Tree must be connected and acyclic");
    return oriented;
  }
  getRoot(): NodeId {
    return this.root;
  }
  reroot(root: NodeId): this {
    const oriented = TreeView.orient(
      this.getNodeIds(),
      this.graph.getEdges(),
      root,
    );
    this.root = root;
    this.graph.layoutDAG(oriented);
    return this;
  }
  addChild(parent: NodeId, node: GraphNode): this {
    this.graph.getNode(parent);
    if (this.getNodeIds().some((id) => String(id) === String(node.id)))
      throw new Error(`Duplicate tree node: ${node.id}`);
    this.graph.addNode(node).addEdge(parent, node.id);
    return this.reroot(this.root);
  }
  removeLeaf(id: NodeId): this {
    this.graph.getNode(id);
    const edges = this.graph
      .getEdges()
      .filter(
        (edge) =>
          String(edge.source) === String(id) ||
          String(edge.target) === String(id),
      );
    if (String(id) === String(this.root) || edges.length !== 1)
      throw new Error("removeLeaf() expects a non-root leaf");
    this.graph.removeNode(id);
    return this.reroot(this.root);
  }
  remove(): void {
    this.graph.remove();
  }
}
