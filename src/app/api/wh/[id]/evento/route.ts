import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { NextRequest, NextResponse } from "next/server";
import { getFunnelById } from "@/lib/funnels";
import { metaDestination } from "@/lib/funnel-pixels";
import { sendCapiEvent } from "@/lib/meta-capi";
import { parseFbc } from "@/lib/meta-fbc";
import { getWebhookById } from "@/lib/webhooks";

export const dynamic = "force-dynamic";

/**
 * Eventos de navegação de uma página de venda, repassados à API de Conversões do funil
 * do webhook. A chave da Meta fica aqui; o site manda o mesmo event_id do Pixel.
 * URL: /api/wh/{webhookId}/evento
 */
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};
// O Lead não entra aqui: ele sai junto com o envio do formulário.
const EVENTS = ["PageView", "ViewContent", "FormStart", "ProjectStepCompleted", "SelectApplication", "EngagedView"];
const HASH = /^[a-f0-9]{64}$/;
const recent = new Map<string, number[]>();

function withinLimit(ip: string, now = Date.now()) {
  const times = (recent.get(ip) ?? []).filter(time => now - time < 60_000);
  if (times.length >= 60) return false;
  if (recent.size > 5000) recent.clear();
  recent.set(ip, [...times, now]);
  return true;
}

const reply = (received: boolean, status = 200) => NextResponse.json({ received }, { status, headers: CORS });
const text = (value: unknown) => (typeof value === "string" ? value : "");
const record = (value: unknown) => (value && typeof value === "object" ? value as Record<string, unknown> : {});

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const webhook = await getWebhookById(id);
  if (!webhook?.active) return reply(false, 404);

  const raw = await req.text();
  let body: Record<string, unknown>;
  try { body = record(JSON.parse(raw.length > 4096 ? "" : raw)); } catch { return reply(false, 400); }
  const eventName = text(body.event_name), eventId = text(body.event_id), page = text(body.event_source_url);
  if (body.consent !== true || !EVENTS.includes(eventName) || !/^[\w-]{16,80}$/.test(eventId) || !/^https:\/\/\S{4,500}$/.test(page)) {
    return reply(false, 400);
  }

  const address = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "";
  const clientIp = isIP(address) ? address : undefined;
  if (!withinLimit(clientIp ?? "sem-ip")) return reply(false, 429);

  const funnel = await getFunnelById(webhook.funnelId);
  if (!funnel || funnel.clientId !== webhook.clientId) return reply(false, 404);
  const destination = await metaDestination(webhook.clientId, webhook.funnelId);
  if (!destination) return reply(false);

  const fbp = text(body.fbp);
  const fbc = parseFbc(body.fbc);
  const visitor = text(body.external_id);
  const contact = record(body.user_data);
  const category = text(record(body.custom_data).content_category).slice(0, 80);
  const result = await sendCapiEvent({
    ...destination,
    eventName,
    eventId,
    eventSourceUrl: page,
    fbp: /^fb\.\d{1,2}\.\d{13}\.[\w-]{1,500}$/.test(fbp) ? fbp : undefined,
    fbclid: fbc?.fbclid,
    fbclickTimeMs: fbc?.clickTimeMs,
    clientIp,
    clientUserAgent: req.headers.get("user-agent")?.slice(0, 500) || undefined,
    extraExternalIds: HASH.test(visitor) ? [visitor] : [],
    // País da página e, de quem já enviou o formulário, o contato (só em hash).
    hashed: {
      country: createHash("sha256").update("br").digest("hex"),
      ...Object.fromEntries(["ph", "em", "fn", "ln"].filter(key => HASH.test(text(contact[key]))).map(key => [key, text(contact[key])])),
    },
    customData: category ? { content_category: category } : undefined,
  });
  return reply(result.includes("aceito pela Meta"));
}
