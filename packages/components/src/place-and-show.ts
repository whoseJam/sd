import type { Group, SDNode } from "@whosejam/sd-core";

export function placeAndShow(
  group: Group,
  geometry: SDNode[],
  layout: () => void,
): void {
  const place = (index: number): void => {
    if (index === geometry.length) layout();
    else geometry[index].atStart(() => place(index + 1));
  };
  if (group.getOpacity() === 0) place(0);
  else layout();
  group.setOpacity(1);
}
