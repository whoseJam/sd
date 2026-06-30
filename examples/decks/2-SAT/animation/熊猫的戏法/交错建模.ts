import * as sd from "@/sd";

const C = sd.color();
const E = sd.easing();
const FOCUS_TINT = "#cfe3f5";

interface PointSpec {
  x: number;
  y: number;
}

interface NodeSpec extends PointSpec {
  label: string;
}

sd.main(async () => {
  const root = sd.svg();
  const visibleNodes: sd.SDNode[] = [];

  function remember<T extends sd.SDNode>(node: T): T {
    visibleNodes.push(node);
    return node;
  }

  function pointOnCircle(
    cx: number,
    cy: number,
    radius: number,
    angle: number,
  ) {
    return {
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * radius,
    };
  }

  function fadeIn(node: sd.SDNode, delay: number, duration = 360) {
    node
      .startAnimate({ delay, duration, easing: E.easeOut })
      .setOpacity(1)
      .endAnimate();
  }

  function drawCase(cx: number, labels: string[], angles: number[]) {
    const radius = 82;
    remember(
      new sd.Circle({
        targetNode: root,
        cx,
        cy: 100,
        r: radius,
        fill: "none",
        stroke: C.darkButtonGrey,
        strokeWidth: 1.4,
        opacity: 0,
      }),
    );

    const points = angles.map((angle) => pointOnCircle(cx, 100, radius, angle));
    for (let i = 0; i < points.length; i++) {
      const point = points[i];
      remember(
        new sd.Circle({
          targetNode: root,
          cx: point.x,
          cy: point.y,
          r: 5,
          fill: C.white,
          stroke: C.darkButtonGrey,
          strokeWidth: 1.2,
          opacity: 0,
        }),
      );
      const labelPoint = pointOnCircle(cx, 100, radius + 23, angles[i]);
      remember(
        new sd.Math({
          targetNode: root,
          text: labels[i],
          cx: labelPoint.x,
          cy: labelPoint.y,
          fontSize: 16,
          fill: C.darkButtonGrey,
          opacity: 0,
        }),
      );
    }
    return points;
  }

  function drawChord(
    from: PointSpec,
    to: PointSpec,
    stroke: sd.SDColor,
    width: number,
  ) {
    return remember(
      new sd.Path({
        targetNode: root,
        d: `M ${from.x} ${from.y} L ${to.x} ${to.y}`,
        stroke,
        strokeWidth: width,
        fill: "none",
        opacity: 0,
      }),
    );
  }

  function drawNode(node: NodeSpec) {
    remember(
      new sd.Circle({
        targetNode: root,
        cx: node.x,
        cy: node.y,
        r: 19,
        fill: C.white,
        stroke: C.darkButtonGrey,
        strokeWidth: 1.4,
        opacity: 0,
      }),
    );
    remember(
      new sd.Math({
        targetNode: root,
        text: node.label,
        cx: node.x,
        cy: node.y,
        fontSize: 17,
        fill: C.darkButtonGrey,
        opacity: 0,
      }),
    );
  }

  function drawArrow(from: NodeSpec, to: NodeSpec, bend: PointSpec) {
    const nodeRadius = 19;
    const startDistance = Math.hypot(from.x - bend.x, from.y - bend.y) || 1;
    const endDistance = Math.hypot(to.x - bend.x, to.y - bend.y) || 1;
    const start = {
      x: from.x - ((from.x - bend.x) / startDistance) * nodeRadius,
      y: from.y - ((from.y - bend.y) / startDistance) * nodeRadius,
    };
    const end = {
      x: to.x - ((to.x - bend.x) / endDistance) * nodeRadius,
      y: to.y - ((to.y - bend.y) / endDistance) * nodeRadius,
    };
    const path = remember(
      new sd.Path({
        targetNode: root,
        d: `M ${start.x} ${start.y} Q ${bend.x} ${bend.y} ${end.x} ${end.y}`,
        stroke: C.darkOrange,
        strokeWidth: 1.5,
        fill: "none",
        opacity: 0,
      }),
    );
    const tangentDistance = Math.hypot(end.x - bend.x, end.y - bend.y) || 1;
    const tangent = {
      x: (end.x - bend.x) / tangentDistance,
      y: (end.y - bend.y) / tangentDistance,
    };
    const side = { x: -tangent.y, y: tangent.x };
    const headLength = 8;
    const headWidth = 5;
    remember(
      new sd.Path({
        targetNode: root,
        d: `M ${end.x} ${end.y} L ${end.x - tangent.x * headLength + side.x * headWidth} ${end.y - tangent.y * headLength + side.y * headWidth} L ${end.x - tangent.x * headLength - side.x * headWidth} ${end.y - tangent.y * headLength - side.y * headWidth} Z`,
        stroke: C.darkOrange,
        strokeWidth: 1,
        fill: C.darkOrange,
        opacity: 0,
      }),
    );
    return path;
  }

  const crossingPoints = drawCase(
    -230,
    ["a_i", "a_j", "b_i", "b_j"],
    [2.55, 1.2, -0.45, -1.9],
  );
  drawChord(crossingPoints[0], crossingPoints[2], C.blue, 2.2);
  drawChord(crossingPoints[1], crossingPoints[3], C.blue, 2.2);
  remember(
    new sd.Circle({
      targetNode: root,
      cx: -230,
      cy: 100,
      r: 9,
      fill: FOCUS_TINT,
      stroke: C.blue,
      strokeWidth: 1.4,
      opacity: 0,
    }),
  );

  const separatedPoints = drawCase(
    230,
    ["a_i", "b_i", "a_j", "b_j"],
    [2.55, 1.2, -0.45, -1.9],
  );
  drawChord(separatedPoints[0], separatedPoints[1], C.darkButtonGrey, 1.7);
  drawChord(separatedPoints[2], separatedPoints[3], C.darkButtonGrey, 1.7);

  const implicationNodes = [
    { label: "\\mathrm{in}_i", x: -225, y: -105 },
    { label: "\\mathrm{out}_i", x: -225, y: -195 },
    { label: "\\mathrm{in}_j", x: 225, y: -105 },
    { label: "\\mathrm{out}_j", x: 225, y: -195 },
  ];
  for (const node of implicationNodes) drawNode(node);
  drawArrow(implicationNodes[0], implicationNodes[3], { x: -30, y: -125 });
  drawArrow(implicationNodes[3], implicationNodes[0], { x: 30, y: -175 });
  drawArrow(implicationNodes[2], implicationNodes[1], { x: 30, y: -125 });
  drawArrow(implicationNodes[1], implicationNodes[2], { x: -30, y: -175 });

  visibleNodes.forEach((node, index) => fadeIn(node, index * 22));
  await sd.pause();
});
