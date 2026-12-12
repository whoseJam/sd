import { vi } from "vitest";

globalThis.requestAnimationFrame = () => 0;
vi.mock("@/interact/init", () => ({ init: () => {} }));
