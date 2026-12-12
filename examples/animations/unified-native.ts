import * as sd from "@whosejam/sd";

sd.main(async () => {
  const shape = new sd.Circle({ r: 12, fill: sd.color().lightSkyBlue });
  const source = new sd.ArrayView({
    values: [shape, 2],
    startIndex: 1,
    x: -300,
    y: 100,
  });
  const target = new sd.ArrayView({ values: [3], startIndex: 1, x: 100, y: 0 });
  const cell = source.getCell(1);
  const pointer = new sd.ArrayPointer(target, {
    label: "same cell",
    side: "below",
  });
  new sd.ArrayBrace(source, { label: "source" }).setRange(1, 2);
  const focus = new sd.Focus();
  focus.setTarget(source);
  const plane = new sd.CoordinatePlane({
    x: -260,
    y: -170,
    width: 200,
    height: 140,
  }).setViewBox(-2, -2, 4, 4);
  await sd.pause();
  sd.animate({ duration: 600, easing: sd.easing().easeInOut }, () => {
    source.transferTo(1, target);
    pointer.setTarget(cell);
    focus.setTarget(target);
  });
  await sd.pause();
  sd.animate({ duration: 600, easing: sd.easing().easeInOut }, () => {
    target.setPosition(180, 50);
    focus.setTarget(target);
    plane.plot("quadratic", (x) => x * x);
  });
  await sd.pause();
  sd.animate({ duration: 600 }, () => source.remove());
  await sd.pause();
});
