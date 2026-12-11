import { beforeEach, describe, expect, it, vi } from "vitest";

const store = new Map<string, unknown>();
vi.mock("../document-store", () => ({
  readDocument: async (name: string, fallback: unknown) => structuredClone(store.get(name) ?? fallback),
  writeDocument: async (name: string, value: unknown) => { store.set(name, structuredClone(value)); },
  withDataTransaction: async <T>(operation: () => Promise<T>) => operation(),
}));
vi.mock("../clients", () => ({
  getClientById: async (id: string) => (id === "agency" ? { id, pixelId: "111111111111111", capiToken: "client-token", capiTestEventCode: "TEST9" } : undefined),
}));
const funnels = [
  { id: "main", name: "Principal", clientId: "agency", columns: [] },
  { id: "dentists", name: "Site Dentistas", clientId: "agency", columns: [] },
  { id: "other", name: "De outro cliente", clientId: "someone-else", columns: [] },
];
vi.mock("../funnels", () => ({
  getFunnels: async () => funnels,
  getFunnelById: async (id: string) => funnels.find((funnel) => funnel.id === id),
}));

import { listFunnelPixels, metaDestination, saveFunnelPixel } from "../funnel-pixels";

const token = `EA${"a".repeat(60)}`;
beforeEach(() => store.clear());

describe("pixel por funil", () => {
  it("mantém o pixel do cliente nos funis sem pixel próprio", async () => {
    await saveFunnelPixel("agency", { funnelId: "dentists", pixelId: "222222222222222" });
    expect(await metaDestination("agency", "main")).toEqual({ pixelId: "111111111111111", capiToken: "client-token", testEventCode: "TEST9" });
    expect(await metaDestination("agency", null)).toEqual({ pixelId: "111111111111111", capiToken: "client-token", testEventCode: "TEST9" });
  });

  it("usa o pixel do funil, com a chave dele quando houver", async () => {
    await saveFunnelPixel("agency", { funnelId: "dentists", pixelId: "222222222222222" });
    expect(await metaDestination("agency", "dentists")).toEqual({ pixelId: "222222222222222", capiToken: "client-token", testEventCode: undefined });
    await saveFunnelPixel("agency", { funnelId: "dentists", pixelId: "222222222222222", capiToken: token });
    expect((await metaDestination("agency", "dentists"))?.capiToken).toBe(token);
  });

  it("guarda a chave ao salvar sem repetir, e a descarta se o pixel mudar", async () => {
    await saveFunnelPixel("agency", { funnelId: "dentists", pixelId: "222222222222222", capiToken: token });
    await saveFunnelPixel("agency", { funnelId: "dentists", pixelId: "222222222222222", capiToken: "" });
    expect((await metaDestination("agency", "dentists"))?.capiToken).toBe(token);
    await saveFunnelPixel("agency", { funnelId: "dentists", pixelId: "333333333333333" });
    expect((await metaDestination("agency", "dentists"))?.capiToken).toBe("client-token");
  });

  it("volta ao pixel do cliente quando o campo é apagado", async () => {
    await saveFunnelPixel("agency", { funnelId: "dentists", pixelId: "222222222222222" });
    await saveFunnelPixel("agency", { funnelId: "dentists", pixelId: "" });
    expect((await metaDestination("agency", "dentists"))?.pixelId).toBe("111111111111111");
  });

  it("recusa funil de outro cliente, pixel inválido e senha no lugar da chave", async () => {
    await expect(saveFunnelPixel("agency", { funnelId: "other", pixelId: "222222222222222" })).rejects.toThrow("funil deste cliente");
    await expect(saveFunnelPixel("agency", { funnelId: "dentists", pixelId: "abc" })).rejects.toThrow("só números");
    await expect(saveFunnelPixel("agency", { funnelId: "dentists", pixelId: "222222222222222", capiToken: "minha-senha-123" })).rejects.toThrow("Chave de conversão inválida");
    expect(store.size).toBe(0);
  });

  it("nunca devolve a chave para a tela", async () => {
    await saveFunnelPixel("agency", { funnelId: "dentists", pixelId: "222222222222222", capiToken: token });
    const rows = await listFunnelPixels("agency");
    expect(rows).toEqual([
      { funnelId: "main", name: "Principal", pixelId: "", hasCapiToken: false },
      { funnelId: "dentists", name: "Site Dentistas", pixelId: "222222222222222", hasCapiToken: true },
    ]);
    expect(JSON.stringify(rows)).not.toContain(token);
  });
});
