import * as sd from "@/sd";

const C = sd.color();
const E = sd.easing();

const focusTint = "#cfe3f5";
const conclusionTint = "#fdecd9";
const cellWidth = 58;
const cellHeight = 34;
const gap = 4;
const inset = 2.5;

type CellRole = "focus" | "conclusion" | "idle";

interface CellPair {
  rect: sd.Rect;
  highlight: sd.Rect;
  label: sd.Text;
}

interface RowSpec {
  a: number;
  b: number;
  and: number;
  or: number;
  xor: number;
}

const rows: RowSpec[] = [
  { a: 0, b: 0, and: 0, or: 0, xor: 0 },
  { a: 0, b: 1, and: 0, or: 1, xor: 1 },
  { a: 1, b: 0, and: 0, or: 1, xor: 1 },
  { a: 1, b: 1, and: 1, or: 1, xor: 0 },
];

const cells: CellPair[] = [];
let table: sd.Group;

function makeCell(text: string, column: number, row: number): CellPair {
  const cx = (column - 2.5) * (cellWidth + gap);
  const cy = (1.5 - row) * (cellHeight + gap);
  const x = cx - cellWidth / 2;
  const y = cy - cellHeight / 2;
  const rect = new sd.Rect({
    targetNode: table,
    x,
    y,
    width: cellWidth,
    height: cellHeight,
    fill: C.white,
    stroke: "none",
    opacity: 0,
  });
  const highlight = new sd.Rect({
    targetNode: table,
    x: x + inset,
    y: y + inset,
    width: cellWidth - 2 * inset,
    height: cellHeight - 2 * inset,
    fill: focusTint,
    stroke: C.blue,
    strokeWidth: 1.4,
    opacity: 0,
  });
  const label = new sd.Text({
    targetNode: table,
    text,
    cx,
    cy,
    fontSize: 18,
    fill: C.darkButtonGrey,
    opacity: 0,
  });
  const pair = { rect, highlight, label };
  cells.push(pair);
  return pair;
}

function paint(pair: CellPair, role: CellRole, delay: number): void {
  const fill =
    role === "focus"
      ? focusTint
      : role === "conclusion"
        ? conclusionTint
        : C.white;
  const stroke =
    role === "focus" ? C.blue : role === "conclusion" ? C.darkOrange : "none";
  pair.highlight
    .startAnimate({ delay, duration: 280, easing: E.easeOut })
    .setFill(fill)
    .setStroke(stroke)
    .setOpacity(role === "idle" ? 0 : 1)
    .endAnimate();
}

function reveal(): void {
  cells.forEach((cell, index) => {
    const delay = index * 18;
    cell.rect
      .startAnimate({ delay, duration: 340, easing: E.easeOut })
      .setOpacity(1)
      .endAnimate();
    cell.label
      .startAnimate({ delay, duration: 340, easing: E.easeOut })
      .setOpacity(1)
      .endAnimate();
  });
}

sd.init(async () => {
  table = new sd.Group({ targetNode: sd.svg() });

  makeCell("a", 0, -1);
  makeCell("b", 1, -1);
  makeCell("AND", 2, -1);
  makeCell("OR", 3, -1);
  makeCell("XOR", 4, -1);

  rows.forEach((row, rowIndex) => {
    makeCell(String(row.a), 0, rowIndex);
    makeCell(String(row.b), 1, rowIndex);
    makeCell(String(row.and), 2, rowIndex);
    makeCell(String(row.or), 3, rowIndex);
    makeCell(String(row.xor), 4, rowIndex);
  });
});

sd.main(async () => {
  reveal();
  await sd.pause();

  for (const cell of cells) paint(cell, "idle", 0);
  rows.forEach((row, rowIndex) => {
    if (row.and === 1) paint(cells[5 + rowIndex * 5 + 2], "focus", 0);
    else paint(cells[5 + rowIndex * 5 + 2], "conclusion", 0);
  });
  await sd.pause();

  for (const cell of cells) paint(cell, "idle", 0);
  rows.forEach((row, rowIndex) => {
    if (row.or === 0) paint(cells[5 + rowIndex * 5 + 3], "focus", 0);
    else paint(cells[5 + rowIndex * 5 + 3], "conclusion", 0);
  });
  await sd.pause();

  for (const cell of cells) paint(cell, "idle", 0);
  rows.forEach((row, rowIndex) => {
    const role = row.xor === 1 ? "focus" : "conclusion";
    paint(cells[5 + rowIndex * 5 + 4], role, 0);
  });
  await sd.pause();
});
