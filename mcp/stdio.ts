#!/usr/bin/env node
/**
 * MCP do Zenfi — modo LOCAL (stdio) para Claude Desktop e Claude Code.
 *
 *   npx tsx mcp/stdio.ts
 *
 * Variáveis: ZENFI_EMAIL, ZENFI_PASSWORD e (opcional) ZENFI_SUPABASE_URL /
 * ZENFI_SUPABASE_ANON_KEY. Se ausentes, lê VITE_SUPABASE_* do .env do projeto.
 */
import { readFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createZenfiServer } from "./zenfi-server.js";

// Carrega o .env da raiz do projeto sem sobrescrever variáveis já definidas.
const envPath = resolve(dirname(fileURLToPath(import.meta.url)), "..", ".env");
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const server = createZenfiServer();
await server.connect(new StdioServerTransport());
// stdout é o canal do protocolo — logs vão para stderr.
console.error("[zenfi-mcp] servidor stdio pronto");
