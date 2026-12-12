import fs from "node:fs";
import path from "node:path";

export interface AuthoringConfiguration {
  profile: string;
  defaults: {
    group: {
      layoutBox: { x: number; y: number; width: number; height: number } | null;
    };
    coordinate: {
      width: number;
      height: number;
      viewBox: [number, number, number, number];
      axisCrossing: "zero" | "edges" | "center";
      ticks: boolean;
      labels: boolean;
      arrows: boolean;
    };
  };
}
interface DefaultsCatalog {
  schema: number;
  snapshots: Record<string, string>;
  profiles: Record<string, AuthoringConfiguration["defaults"]>;
  overrides: Record<string, string>;
}
export function readAuthoringDefaults(
  archiveRoot: string,
  snapshot: string,
  source: string,
): AuthoringConfiguration {
  const catalog = JSON.parse(
    fs.readFileSync(path.join(archiveRoot, "authoring-defaults.json"), "utf8"),
  ) as DefaultsCatalog;
  if (catalog.schema !== 1)
    throw new Error("Unsupported authoring-defaults schema");
  const profile =
    catalog.overrides[snapshot + "/" + source] ?? catalog.snapshots[snapshot];
  const defaults = catalog.profiles[profile];
  const coordinate = defaults?.coordinate;
  if (
    !coordinate ||
    !Array.isArray(coordinate.viewBox) ||
    coordinate.viewBox.length !== 4 ||
    ![coordinate.width, coordinate.height, ...coordinate.viewBox].every(
      Number.isFinite,
    ) ||
    coordinate.width <= 0 ||
    coordinate.height <= 0 ||
    coordinate.viewBox[2] <= 0 ||
    coordinate.viewBox[3] <= 0 ||
    !["zero", "edges", "center"].includes(coordinate.axisCrossing) ||
    typeof coordinate.ticks !== "boolean" ||
    typeof coordinate.labels !== "boolean" ||
    typeof coordinate.arrows !== "boolean"
  )
    throw new Error(`Invalid authoring defaults for ${snapshot}/${source}`);
  const group = defaults.group;
  if (
    !group ||
    (group.layoutBox !== null &&
      (!group.layoutBox ||
        ![
          group.layoutBox.x,
          group.layoutBox.y,
          group.layoutBox.width,
          group.layoutBox.height,
        ].every(Number.isFinite) ||
        group.layoutBox.width <= 0 ||
        group.layoutBox.height <= 0))
  )
    throw new Error(`Invalid group defaults for ${snapshot}/${source}`);
  return { profile, defaults };
}
export function authoringScript(configuration: AuthoringConfiguration): string {
  const defaults = JSON.stringify(configuration.defaults).replaceAll(
    "<",
    "\\u003c",
  );
  return `<script>window.sdHistoricalAuthoring=Object.assign({},sd.pmake,sd.pmake.withDefaults(${defaults}));</script>`;
}
