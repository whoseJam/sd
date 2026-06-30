import * as sd from "@/sd";

const svg = sd.svg();
const C = sd.color();
const E = sd.easing();
const L = sd.layout();

// STYLE.md §1 palette.
const NEUTRAL = C.darkButtonGrey;
const FOCUS_STROKE = C.blue as sd.SDColor;
const FOCUS_TINT = "#cfe3f5" as sd.SDColor;
const DIM_OPACITY = 0.25;

// Geometry.
const DOOR_W = 70;
const DOOR_H = 110;
const DOOR_GAP = 14;
const DOOR_STEP = DOOR_W + DOOR_GAP;
const DOOR_Y = 50;
const LOCK_SIZE = 32;
const LOCK_FONT = 15;
const LOCK_OFFSET_Y = DOOR_H / 4;

const KEY_R = 18;
const KEY_STEP = 60;
const KEY1_Y = -70;
const KEY2_Y = -130;
const KEY_FONT = 14;
const PAIR_BRACKET_INSET = 4;
const PAIR_BRACKET_DEPTH = 10;

// Demo data.
const doorData: Array<[number, number]> = [
  [1, 2],
  [1, 3],
  [5, 2],
  [5, 3],
  [4, 6],
  [3, 3],
];
const keyPairs: Array<[number, number]> = [
  [1, 4],
  [2, 3],
  [5, 6],
];

// Each row centered on x=0. ArrayLayout places cx at x + step*(i+0.5).
const DOOR_ROW_X = -(doorData.length * DOOR_STEP) / 2;
const KEY_ROW_X = -(keyPairs.length * KEY_STEP) / 2;

// Per-door visual bundle so locks stay anchored to the door's cx.
interface DoorBundle {
  cx: number;
  rect: sd.Rect;
  locks: sd.Rect[];
  lockTexts: sd.Text[];
}
// Build door rects at cx=0 placeholder, then ArrayLayout places their cx along
// the centered row. Locks/lock-texts read each door's final cx so they stay
// anchored to the door.
const doorRects: sd.Rect[] = doorData.map(
  () =>
    new sd.Rect({
      targetNode: svg,
      cx: 0,
      cy: DOOR_Y,
      width: DOOR_W,
      height: DOOR_H,
      fill: C.white,
      stroke: NEUTRAL,
      strokeWidth: 1.4,
      opacity: 0,
    }),
);
L.ArrayLayout(doorRects, { x: DOOR_ROW_X, y: DOOR_Y, elementWidth: DOOR_STEP });

const doors: DoorBundle[] = doorData.map(([l1, l2], i) => {
  const rect = doorRects[i];
  const cx = rect.getLocalCx();
  const locks: sd.Rect[] = [];
  const lockTexts: sd.Text[] = [];
  [l1, l2].forEach((lock, k) => {
    const cy = DOOR_Y + (k === 0 ? LOCK_OFFSET_Y : -LOCK_OFFSET_Y);
    locks.push(
      new sd.Rect({
        targetNode: svg,
        cx,
        cy,
        width: LOCK_SIZE,
        height: LOCK_SIZE,
        fill: C.white,
        stroke: NEUTRAL,
        strokeWidth: 1,
        opacity: 0,
      }),
    );
    lockTexts.push(
      new sd.Text({
        targetNode: svg,
        text: String(lock),
        cx,
        cy,
        fontSize: LOCK_FONT,
        fill: NEUTRAL,
        opacity: 0,
      }),
    );
  });
  return { cx, rect, locks, lockTexts };
});

// Per-pair key bundle (top key, bottom key, bracket).
interface KeyBundle {
  cx: number;
  top: sd.Circle;
  topLabel: sd.Text;
  bot: sd.Circle;
  botLabel: sd.Text;
  bracket: sd.Path;
}
// Top circles set the column cx via ArrayLayout; bot + bracket read it back.
const keyTopCircles: sd.Circle[] = keyPairs.map(
  () =>
    new sd.Circle({
      targetNode: svg,
      cx: 0,
      cy: KEY1_Y,
      r: KEY_R,
      fill: C.white,
      stroke: NEUTRAL,
      strokeWidth: 1.4,
      opacity: 0,
    }),
);
L.ArrayLayout(keyTopCircles, {
  x: KEY_ROW_X,
  y: KEY1_Y,
  elementWidth: KEY_STEP,
});

const keyCols: KeyBundle[] = keyPairs.map(([a, b], i) => {
  const cx = keyTopCircles[i].getLocalCx();
  const mkLabel = (v: number, cy: number) =>
    new sd.Text({
      targetNode: svg,
      text: String(v),
      cx,
      cy,
      fontSize: KEY_FONT,
      fill: NEUTRAL,
      opacity: 0,
    });
  const top = keyTopCircles[i];
  const topLabel = mkLabel(a, KEY1_Y);
  const bot = new sd.Circle({
    targetNode: svg,
    cx,
    cy: KEY2_Y,
    r: KEY_R,
    fill: C.white,
    stroke: NEUTRAL,
    strokeWidth: 1.4,
    opacity: 0,
  });
  const botLabel = mkLabel(b, KEY2_Y);
  // Folded bracket on the left side of the pair, neutral grey per STYLE.md §2.2.
  const bx = cx - KEY_R - PAIR_BRACKET_INSET;
  const bxIn = bx - PAIR_BRACKET_DEPTH + PAIR_BRACKET_INSET;
  const bracket = new sd.Path({
    targetNode: svg,
    d: `M ${bx} ${KEY1_Y} L ${bxIn} ${KEY1_Y} L ${bxIn} ${KEY2_Y} L ${bx} ${KEY2_Y}`,
    stroke: NEUTRAL,
    strokeWidth: 1,
    fill: "none",
    opacity: 0,
  });
  return { cx, top, topLabel, bot, botLabel, bracket };
});

// Row labels K1 / K2 to the left of the first pair.
const ROW_LABEL_X = keyTopCircles[0].getLocalCx() - KEY_R - 26;
new sd.Text({
  targetNode: svg,
  text: "K1",
  cx: ROW_LABEL_X,
  cy: KEY1_Y,
  fontSize: 13,
  fill: NEUTRAL,
});
new sd.Text({
  targetNode: svg,
  text: "K2",
  cx: ROW_LABEL_X,
  cy: KEY2_Y,
  fontSize: 13,
  fill: NEUTRAL,
});

// Helper to address a key by (pair, slot) without rebuilding flat arrays.
function getKey(
  pair: number,
  slot: 0 | 1,
): { circle: sd.Circle; label: sd.Text } {
  const k = keyCols[pair];
  return slot === 0
    ? { circle: k.top, label: k.topLabel }
    : { circle: k.bot, label: k.botLabel };
}

// STYLE.md §1.1: stroke + fill belong to same hue family.
// Local helper: paint a shape (rect or circle) with the focus stroke + tint pair.
function paintFocusShape(
  shape: sd.Rect | sd.Circle,
  delay: number,
  strokeWidth: number,
) {
  shape
    .startAnimate({ delay, duration: 280, easing: E.easeOut })
    .setStroke(FOCUS_STROKE)
    .setStrokeWidth(strokeWidth)
    .setFill(FOCUS_TINT)
    .endAnimate();
}

function paintFocusLabel(label: sd.Text, delay: number) {
  label
    .startAnimate({ delay, duration: 280, easing: E.easeOut })
    .setFill(FOCUS_STROKE)
    .endAnimate();
}

function focusKey(pair: number, slot: 0 | 1) {
  const { circle, label } = getKey(pair, slot);
  paintFocusShape(circle, 0, 2.2);
  paintFocusLabel(label, 0);
}

// STYLE.md §6.1: exit fade ≥ 320ms.
function dimKey(pair: number, slot: 0 | 1) {
  const { circle, label } = getKey(pair, slot);
  circle
    .startAnimate({ duration: 360, easing: E.easeIn })
    .setOpacity(DIM_OPACITY)
    .endAnimate();
  label
    .startAnimate({ duration: 360, easing: E.easeIn })
    .setOpacity(DIM_OPACITY)
    .endAnimate();
}

function focusDoor(i: number, delay: number) {
  paintFocusShape(doors[i].rect, delay, 2.2);
}

// Highlight one lock on a door per STYLE.md §1.1.
function focusLock(doorIdx: number, slotIdx: number, delay: number) {
  paintFocusShape(doors[doorIdx].locks[slotIdx], delay, 1.6);
  paintFocusLabel(doors[doorIdx].lockTexts[slotIdx], delay);
}

sd.main(async () => {
  const setup: sd.SDNode[] = [
    ...doors.map((d) => d.rect),
    ...doors.flatMap((d) => d.locks),
    ...doors.flatMap((d) => d.lockTexts),
    ...keyCols.flatMap((k) => [k.top, k.bot]),
    ...keyCols.flatMap((k) => [k.topLabel, k.botLabel]),
    ...keyCols.map((k) => k.bracket),
  ];
  setup.forEach((el, i) => {
    // STYLE.md §6.1: enter fade ≥ 320ms for nodes/shapes.
    el.startAnimate({ delay: i * 12, duration: 360, easing: E.easeOut })
      .setOpacity(1)
      .endAnimate();
  });
  await sd.pause();

  // Demo: use the first key of the first pair, partner drops out.
  const usedPair = 0;
  const usedSlot = 0 as const;
  const droppedSlot = 1 as const;
  const usedKeyValue = keyPairs[usedPair][usedSlot];
  focusKey(usedPair, usedSlot);
  dimKey(usedPair, droppedSlot);
  await sd.pause();

  // Doors openable with the used key come from the data, not hand-picked indices.
  // For each, also identify which specific lock slot the key opens so the highlight
  // anchors to the lock that makes this door open.
  const openableDoors = doorData
    .map(([l1, l2], i) => {
      if (l1 === usedKeyValue) return { door: i, slot: 0 };
      if (l2 === usedKeyValue) return { door: i, slot: 1 };
      return null;
    })
    .filter((x): x is { door: number; slot: number } => x !== null);
  openableDoors.forEach(({ door, slot }, k) => {
    const delay = k * 60;
    focusDoor(door, delay);
    focusLock(door, slot, delay + 80);
  });
  await sd.pause();
});
