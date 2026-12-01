/**
 * MCP do Zenfi — modo REMOTO (Streamable HTTP) hospedado na Vercel.
 * Endpoint: https://SEU-DOMINIO/api/mcp?key=SEU_ZENFI_MCP_SECRET
 *
 * Variáveis de ambiente na Vercel:
 *   ZENFI_MCP_SECRET   → chave longa e aleatória que protege o endpoint
 *   ZENFI_EMAIL / ZENFI_PASSWORD → login da sua conta Zenfi
 *   VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY (já existem no projeto)
 */
import { timingSafeEqual } from "node:crypto";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createZenfiServer } from "../mcp/zenfi-server.js";

export const config = { maxDuration: 60 };

function authorized(req: Request): boolean {
  const secret = process.env.ZENFI_MCP_SECRET;
  if (!secret || secret.length < 24) return false; // exige uma chave forte configurada
  const url = new URL(req.url);
  const bearer = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const provided = url.searchParams.get("key") ?? bearer ?? "";
  const a = Buffer.from(provided);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function handle(req: Request): Promise<Response> {
  if (!authorized(req)) {
    return new Response(JSON.stringify({ error: "unauthorized" }), {
      status: 401,
      headers: { "content-type": "application/json" },
    });
  }
  // Stateless: um servidor/transporte por requisição (ideal para serverless).
  const server = createZenfiServer();
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  return transport.handleRequest(req);
}

export const POST = handle;
export const GET = handle;
export const DELETE = handle;
