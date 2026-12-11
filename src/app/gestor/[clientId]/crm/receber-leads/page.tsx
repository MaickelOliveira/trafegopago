import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getAgentConfigForConnection, getClientById } from "@/lib/clients";
import { getLiveConnectionsForClient } from "@/lib/connection-metrics";
import { getFunnels } from "@/lib/funnels";
import { getFunnelForConnection } from "@/lib/lead-context";
import { LeadRecipientsForm } from "./LeadRecipientsForm";

export default async function ReceiveLeadsPage({ params }: { params: Promise<{ clientId: string }> }) {
  if ((await getSession())?.role !== "manager") redirect("/login");
  const { clientId } = await params;
  const client = await getClientById(clientId);
  if (!client) redirect("/gestor");

  const funnels = (await getFunnels()).filter(funnel => funnel.clientId === clientId);
  const connections = await Promise.all((await getLiveConnectionsForClient(clientId)).map(async connection => {
    const config = getAgentConfigForConnection(client, connection.id);
    const own = await getFunnelForConnection(clientId, connection.id);
    return {
      id: connection.id,
      type: connection.type,
      label: [connection.phone || connection.id, connection.funnelName].filter(Boolean).join(" · "),
      recipients: config?.leadRecipients ?? [],
      funnelIds: config?.leadFunnelIds ?? [],
      otherFunnels: funnels.filter(funnel => funnel.id !== own?.id).map(({ id, name }) => ({ id, name })),
    };
  }));

  return (
    <main className="mx-auto w-full max-w-3xl space-y-5 px-4 py-6 sm:px-8">
      <Link href={`/gestor/${encodeURIComponent(clientId)}/crm`} className="text-sm font-semibold text-blue-700 hover:underline">
        ← Voltar ao CRM
      </Link>
      <div>
        <p className="text-sm text-slate-500">{client.name}</p>
        <h1 className="text-2xl font-bold text-slate-900">Receber leads</h1>
        <p className="mt-1 text-sm text-slate-600">Escolha quem recebe os leads de formulário deste funil. Quando alguém envia o formulário, o aviso inclui as respostas e o link para conversar pelo WhatsApp. O envio funciona mesmo com a IA desligada.</p>
      </div>
      {connections.length ? <LeadRecipientsForm key={clientId} clientId={clientId} connections={connections} /> : (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
          <p>Conecte um WhatsApp deste cliente para adicionar destinatários.</p>
          <Link href="/gestor/whatsapp" className="mt-2 inline-block font-semibold text-blue-700 hover:underline">Conectar WhatsApp</Link>
        </div>
      )}
    </main>
  );
}
