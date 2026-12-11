import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { NextRequest } from "next/server";

const store = new Map<string, unknown>();
vi.mock("../document-store", () => ({
  readDocument: async (name: string, fallback: unknown) => structuredClone(store.get(name) ?? fallback),
  writeDocument: async (name: string, value: unknown) => { store.set(name, structuredClone(value)); },
  withDataTransaction: async <T>(operation: () => Promise<T>) => operation(),
}));
vi.mock("../clients", () => ({
  getClientById: async (id: string) => (id === "agency" ? { id, pixelId: "111111111111111", capiToken: "client-token" } : undefined),
  getConfig: async () => ({}),
}));
vi.mock("../funnels", () => ({
  getFunnels: async () => [{ id: "dentists", name: "Site Dentistas", clientId: "agency", columns: [] }],
  getFunnelById: async (id: string) => (id === "dentists" ? { id, name: "Site Dentistas", clientId: "agency", columns: [] } : undefined),
}));

import { OPTIONS, POST } from "../../app/api/wh/[id]/evento/route";
import { authorizeApi, isPublicApi } from "../api-access";

const sha = (value: string) => createHash("sha256").update(value).digest("hex");
const meta = vi.fn(async (_url: string, _init: { body: string }) => new Response(JSON.stringify({ events_received: 1 }), { status: 200 }));
const event = {
  consent: true, event_name: "FormStart", event_id: "nx-0f8fad5b-d9cb-469f-a165-70867728950e",
  event_source_url: "https://nexoexperts.com.br/dentistas/",
};
const send = (body: unknown, ip = "203.0.113.7", id = "wh1") => POST(
  new NextRequest(`https://example.test/api/wh/${id}/evento`, {
    method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": ip, "user-agent": "Navegador de teste" }, body: JSON.stringify(body),
  }),
  { params: Promise.resolve({ id }) },
);

beforeEach(() => {
  store.clear();
  store.set("webhooks.json", [{ id: "wh1", clientId: "agency", funnelId: "dentists", active: true }]);
  store.set("funnel-pixels.json", { dentists: { clientId: "agency", pixelId: "222222222222222", capiToken: "funnel-token" } });
  meta.mockClear();
  vi.stubGlobal("fetch", meta);
});

describe("eventos do site pelo servidor", () => {
  it("manda o evento ao pixel do funil com os dados do navegador", async () => {
    const response = await send({
      ...event, fbp: "fb.1.1700000000000.123456", fbc: `fb.1.${Date.now()}.CliqueDoAnuncio`, external_id: sha("visitante"),
      user_data: { ph: sha("5544900000000"), em: "sem-hash@example.test" }, custom_data: { content_category: "Facetas" },
    });
    expect(await response.json()).toEqual({ received: true });
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(meta.mock.calls[0][0]).toContain("/222222222222222/events");
    const sent = JSON.parse(meta.mock.calls[0][1].body);
    expect(sent.access_token).toBe("funnel-token");
    expect(sent.data[0]).toMatchObject({
      event_name: "FormStart", event_id: event.event_id, action_source: "website",
      event_source_url: event.event_source_url, custom_data: { content_category: "Facetas" },
    });
    expect(sent.data[0].user_data).toMatchObject({
      fbp: "fb.1.1700000000000.123456", client_ip_address: "203.0.113.7", client_user_agent: "Navegador de teste",
      external_id: [sha("visitante")], ph: sha("5544900000000"), country: sha("br"),
    });
    expect(sent.data[0].user_data.fbc).toContain(".CliqueDoAnuncio");
    expect(sent.data[0].user_data.em).toBeUndefined(); // contato só entra em hash
  });

  it("recusa Lead, código inválido, quem não autorizou e endereço desconhecido", async () => {
    expect((await send({ ...event, event_name: "Lead" })).status).toBe(400);
    expect((await send({ ...event, event_id: "curto" })).status).toBe(400);
    expect((await send({ ...event, consent: false })).status).toBe(400);
    expect((await send({ ...event, event_source_url: "javascript:alert(1)" })).status).toBe(400);
    expect((await send(event, "203.0.113.7", "nao-existe")).status).toBe(404);
    expect(meta).not.toHaveBeenCalled();
    expect(OPTIONS().status).toBe(204);
  });

  it("o site chama sem login, como o formulário", async () => {
    for (const method of ["OPTIONS", "POST"]) {
      expect(await authorizeApi(new NextRequest("https://example.test/api/wh/wh1/evento", { method }))).toBeNull();
    }
    expect(isPublicApi("/api/wh/wh1/evento/outra")).toBe(false);
    expect(isPublicApi("/api/wh/wh1/outra")).toBe(false);
  });

  it("limita uma rajada vinda do mesmo endereço", async () => {
    for (let i = 0; i < 60; i++) expect((await send(event, "198.51.100.9")).status).toBe(200);
    expect((await send(event, "198.51.100.9")).status).toBe(429);
    expect((await send(event, "198.51.100.10")).status).toBe(200);
  });
});
