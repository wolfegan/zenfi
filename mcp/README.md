# MCP do Zenfi 🤖💸

Servidor [MCP](https://modelcontextprotocol.io) que conecta o **Claude** à sua conta Zenfi.
Ele faz login com o **seu e-mail e senha do Zenfi**, então tudo passa pelas regras de
segurança (RLS) do Supabase: o Claude só enxerga e altera os **seus** dados.

| Modo | Para quem | Arquivo |
| --- | --- | --- |
| **Local (stdio)** | Claude Desktop e Claude Code | `mcp/stdio.ts` |
| **Remoto (HTTP)** | Claude.ai (web e celular) | `api/mcp.ts` (Vercel) |

## Ferramentas disponíveis (20)

**Consultas:** `get_overview`, `list_accounts`, `list_categories`, `list_transactions`,
`get_monthly_summary`, `get_monthly_evolution`, `list_credit_cards`, `list_debts`,
`list_goals`, `list_investments`, `list_monthly_budgets`

**Transações:** `create_transaction` (inclui parcelado no cartão e lançamento previsto),
`update_transaction`, `confirm_transaction`, `delete_transaction`, `create_transfer`,
`pay_credit_card_bill`

**Cadastros:** `create_record`, `update_record`, `delete_record` para contas, cartões
benefício, categorias, cartões de crédito, metas, dívidas, investimentos e orçamentos.

Saldos de conta e faturas de cartão são recalculados com a **mesma lógica do app**.

---

## 1. Claude Desktop (local)

Abra **Configurações → Desenvolvedor → Editar configuração** (`claude_desktop_config.json`) e adicione:

```json
{
  "mcpServers": {
    "zenfi": {
      "command": "node",
      "args": [
        "C:/Users/Marketing 04/Desktop/zenfi/node_modules/tsx/dist/cli.mjs",
        "C:/Users/Marketing 04/Desktop/zenfi/mcp/stdio.ts"
      ],
      "env": {
        "ZENFI_EMAIL": "seu-email@exemplo.com",
        "ZENFI_PASSWORD": "sua-senha-do-zenfi"
      }
    }
  }
}
```

Reinicie o Claude Desktop. A URL/chave do Supabase são lidas do `.env` do projeto.

## 2. Claude Code (local)

```powershell
claude mcp add zenfi -s user `
  -e ZENFI_EMAIL=seu-email@exemplo.com `
  -e ZENFI_PASSWORD=sua-senha `
  -- node "C:/Users/Marketing 04/Desktop/zenfi/node_modules/tsx/dist/cli.mjs" "C:/Users/Marketing 04/Desktop/zenfi/mcp/stdio.ts"
```

## 3. Claude.ai web / celular (remoto)

1. Na **Vercel → Project → Settings → Environment Variables**, adicione:
   - `ZENFI_MCP_SECRET` → uma chave longa e aleatória (mín. 24 caracteres). Gere com:
     `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
   - `ZENFI_EMAIL` e `ZENFI_PASSWORD` → seu login do Zenfi
   - (`VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` já existem)
2. Faça um novo deploy.
3. No Claude.ai: **Configurações → Conectores → Adicionar conector personalizado** e cole:
   ```
   https://SEU-DOMINIO.vercel.app/api/mcp?key=SUA_ZENFI_MCP_SECRET
   ```
   Depois de adicionado pelo navegador, o conector também aparece no app do celular.

> ⚠️ A URL com `?key=` funciona como uma senha: não compartilhe. Se vazar, troque o
> `ZENFI_MCP_SECRET` na Vercel e refaça o deploy.

---

## Comandos úteis

```powershell
npm run mcp         # inicia o servidor stdio manualmente
npm run mcp:check   # checagem de tipos do MCP
npx @modelcontextprotocol/inspector node node_modules/tsx/dist/cli.mjs mcp/stdio.ts   # testar no navegador
```

## Exemplos de pedidos ao Claude

- "Qual meu saldo total e meu patrimônio líquido hoje?"
- "Quanto gastei com alimentação em novembro comparado a outubro?"
- "Registra um gasto de R$ 45,90 no iFood hoje, no Nubank."
- "Comprei uma TV de R$ 2.400 em 10x no cartão Inter."
- "Transfere R$ 300 do Itaú para o Nubank."
- "Paga a fatura atual do cartão Nubank usando o saldo do Itaú."
