import { readDocument, writeDocument, withDataTransaction } from "./document-store";
import path from "path";
import { currentHHMMBrasilia, currentWeekdayBrasilia } from "./timezone";

export type AdAccount = {
  id: string;
  name: string;
  platform: "meta" | "google";
};

export type FunnelType = "leads" | "sales" | "traffic";

export type FollowUpStep = {
  id: string;
  delayHours: number; // horas após o step anterior (ou após o primeiro contato para o step 1)
  message: string;
  label?: string;     // nome opcional para identificar o step
  messageType?: "text" | "ai" | "template"; // tipo de mensagem
  templateId?: string;                       // id do template Meta (quando messageType === "template")
  templateCategory?: "MARKETING" | "UTILITY"; // categoria para filtrar templates
  templateVariables?: Record<string, string>; // variáveis do template
};

export type AgentMedia = {
  id: string;
  name: string;                // nome curto para referenciar (ex: "tabela-precos")
  type: "image" | "video" | "document";
  url: string;
  caption?: string;
  filename?: string;           // nome exibido para documentos
  sendOnFirstContact: boolean; // dispara quando o lead entra em contato pela primeira vez
};

export type KnowledgeBaseDoc = {
  id: string;
  name: string;       // nome exibido (ex: "Tabela de Produtos")
  filename: string;   // nome original do arquivo
  content: string;    // texto extraído do PDF/TXT
  uploadedAt: number;
};

export type AvisoRecipient = {
  id: string;        // uuid gerado no cliente
  label: string;     // ex: "Gestor", "Grupo Vendas"
  value: string;     // ex: "5511999990000" ou "120363xxxx@g.us"
  type: "phone" | "group";
};

export type AgentConfig = {
  enabled: boolean;              // Liga/desliga o agente
  followUpEnabled: boolean;      // Liga/desliga follow-ups separadamente
  name?: string;                 // Nome/rótulo do agente (ex: "Agente Vendas", "Suporte")
  geminiApiKey?: string;         // Chave Gemini (sobrescreve a global se preenchida)
  googleCalendarId?: string;     // Calendar ID do cliente (ex: "primary")
  googleRefreshToken?: string;   // OAuth refresh token do Google Calendar
  summaryPhone?: string;         // Legado — use avisos[] para novos destinatários
  avisos?: AvisoRecipient[];     // Destinatários de avisos (números e grupos WhatsApp)
  leadRecipients?: AvisoRecipient[]; // Recebe os formulários deste cliente
  leadFunnelIds?: string[];      // Outros funis cujos formulários também vão para leadRecipients
  metaSummaryTemplateName?: string; // Template Meta aprovado para avisos via API oficial (ex: "aviso2")
  followUps: FollowUpStep[];     // Sequência de follow-ups configurados
  followUpContext?: string;      // Contexto curto do negócio para a IA decidir se envia follow-up (ex: "atendimento comercial, filtrar fornecedores")
  followUpAiReviewEnabled?: boolean; // Análise opcional da conversa antes de enviar; regras determinísticas sempre se aplicam.
  followUpSendDays?: number[];    // 0=domingo...6=sábado; padrão: segunda a sexta.
  followUpSendStart?: string;     // HH:MM em America/Sao_Paulo; padrão: 09:00.
  followUpSendEnd?: string;       // HH:MM em America/Sao_Paulo; padrão: 18:00.
  followUpMaxPer7Days?: 1 | 2;    // Limite por contato/conexão; padrão: 2.
  systemPrompt?: string;         // Instruções do agente para este cliente
  whatsappConnectionId?: string; // ID da conexão WhatsApp que o agente usa
  messageWaitSeconds?: number;   // Segundos de espera para acumular mensagens (0 = desabilitado)
  mediaLibrary?: AgentMedia[];   // Fotos, vídeos e documentos que o agente pode disparar
  splitMessages?: boolean;       // Divide respostas longas em múltiplas mensagens
  maxMessageLength?: number;     // Máx. de caracteres por mensagem (padrão: 300)
  splitMessageDelaySeconds?: number; // Intervalo entre cada mensagem dividida (padrão: 1.5s)
  aiResumeKeyword?: string;      // Palavra-chave enviada pelo gestor para reativar a IA (ex: "atendimento finalizado")
  testPhone?: string;            // Número de teste: quando preenchido, a IA responde APENAS este número
  ignoredPhones?: string[];      // Números que nunca recebem resposta/follow-up automático deste agente
  knowledgeBase?: KnowledgeBaseDoc[]; // Documentos PDF/TXT que a IA pode consultar
  spreadsheetId?: string;        // ID da planilha do Google Sheets vinculada ao agente
  spreadsheetName?: string;      // Nome da planilha (exibição)
  sheetTabName?: string;         // Legado — aba única; use sheetMappings para múltiplas abas
  sheetMappings?: SheetTabMapping[]; // Mapeamento tipo-de-reserva → aba da planilha
  appsScriptUrl?: string;        // URL do Google Apps Script para preenchimento da planilha (gratuito, sem OAuth)

  // ── Resumo diário ── envia pra avisos[] (mesmos destinatários do enviar_resumo)
  // um resumo de todas as conversas do dia, no horário configurado.
  dailySummaryEnabled?: boolean;      // Liga/desliga o resumo diário
  dailySummaryTime?: string;          // "HH:MM" — horário de disparo (ex: "17:00")
  dailySummaryLastSentDate?: string;  // "AAAA-MM-DD" — evita reenviar no mesmo dia

  // ── Reativação automática da IA ── só funciona se aiAutoResumeEnabled=true;
  // se não estiver marcado, a IA pausada continua pausada até reativação manual.
  aiAutoResumeEnabled?: boolean;
  aiAutoResumeMode?: "duration" | "midnight"; // "duration" = X horas depois de pausar; "midnight" = reativa tudo à meia-noite
  aiAutoResumeHours?: number;          // usado quando aiAutoResumeMode === "duration"

  // ── Modo só saudação ── manda a saudação abaixo (por código, não pela IA —
  // instruir o modelo a "não responder mais nada" via prompt não é confiável)
  // na primeira mensagem de cada conversa nova, e já pausa a IA em seguida.
  // Nenhuma mensagem depois disso recebe resposta automática.
  greetingOnlyMode?: boolean;
  greetingOnlyMessage?: string;

  // ── Horário de atendimento ── fora dos dias/horário marcados, a IA fica em
  // silêncio (mesmo comportamento de enabled=false) — a mensagem continua
  // sendo salva e aparece no Inbox normalmente, só não recebe resposta
  // automática. Desligado (ou sem os campos abaixo) = sem restrição, IA ativa
  // 24h, comportamento idêntico ao de antes desta feature existir.
  businessHoursEnabled?: boolean;
  businessHoursStart?: string;   // "HH:MM"
  businessHoursEnd?: string;     // "HH:MM"
  businessHoursDays?: number[];  // 0=domingo...6=sábado
};

export type SheetTabMapping = {
  tipo: string;    // ex: "hospedagem", "day_use" (slug interno)
  label: string;   // ex: "Hospedagem", "Day Use" (exibição e valor para a IA)
  tabName: string; // nome exato da aba no Google Sheets
};

export type Client = {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  sessionVersion?: number;
  logoUrl?: string;
  color: string;
  cplTarget: number;
  funnelType: FunnelType;
  trackingFunnelId?: string;
  adAccounts: AdAccount[];
  whatsappPhone?: string;
  pixelId?: string;             // ID do pixel Meta (fbq browser + CAPI)
  capiToken?: string;           // Token de Conversão da API (gerado no Gerenciador de Eventos → Dataset)
  capiTestEventCode?: string;   // Código temporário da aba "Testar eventos" do Gerenciador de Eventos — só preencher durante testes, remover depois
  googleAdsId?: string;         // ID de conta Google Ads  (ex: AW-123456789)
  googleConvLabel?: string;     // Label de conversão Google Ads (ex: AbCdEfGhI)
  googleConversions?: import("./google-conversion-plan").GoogleConversionSettings;
  kanbanAgentEnabled?: boolean; // Agente IA de CRM ativo (default: true se anthropicApiKey configurado)
  kanbanAgentPrompt?: string;   // Prompt configurável que guia quando mover/pular um lead no Kanban
  enabledSystems?: string[];    // Slugs de AVAILABLE_SYSTEMS (src/lib/systems.ts) habilitados pra este cliente
  metaPageId?: string;          // ID da página do Facebook (para Lead Ads — vincula leads ao cliente certo)
  agentConfig?: AgentConfig;    // Configuração do agente principal (retrocompat)
  agentConfigs?: AgentConfig[]; // Lista de agentes — um por conexão WhatsApp
};

export type AppConfig = {
  manager: { email: string; passwordHash: string };
  backupDriveFolderId?: string;
  backupGoogleClientId?: string;
  backupGoogleClientSecret?: string;
  backupGoogleRefreshToken?: string;
  metaToken: string;
  metaAppId?: string;
  metaAppSecret?: string;
  appBaseUrl?: string;
  anthropicApiKey?: string;
  geminiApiKey?: string;         // Chave global do Gemini (usada quando cliente não tem a própria)
  googleClientId?: string;       // Credencial legada das agendas e planilhas; preservar conexões existentes.
  googleClientSecret?: string;
  nexoGoogleClientId?: string;   // Aplicativo exclusivo da Nexo para Ads e backup, independente das agendas.
  nexoGoogleClientSecret?: string;
  googleAdsDeveloperToken?: string;  // Legado preservado no arquivo; a integração atual não depende desse token.
  googleAdsRefreshToken?: string;    // OAuth refresh token (escopo adwords) — conexão única p/ toda a agência, nunca exposto ao browser
  googleAdsOAuthClientId?: string;   // Vincula o token ao aplicativo que recebeu a autorização.
  googleConversionsRefreshToken?: string; // Autorização separada, somente Data Manager; nunca enviada ao navegador.
  googleConversionsOAuthClientId?: string;
  googleAdsLoginCustomerId?: string; // ID da conta MCC/gerenciadora (sem hífen), opcional
  agentCronSecret?: string;      // Secret para proteger o endpoint de cron
  masterPhone?: string;              // Número master: recebe notificações do sistema (com DDI, só dígitos)
  masterConnectionId?: string;       // ID da FunnelConnection usada para enviar mensagens do sistema
  // Campos usados SOMENTE quando a conexão master é Meta (API Oficial)
  masterMetaTemplateBriefing?: string;  // Nome do template aprovado para notificação de briefing
  masterMetaLanguage?: string;          // Código de idioma do template (ex: pt_BR)
  // Evolution API Server
  evolutionServer?: string;             // URL base do servidor Evolution API (ex: https://evo.meuservidor.com)
  evolutionAdminKey?: string;           // apikey global (admin) — cria/gerencia instâncias
};

const DATA_DIR = path.join(process.cwd(), "data");


async function readJsonFile<T>(file: string, fallback: T): Promise<T> {
  return (await readDocument<T>(file, fallback));
}

export async function getClients(): Promise<Client[]> {
  return (await readJsonFile<{ clients: Client[] }>("clients.json", { clients: [] })).clients;
}

export async function getClientById(id: string): Promise<Client | undefined> {
  return (await getClients()).find((c) => c.id === id);
}

/** Retorna o AgentConfig correto para uma conexão específica.
 *  Procura em agentConfigs primeiro, depois cai no agentConfig padrão. */
export function getAgentConfigForConnection(
  client: Client,
  connectionId?: string | null
): AgentConfig | undefined {
  if (connectionId) {
    const specific = client.agentConfigs?.find(
      (c) => c.whatsappConnectionId === connectionId
    );
    if (specific) return specific;
    // Cliente já usa config por conexão (agentConfigs[] não vazio) — uma conexão
    // NOVA sem config própria não deve herdar o agentConfig legado de OUTRA
    // conexão do mesmo cliente. Sem essa checagem, um número recém-adicionado
    // "puxava" a config antiga/genérica do cliente (podendo vir com enabled:true
    // mesmo nunca tendo sido configurada pra esse número específico).
    if (client.agentConfig?.whatsappConnectionId === connectionId) {
      return client.agentConfig;
    }
    if ((client.agentConfigs && client.agentConfigs.length > 0)
      || client.agentConfig?.whatsappConnectionId) {
      return undefined;
    }
  }
  return client.agentConfig;
}

/** Verifica se agora (horário de Brasília) está dentro do horário de
 *  atendimento configurado. Sem restrição configurada = sempre true (IA ativa
 *  24h, comportamento de antes desta feature existir). */
export function isWithinBusinessHours(cfg?: AgentConfig): boolean {
  if (!cfg?.businessHoursEnabled) return true;
  const days = cfg.businessHoursDays ?? [];
  if (days.length === 0) return false; // ligado sem nenhum dia marcado = fechado o tempo todo
  if (!days.includes(currentWeekdayBrasilia())) return false;
  const hhmm = currentHHMMBrasilia();
  const start = cfg.businessHoursStart ?? "00:00";
  const end = cfg.businessHoursEnd ?? "23:59";
  if (start <= end) return hhmm >= start && hhmm <= end;
  return hhmm >= start || hhmm <= end; // faixa que cruza a meia-noite (ex: 22:00–06:00)
}

/** Salva o AgentConfig para uma conexão específica (espelha getAgentConfigForConnection).
 *  Com connectionId, faz upsert em agentConfigs[]; sem connectionId, salva no agentConfig padrão. */
export async function upsertAgentConfigForConnection(
  client: Client,
  connectionId: string | null | undefined,
  updated: AgentConfig
): Promise<void> {
  return withDataTransaction(async () => {
  const fresh = await getClientById(client.id);
  if (!fresh) throw new Error("Cliente não encontrado.");
  client = fresh;
  if (connectionId) {
    const existing = client.agentConfigs ?? [];
    const idx = existing.findIndex((c) => c.whatsappConnectionId === connectionId);
    const newConfigs = [...existing];
    if (idx >= 0) newConfigs[idx] = updated;
    else newConfigs.push({ ...updated, whatsappConnectionId: connectionId });
    (await patchClient(client.id, { agentConfigs: newConfigs }));
  } else {
    (await patchClient(client.id, { agentConfig: updated }));
  }
  });
}

/**
 * Repointa o whatsappConnectionId de um AgentConfig (órfão ou em uso em outra
 * conexão) para uma conexão nova — preserva todo o resto da config (prompt,
 * follow-ups, base de conhecimento etc.), sem perda de dados. O agente é uma
 * entidade própria identificada pelo seu whatsappConnectionId atual; não fica
 * preso ao ciclo de vida da sessão (que pode ser excluída/recriada a qualquer
 * momento) — o gestor escolhe explicitamente (tela de Vincular) qual agente
 * mover pra cá, identificado pelo seu whatsappConnectionId antigo.
 */
export async function migrateAgentConfigByOldConnectionId(
  clientId: string,
  oldConnectionId: string,
  newConnectionId: string
): Promise<boolean> {
  const client = (await getClients()).find((c) => c.id === clientId);
  if (!client) return false;

  const configs = client.agentConfigs ?? [];
  const idx = configs.findIndex((c) => c.whatsappConnectionId === oldConnectionId);
  if (idx >= 0) {
    const newConfigs = [...configs];
    newConfigs[idx] = { ...newConfigs[idx], whatsappConnectionId: newConnectionId };
    (await patchClient(client.id, { agentConfigs: newConfigs }));
    return true;
  }

  if (client.agentConfig?.whatsappConnectionId === oldConnectionId) {
    (await patchClient(client.id, { agentConfig: { ...client.agentConfig, whatsappConnectionId: newConnectionId } }));
    return true;
  }

  return false;
}

/** Inclui agentes legados de outras conexões, com prioridade para a configuração
 *  específica quando os dois formatos descrevem a mesma conexão. */
export function getAllAgentConfigs(client: Client): AgentConfig[] {
  const raw = [...(client.agentConfigs ?? []), ...(client.agentConfig ? [client.agentConfig] : [])];

  // Se algum entry tem whatsappConnectionId, descarta os que não têm (são entradas órfãs/legado)
  const withConn = raw.filter((cfg) => !!cfg.whatsappConnectionId);
  const source = withConn.length > 0 ? withConn : raw;

  // Deduplica por whatsappConnectionId, depois por name como fallback
  const seenConn = new Set<string>();
  const seenName = new Set<string>();
  return source.filter((cfg) => {
    if (cfg.whatsappConnectionId) {
      if (seenConn.has(cfg.whatsappConnectionId)) return false;
      seenConn.add(cfg.whatsappConnectionId);
    } else if (cfg.name) {
      if (seenName.has(cfg.name)) return false;
      seenName.add(cfg.name);
    }
    return true;
  });
}

export async function getClientByEmail(email: string): Promise<Client | undefined> {
  return (await getClients()).find((c) => c.email.toLowerCase() === email.toLowerCase());
}

export async function saveClients(clients: Client[]) {
  return withDataTransaction(async () => {
  await writeDocument("clients.json", { clients });

  });
}

export async function upsertClient(client: Client) {
  return withDataTransaction(async () => {
  const all = (await getClients());
  const idx = all.findIndex((c) => c.id === client.id);
  if (idx >= 0) all[idx] = client;
  else all.push(client);
  (await saveClients(all));

  });
}

export async function patchClient(id: string, patch: Partial<Omit<Client, "id">>): Promise<Client | null> {
  return withDataTransaction(async () => {
    const all = await getClients();
    const index = all.findIndex(client => client.id === id);
    if (index < 0) return null;
    const sessionVersion = patch.passwordHash && patch.passwordHash !== all[index].passwordHash ? (all[index].sessionVersion ?? 0) + 1 : (all[index].sessionVersion ?? 0);
    all[index] = { ...all[index], ...patch, sessionVersion, id };
    await saveClients(all);
    return all[index];
  });
}

export async function patchAgentConfigForConnection(clientId: string, connectionId: string | null | undefined, patch: Partial<AgentConfig>): Promise<void> {
  await withDataTransaction(async () => {
    const client = await getClientById(clientId);
    if (!client) throw new Error("Cliente não encontrado.");
    const current = getAgentConfigForConnection(client, connectionId);
    if (!current) throw new Error("Agente não encontrado para a conexão.");
    await upsertAgentConfigForConnection(client, connectionId, { ...current, ...patch });
  });
}

export async function deleteClient(id: string) {
  return withDataTransaction(async () => {
  (await saveClients((await getClients()).filter((c) => c.id !== id)));

  });
}

const DEFAULT_CONFIG: AppConfig = {
  manager: { email: process.env.MANAGER_EMAIL ?? "admin@trafegopago.com", passwordHash: "" },
  metaToken: "",
};

export async function getConfig(): Promise<AppConfig> {
  const cfg = (await readJsonFile<AppConfig>("config.json", DEFAULT_CONFIG));
  // Garante que manager sempre existe (volume vazio ou config corrompida)
  if (!cfg.manager) cfg.manager = DEFAULT_CONFIG.manager;
  return cfg;
}

export async function saveConfig(config: AppConfig) {
  return withDataTransaction(async () => {
  await writeDocument("config.json", config);

  });
}
