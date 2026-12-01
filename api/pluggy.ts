/**
 * Proxy serverless da Pluggy (Open Finance) para não expor PLUGGY_CLIENT_SECRET
 * nem PLUGGY_API_KEY no bundle do frontend.
 *
 * Exige o access_token do usuário autenticado no Supabase (Authorization: Bearer ...).
 * Variáveis na Vercel (sem prefixo VITE_):
 *   PLUGGY_CLIENT_ID
 *   PLUGGY_CLIENT_SECRET
 *   PLUGGY_API_KEY (opcional)
 */
import { createClient } from "@supabase/supabase-js";

export const config = { maxDuration: 60 };

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

async function requireUser(req: Request) {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  const url = process.env.ZENFI_SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.ZENFI_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return null;
  return data.user;
}

async function getPluggyApiKey(): Promise<string> {
  if (process.env.PLUGGY_API_KEY) return process.env.PLUGGY_API_KEY;
  const clientId = process.env.PLUGGY_CLIENT_ID;
  const clientSecret = process.env.PLUGGY_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error("PLUGGY_CLIENT_ID / PLUGGY_CLIENT_SECRET não configurados no servidor.");
  }
  const res = await fetch("https://api.pluggy.ai/auth", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ clientId, clientSecret }),
  });
  if (!res.ok) throw new Error(`Falha na autenticação Pluggy (${res.status})`);
  const data: any = await res.json();
  return data.apiKey;
}

export async function POST(req: Request): Promise<Response> {
  const user = await requireUser(req);
  if (!user) return json({ error: "Não autorizado." }, 401);

  try {
    const body: any = await req.json();
    const apiKey = await getPluggyApiKey();

    if (body.action === "connect_token") {
      const res = await fetch("https://api.pluggy.ai/connect_token", {
        method: "POST",
        headers: { "content-type": "application/json", "X-API-KEY": apiKey },
        body: JSON.stringify({ itemId: body.itemId }),
      });
      if (!res.ok) return json({ error: "Erro ao gerar connect_token na Pluggy." }, 502);
      const data: any = await res.json();
      return json({ accessToken: data.accessToken ?? "" });
    }

    if (body.action === "fetch_item" && typeof body.itemId === "string" && body.itemId) {
      const itemId = encodeURIComponent(body.itemId);
      const itemRes = await fetch(`https://api.pluggy.ai/items/${itemId}`, {
        headers: { "X-API-KEY": apiKey },
      });
      const itemData: any = itemRes.ok ? await itemRes.json() : null;
      const bankName = itemData?.connector?.name || "Banco Conectado";

      const accRes = await fetch(`https://api.pluggy.ai/accounts?itemId=${itemId}`, {
        headers: { "X-API-KEY": apiKey },
      });
      if (!accRes.ok) return json({ error: "Erro ao buscar contas na Pluggy." }, 502);
      const accData: any = await accRes.json();
      const accounts: any[] = accData?.results || [];

      const transactionsByAccount: Record<string, any[]> = {};
      await Promise.all(
        accounts.map(async (acc) => {
          try {
            const txRes = await fetch(
              `https://api.pluggy.ai/transactions?accountId=${encodeURIComponent(acc.id)}`,
              { headers: { "X-API-KEY": apiKey } },
            );
            if (txRes.ok) {
              const txData: any = await txRes.json();
              transactionsByAccount[acc.id] = txData?.results || [];
            }
          } catch {
            transactionsByAccount[acc.id] = [];
          }
        }),
      );

      return json({ bankName, accounts, transactionsByAccount });
    }

    return json({ error: "Ação inválida." }, 400);
  } catch (err: any) {
    return json({ error: err?.message ?? "Erro interno Pluggy." }, 500);
  }
}
