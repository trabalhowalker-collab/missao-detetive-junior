# Missão Detetive Júnior — Área de membros (backend real)

Área de membros paga com painel admin, em HTML + funções serverless na Vercel, usando o Supabase como único armazenamento. Não usa Vercel Blob.

## URLs

- Site: https://missao-detetive-junior.vercel.app/
- Painel admin: https://missao-detetive-junior.vercel.app/admin
- Status do armazenamento: https://missao-detetive-junior.vercel.app/api/status

## Como funciona

- **Login do lead:** digita o telefone com DDI ou o e-mail da compra. Se estiver liberado (status `pago`), entra direto, sem senha e sem link novo. Sessão por cookie assinado (HMAC-SHA256 com `SESSION_SECRET`). O acesso é revalidado no Supabase a cada 15 minutos, no máximo. Um reembolso derruba o acesso na próxima verificação. Telefone é normalizado para só dígitos e e-mail para minúsculas antes de gravar e de consultar. O login só lê o banco — nunca grava nada (a prévia de link do WhatsApp, feita por bots, não grava nada).
- **Banco (Supabase):** tabela `acessos` (id, telefone, email, plano, status, upsells jsonb, origem, criado_em, atualizado_em). Índices em telefone e e-mail. RLS ativado e sem política pública: só o servidor acessa, com a chave `service_role`. O SQL completo está em `sql/supabase.sql`.
- **Hotmart:** `POST /api/hotmart?hottok=...` valida o hottok e trata compra aprovada (libera e grava plano e upsell), reembolso e chargeback (bloqueiam) e cancelamento (bloqueia). Compra repetida não duplica o registro.
- **Admin (`/admin`):** protegido por senha (`ADMIN_PASSWORD`) com cookie próprio. Lista de leads com busca e filtro por status e plano (lista em cache por 3 minutos). Ações: marcar pago, reembolsar, bloquear, excluir, editar plano e upsell. Campo "marcar vários como pagos": cole telefones ou e-mails, um por linha, escolha o plano e salve tudo de uma vez. Totais: leads, pagos, reembolsos.
- **Progresso:** o progresso por livro e o "continue de onde parou" continuam salvos no navegador do membro (localStorage), como antes.

## Política comercial

Pagamento único, acesso vitalício. Não há promessa de garantia ao comprador e não há reembolso no Pix. O tratamento de reembolso/chargeback no webhook e no admin existe apenas para os eventos que a Hotmart reportar (outros meios de pagamento).

## Variáveis de ambiente na Vercel

Criar em: Vercel → projeto `missao-detetive-junior` → Settings → Environment Variables (Production, Preview e Development). Depois de criar ou alterar, faça um novo deploy (redeploy).

| Variável | Onde obter |
|---|---|
| `SUPABASE_URL` | Supabase → Project Settings → API → Project URL (ex.: https://uuclrszicauahyqmwilj.supabase.co) |
| `SUPABASE_SERVICE_KEY` | Supabase → Project Settings → API Keys → Legacy → service_role (chave secreta; só no servidor) |
| `SESSION_SECRET` | Texto secreto longo para assinar os cookies de sessão |
| `ADMIN_PASSWORD` | Senha escolhida para entrar no painel `/admin` |
| `HOTMART_HOTTOK` | Hotmart → configurações do produto → webhook → hottok. Enquanto não houver o hottok real, o webhook rejeita as chamadas (401). |

Nunca coloque essas chaves no código nem em arquivos do repositório.

## Passo a passo de deploy

1. **Supabase:** crie a organização e o projeto (plano Free). Copie a URL do projeto e a chave `service_role` em Project Settings → API Keys → Legacy.
2. **Banco:** no SQL Editor do Supabase, cole o arquivo `sql/supabase.sql` e clique em Run. Confira em Table Editor que a tabela `acessos` existe.
3. **Vercel:** crie as 5 variáveis acima no projeto `missao-detetive-junior` (Settings → Environment Variables) e faça o redeploy.
4. **Hotmart:** no produto, configure o webhook para `https://missao-detetive-junior.vercel.app/api/hotmart?hottok=SEU_HOTTOK` e copie o hottok para a variável `HOTMART_HOTTOK`.
5. **Confira:** abra `https://missao-detetive-junior.vercel.app/api/status` — deve mostrar `"storage":"supabase"` e `tabela_acessos: true`.

## Testes do fluxo completo

1. **Compra aprovada (simulada):** `POST /api/hotmart?hottok=...` com `{"event":"PURCHASE_APPROVED","data":{"buyer":{"email":"teste@exemplo.com","phone":"5511999999999"},"product":{"name":"basico"}}}` → cria o acesso com status `pago`. Repetir a mesma chamada não duplica o registro.
2. **Login:** na tela de login, digite o telefone ou o e-mail → entra direto na área de membros com os 12 livros.
3. **Reembolso:** `POST /api/hotmart?hottok=...` com `{"event":"PURCHASE_REFUNDED", ...mesmo comprador...}` → status vira `reembolsado` e o acesso cai na próxima verificação (até 15 min).
4. **Bloqueio no admin:** em `/admin`, entre com a senha, localize o lead e clique em Bloquear → o login passa a ser negado.
5. **Admin em lote:** em "Marcar vários como pagos", cole telefones/e-mails, escolha o plano e salve.

## Arquivos

- `index.html` — tela de login (visual Clube de Investigação) e área de membros com os 12 livros.
- `admin.html` — painel admin (rota `/admin`).
- `api/_lib.js` — utilidades (Supabase, cookies HMAC, normalização).
- `api/status.js`, `api/login.js`, `api/me.js`, `api/logout.js`, `api/hotmart.js` — endpoints.
- `api/admin/login.js`, `api/admin/leads.js`, `api/admin/logout.js` — endpoints do admin.
- `sql/supabase.sql` — SQL completo da tabela `acessos`.
- `vercel.json` — roteamento de `/admin` para `admin.html`.
