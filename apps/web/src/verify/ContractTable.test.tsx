// @vitest-environment happy-dom
/**
 * F6 (journey 32, 2026-12-05): the proof page's table of contracts and their source listed every Lingxi contract but
 * the founder eggs' two, so a founder's proof showed its number with no way to check the code that keeps it. They are
 * listed once the deployment record names them, and only then. The season pass and the keepsakes, deployed after it, were
 * missing the same way and are listed on the same terms.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

const record: Record<string, string> = {
  registry: "0x103d72d0f0f0d0f0f0d0f0f0d0f0f0d0f0280e99",
  founderEggs: "0x64bd153e244ffefa13973cb60fb866f7d1fd8bbd",
  founderLook: "0x7cd0a9c8a7780048e5768897bf28693b047dd954",
  seasonPass: "0x1111111111111111111111111111111111111111",
  keepsakes: "0x2222222222222222222222222222222222222222",
};
vi.mock("../game/network", () => ({ deployment: record }));
vi.mock("../game/apiBase", () => ({ API_BASE: "" }));
vi.mock("../game/sourcify", () => ({
  sourcifyState: async () => "exact",
  sourcifyPage: (a: string) => `https://sourcify.example/${a}`,
}));

async function names(): Promise<string> {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.resetModules();
  const { ContractTable } = await import("./ContractTable");
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(createElement(ContractTable, { lang: "en" })));
  const text = host.textContent ?? "";
  root.unmount();
  host.remove();
  return text;
}

describe("the proof page's contracts and their source", () => {
  it("lists FounderEggs and FounderLook when the record names them (F6)", async () => {
    const text = await names();
    expect(text).toContain("FounderEggs");
    expect(text).toContain("FounderLook");
    expect(text).toContain("PetRegistry");
  });

  it("lists SeasonPass and Keepsakes when the record names them", async () => {
    const text = await names();
    expect(text).toContain("SeasonPass");
    expect(text).toContain("Keepsakes");
  });

  it("leaves each out when the record does not name it", async () => {
    delete record.founderEggs;
    delete record.founderLook;
    delete record.seasonPass;
    delete record.keepsakes;
    const text = await names();
    expect(text).not.toContain("FounderEggs");
    expect(text).not.toContain("SeasonPass");
    expect(text).not.toContain("Keepsakes");
    expect(text).toContain("PetRegistry");
  });
});
