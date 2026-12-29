import { describe, it, expect } from "vitest";
import file from "../../../../../aegis-papeis-e-permissoes.json" with { type: "json" };
import { aegisKey, fromAegis } from "./index.js";
import { PERMISSIONS, roleFor } from "../permissions/index.js";

// o arquivo que se importa no Aegis: se uma permissão mudar no UOE, ele precisa mudar junto
describe("aegis-papeis-e-permissoes.json", () => {
  const given = (name) => fromAegis("uoe", file.roles.find((r) => r.name === name).permissions.map((p) => `uoe:${p}`));

  it("tem todas as permissões do UOE e nenhuma a mais", () => {
    expect(file.permissions.map((p) => `uoe:${p}`).sort()).toEqual(PERMISSIONS.map((p) => aegisKey("uoe", p)).sort());
  });

  it("todo papel abre o painel, e admin e superadmin valem o mesmo papel no UOE", () => {
    for (const r of file.roles) expect(given(r.name)).toContain("panel.view");
    expect(roleFor(given("admin"))).toBe("admin");
    expect(roleFor(given("superadmin"))).toBe("superadmin");
    expect(given("viewer")).toEqual(["panel.view"]);
  });
});
