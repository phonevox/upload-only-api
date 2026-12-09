import { describe, it, expect } from "vitest";
import { appearanceSchema } from "./user.schema.js";

const ok = { v: 1, mode: "system", preset: "lima-violeta", base: { bgDark: "#121314", bgLight: "#F3F1EC", c30: "#b7a4ff", c10: "#c3f26b" }, font: "jetbrains-mono" };

describe("appearanceSchema", () => {
  it("aceita o formato v1 e normaliza hex para minúsculo", () => {
    const r = appearanceSchema.safeParse({ ...ok, advanced: { dark: { surface: "#1A1B1D" }, light: {} } });
    expect(r.success).toBe(true);
    expect(r.data.base.bgLight).toBe("#f3f1ec");
    expect(r.data.advanced.dark.surface).toBe("#1a1b1d");
  });
  it("recusa cor fora de #rrggbb", () => expect(appearanceSchema.safeParse({ ...ok, base: { ...ok.base, c10: "red" } }).success).toBe(false));
  it("recusa token desconhecido no avançado", () => expect(appearanceSchema.safeParse({ ...ok, advanced: { dark: { glow: "#ffffff" } } }).success).toBe(false));
  it("recusa modo, fonte, versão e preset inválidos", () => {
    expect(appearanceSchema.safeParse({ ...ok, mode: "auto" }).success).toBe(false);
    expect(appearanceSchema.safeParse({ ...ok, font: "comic-sans" }).success).toBe(false);
    expect(appearanceSchema.safeParse({ ...ok, v: 2 }).success).toBe(false);
    expect(appearanceSchema.safeParse({ ...ok, preset: "Lima Violeta!" }).success).toBe(false);
  });
  it("recusa chaves extras no topo", () => expect(appearanceSchema.safeParse({ ...ok, extra: 1 }).success).toBe(false));
});
