"use client";
import { useEffect, useState } from "react";
import { Loader2, Save } from "lucide-react";

type Row = { funnelId: string; name: string; pixelId: string; hasCapiToken: boolean };

/** Pixel só de um funil: os eventos daqueles leads vão para ele; os demais seguem no pixel do cliente. */
export function FunnelPixelSettings({ clientId }: { clientId: string }) {
  const url = `/api/gestor/clients/${encodeURIComponent(clientId)}/funnel-pixels`;
  const [rows, setRows] = useState<Row[] | null>(null);
  const [funnelId, setFunnelId] = useState("");
  const [pixelId, setPixelId] = useState("");
  const [capiToken, setCapiToken] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);

  useEffect(() => {
    let alive = true;
    fetch(url)
      .then((response) => (response.ok ? response.json() : Promise.reject()))
      .then((list: Row[]) => {
        if (!alive) return;
        const first = list.find((row) => row.pixelId) ?? list[0];
        setRows(list);
        setFunnelId(first?.funnelId ?? "");
        setPixelId(first?.pixelId ?? "");
      })
      .catch(() => { if (alive) setNotice({ error: true, text: "Não foi possível carregar os funis." }); });
    return () => { alive = false; };
  }, [url]);

  const current = rows?.find((row) => row.funnelId === funnelId);

  function choose(id: string) {
    setFunnelId(id);
    setPixelId(rows?.find((row) => row.funnelId === id)?.pixelId ?? "");
    setCapiToken("");
    setNotice(null);
  }

  async function save() {
    if (!funnelId || saving) return;
    setSaving(true);
    setNotice(null);
    try {
      const response = await fetch(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ funnelId, pixelId, capiToken }) });
      const data = await response.json();
      if (!response.ok) throw Error(data.error || "Não foi possível salvar.");
      setRows(data);
      setCapiToken("");
      setNotice({ error: false, text: pixelId.trim() ? "Pixel do funil salvo." : "O funil voltou a usar o pixel do cliente." });
    } catch (error) {
      setNotice({ error: true, text: error instanceof Error ? error.message : "Não foi possível salvar." });
    } finally {
      setSaving(false);
    }
  }

  // Os campos ficam dentro do formulário do cliente: Enter salva só o pixel do funil.
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Enter") { event.preventDefault(); void save(); }
  };

  if (rows && !rows.length) return null;
  return (
    <div id="pixel-por-funil">
      <h3 className="nexo-settings-subheading">Pixel só de um funil</h3>
      <p className="nexo-tracking-help">Use quando um produto tem pixel próprio. Os eventos dos leads desse funil vão para ele; os outros funis continuam no pixel acima.</p>
      {notice && <div role={notice.error ? "alert" : "status"} className={`nexo-feedback ${notice.error ? "error" : "success"}`}>{notice.text}</div>}
      <label className="nexo-field">
        <span>Funil</span>
        <select value={funnelId} onChange={(event) => choose(event.target.value)} disabled={!rows}>
          {rows?.map((row) => <option key={row.funnelId} value={row.funnelId}>{row.name}{row.pixelId ? " · pixel próprio" : ""}</option>)}
        </select>
      </label>
      <div className="nexo-form-grid">
        <label className="nexo-field">
          <span>ID do pixel deste funil</span>
          <input value={pixelId} onChange={(event) => setPixelId(event.target.value)} onKeyDown={onKeyDown} inputMode="numeric" autoComplete="off" />
          <small>Deixe vazio para usar o pixel do cliente.</small>
        </label>
        <label className="nexo-field">
          <span>Chave da API de Conversões deste pixel</span>
          <input type="password" value={capiToken} onChange={(event) => setCapiToken(event.target.value)} onKeyDown={onKeyDown} autoComplete="new-password" data-1p-ignore data-lpignore="true" />
          <small>{current?.hasCapiToken ? "Uma chave está salva. Deixe vazio para mantê-la." : "Cole o token gerado no Gerenciador de Eventos (começa com EA)."}</small>
        </label>
      </div>
      <button type="button" className="nexo-secondary" onClick={() => void save()} disabled={!rows || saving}>
        {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}Salvar pixel do funil
      </button>
    </div>
  );
}
