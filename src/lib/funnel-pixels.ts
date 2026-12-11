import { readDocument, writeDocument, withDataTransaction } from "./document-store";
import { getClientById } from "./clients";
import { getFunnelById, getFunnels } from "./funnels";
import { isMetaAccessToken } from "./client-settings";

/**
 * Pixel próprio de um funil, para quando um produto do mesmo cliente usa outro
 * pixel. Funil sem registro aqui continua no pixel do cliente.
 * Fica num documento à parte para a chave nunca ir junto com a lista de funis.
 */
type FunnelPixel = { clientId: string; pixelId: string; capiToken?: string };

const FILE = "funnel-pixels.json";
const load = () => readDocument<Record<string, FunnelPixel>>(FILE, {});

export type MetaDestination = { pixelId: string; capiToken?: string; testEventCode?: string };
export type FunnelPixelRow = { funnelId: string; name: string; pixelId: string; hasCapiToken: boolean };

/** Para qual pixel vão os eventos dos leads deste cliente neste funil. */
export async function metaDestination(clientId: string, funnelId?: string | null): Promise<MetaDestination | null> {
  const client = await getClientById(clientId);
  if (!client) return null;
  const own = funnelId ? (await load())[funnelId] : undefined;
  if (own && own.clientId === clientId) {
    // O código de teste pertence ao pixel do cliente, por isso não segue junto.
    return { pixelId: own.pixelId, capiToken: own.capiToken || client.capiToken, testEventCode: undefined };
  }
  if (!client.pixelId) return null;
  return { pixelId: client.pixelId, capiToken: client.capiToken, testEventCode: client.capiTestEventCode || undefined };
}

/** Lista para a tela de configurações. A chave em si nunca sai do servidor. */
export async function listFunnelPixels(clientId: string): Promise<FunnelPixelRow[]> {
  const saved = await load();
  return (await getFunnels())
    .filter((funnel) => funnel.clientId === clientId)
    .map((funnel) => {
      const own = saved[funnel.id]?.clientId === clientId ? saved[funnel.id] : undefined;
      return { funnelId: funnel.id, name: funnel.name, pixelId: own?.pixelId ?? "", hasCapiToken: !!own?.capiToken };
    });
}

/** Salva o pixel de um funil. Pixel vazio devolve o funil ao pixel do cliente. */
export async function saveFunnelPixel(clientId: string, input: unknown): Promise<void> {
  const body = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const funnelId = typeof body.funnelId === "string" ? body.funnelId : "";
  if (!funnelId || (await getFunnelById(funnelId))?.clientId !== clientId) throw Error("Escolha um funil deste cliente.");
  const pixelId = typeof body.pixelId === "string" ? body.pixelId.trim() : "";
  if (pixelId && !/^\d{10,20}$/.test(pixelId)) throw Error("O ID do pixel tem só números.");
  const token = typeof body.capiToken === "string" ? body.capiToken.trim() : "";
  if (token && !isMetaAccessToken(token)) throw Error("Chave de conversão inválida: cole o token gerado no Gerenciador de Eventos (começa com EA).");

  await withDataTransaction(async () => {
    const all = await load();
    if (!pixelId) {
      delete all[funnelId];
    } else {
      // A chave é do pixel: se o pixel mudar, a chave antiga não vai junto.
      const kept = all[funnelId]?.pixelId === pixelId ? all[funnelId].capiToken : undefined;
      const capiToken = token || kept;
      all[funnelId] = { clientId, pixelId, ...(capiToken ? { capiToken } : {}) };
    }
    await writeDocument(FILE, all);
  });
}
