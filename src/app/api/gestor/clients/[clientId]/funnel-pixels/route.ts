import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getClientById } from "@/lib/clients";
import { listFunnelPixels, saveFunnelPixel } from "@/lib/funnel-pixels";

type Params = { params: Promise<{ clientId: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
  if ((await getSession())?.role !== "manager") return NextResponse.json({ error: "Não autorizado" }, { status: 403 });
  const { clientId } = await params;
  if (!await getClientById(clientId)) return NextResponse.json({ error: "Cliente não encontrado" }, { status: 404 });
  return NextResponse.json(await listFunnelPixels(clientId));
}

export async function PUT(req: NextRequest, { params }: Params) {
  if ((await getSession())?.role !== "manager") return NextResponse.json({ error: "Não autorizado" }, { status: 403 });
  const { clientId } = await params;
  if (!await getClientById(clientId)) return NextResponse.json({ error: "Cliente não encontrado" }, { status: 404 });
  try {
    await saveFunnelPixel(clientId, await req.json());
    return NextResponse.json(await listFunnelPixels(clientId));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Não foi possível salvar." }, { status: 400 });
  }
}
