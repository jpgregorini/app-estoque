# Login Google, Responsável, Lote, Vencimento e Fotos Frente/Verso — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cada colaborador entra com Google; cada produto registra quem o adicionou, lote e vencimento (lidos pela IA a partir de foto de frente + verso opcional); as fotos ficam num bucket do Supabase; o colaborador continua conferindo e completando tudo antes de adicionar.

**Architecture:** Supabase Auth (provider Google) protege app, banco, storage e `/api/analyze` (JWT enviado em `Authorization: Bearer`). `/api/analyze` passa a receber 1–2 imagens (`frente` obrigatória, `verso` opcional) e devolve também `lote` e `vencimento`. Ao clicar "Adicionar", o browser sobe as duas fotos pro bucket privado `produto-fotos` e só então insere a linha com `responsavel`, `lote`, `vencimento` e os caminhos das fotos. Lógica nova fica em módulos puros testados com `node:test`; DOM/Supabase ficam em `js/app.js`, `js/auth.js`, `js/fotoStorage.js`.

**Tech Stack:** JS vanilla (ES modules), `@supabase/supabase-js` v2 (Auth + Storage + Realtime), Vercel serverless (`api/`), `node:test`.

**Spec:** não há doc de design separado — o requisito é a mensagem do usuário de 2026-12-17 (6 itens: login Google, coluna RESPONSÁVEL, coluna LOTE, coluna VENCIMENTO, foto frente/verso para a IA, fotos salvas em bucket Supabase; colaborador continua dando double-check/preenchendo). Decisões que o plano tomou onde a mensagem é omissa estão em **Global Constraints**; confirme-as na revisão.

## Global Constraints

- UI e mensagens em pt-BR. Cabeçalhos da tabela: `Responsável`, `Lote`, `Vencimento`. Cabeçalhos do export (maiúsculos, **acrescentados no fim** das colunas existentes, sem reordenar): `LOTE`, `VENCIMENTO`, `RESPONSÁVEL`.
- `responsavel` = nome do Google (`user_metadata.full_name`, senão `name`, senão e-mail), gravado como texto na linha; não editável. Linhas antigas ficam `null` e mostram `-`.
- `lote` (texto livre) e `vencimento` (`date`, formato ISO `YYYY-MM-DD` no banco e na API; `dd/mm/aaaa` na tela) são **opcionais** e nulos quando não preenchidos. Nunca bloqueiam "Adicionar".
- Vencimento só com mês/ano (ex: `12/2026`) → a IA devolve o **último dia do mês**; ano com 2 dígitos → `20xx`.
- IA lenta/errada nunca derruba a análise por causa de `lote`/`vencimento`: valor inválido vira `null` (diferente de `peso_volume_unidade`, que continua lançando erro).
- Foto da frente obrigatória; verso opcional. Redimensionar pra no máx. **1600 px**, JPEG qualidade 0.8; o **mesmo** JPEG é enviado à IA e ao bucket.
- Corpo do `/api/analyze` limitado a **4.000.000** caracteres de base64 somados (Vercel limita o body a 4,5 MB) → 413 acima disso.
- Bucket `produto-fotos`: **privado**, caminho `<user_id>/<upload_id>/frente.jpg` e `.../verso.jpg`. Upload só no "Adicionar" (não na análise), com `upsert: true` e `upload_id` fixo por sessão de preview (retry sobrescreve, não deixa órfão). Se qualquer upload falhar, **não insere** a linha.
- Qualquer conta Google consegue entrar (sem allowlist de e-mail/domínio) — decisão a confirmar na revisão; RLS usa `to authenticated`. Por isso, na Task 9 os sign-ups por Email e os Anonymous sign-ins precisam estar desabilitados, senão qualquer pessoa com a anon key vira `authenticated`.
- Policies antigas `*_public` só são removidas no passo final de rollout (Task 9), depois do deploy, pra não quebrar o app em produção no meio.
- `js/config.js` e `.DS_Store` têm edições não commitadas já existentes: **nunca `git add -A`/`git add .`**; sempre `git add` com caminhos nomeados. `js/config.js` só entra em commit se a Task 9 mandar.
- Toda mensagem de commit termina com a linha `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Testes: `npm test` (= `node --test tests/*.test.js`). Só módulos puros têm teste automatizado; o resto tem passo de verificação manual explícito.

## Review Focus

1. Data só-data (`2026-12-31`) exibida sem deslocar um dia por fuso → `formatVencimento` sem `new Date` (Task 1).
2. IA devolve vencimento em formato estranho (`"12/2026"`, `"N/A"`, número) ou lote numérico → análise **não** falha; vira `null` / string (Task 2).
3. Usuário digita data inexistente (`31/02/2026`) ou `2026-12-17` no editar → rejeitada, nada é salvo (Task 1, usada na Task 8).
4. Requisito de segurança: request sem token, só verso, imagem de tipo estranho ou grande demais → 401 / 400 / 413, nunca 500 (Task 3).
5. Usuário já editou lote/vencimento/peso e então adiciona o verso → re-análise **não** sobrescreve o que ele digitou (Task 7).

(Falha de upload sem linha órfã e usuário Google sem nome cobertos por passo manual na Task 8 e teste da Task 6.)

---

## Task 1: Helpers de data (TDD)

**Files:**
- Create: `js/dates.js`
- Modify: `js/format.js` (acrescentar `formatVencimento`)
- Test: `tests/dates.test.js` (novo), `tests/format.test.js` (acrescentar)

**Interfaces:**
- Produces:
  - `isIsoDate(str: unknown): boolean` — `true` só para string `YYYY-MM-DD` que é data de calendário real (aceita `2028-02-29`, rejeita `2027-02-29`, `2026-02-30`, `17/12/2026`, `null`).
  - `parseDataBr(str: string): string | null` — `dd/mm/aaaa` (aceita `d/m/aaaa` e espaços nas pontas) → ISO; `null` se inválida ou em outro formato. Branco **não** é tratado aqui (chamador checa antes).
  - `formatVencimento(iso: string | null | undefined): string` em `js/format.js` — `'2026-12-17'` → `'17/12/2026'`; `null`/`''` → `'-'`. Manipula a string, **não** usa `Date` (evita deslocamento de fuso).

- [ ] **Step 1: Escrever testes que falham** em `tests/dates.test.js` e `tests/format.test.js`:

```js
test('isIsoDate valida calendário real', () => {
  assert.equal(isIsoDate('2026-12-17'), true);
  assert.equal(isIsoDate('2028-02-29'), true);
  assert.equal(isIsoDate('2027-02-29'), false);
  assert.equal(isIsoDate('2026-02-30'), false);
  assert.equal(isIsoDate('17/12/2026'), false);
  assert.equal(isIsoDate(null), false);
});
test('parseDataBr converte dd/mm/aaaa em ISO', () => {
  assert.equal(parseDataBr('17/12/2026'), '2026-12-17');
  assert.equal(parseDataBr(' 5/1/2026 '), '2026-01-05');
});
test('parseDataBr rejeita inválidas', () => {
  for (const s of ['31/02/2026', '2026-12-17', 'abc', '12/2026', '']) assert.equal(parseDataBr(s), null);
});
test('formatVencimento não desloca o dia por fuso', () => {
  assert.equal(formatVencimento('2026-12-31'), '31/12/2026');
  assert.equal(formatVencimento('2026-01-01'), '01/01/2026');
});
test('formatVencimento mostra "-" quando vazio', () => {
  assert.equal(formatVencimento(null), '-');
  assert.equal(formatVencimento(''), '-');
});
```

- [ ] **Step 2: Rodar** `npm test` — esperado: FAIL (módulo/função inexistente).
- [ ] **Step 3: Implementar** `isIsoDate`, `parseDataBr` em `js/dates.js` e `formatVencimento` em `js/format.js` (regex + montar `new Date(Date.UTC(y, m-1, d))` só pra validar o calendário em `isIsoDate`; formatação por split da string).
- [ ] **Step 4: Rodar** `npm test` — esperado: tudo PASS.
- [ ] **Step 5: Commit**

```bash
git add js/dates.js js/format.js tests/dates.test.js tests/format.test.js
git commit -m "feat: add date helpers for vencimento (ISO validate, dd/mm/aaaa parse/format)"
```

---

## Task 2: `lote` e `vencimento` no schema da IA (TDD)

**Files:**
- Modify: `js/analyzeSchema.js`
- Test: `tests/analyzeSchema.test.js`

**Interfaces:**
- Consumes: `isIsoDate` de `js/dates.js` (Task 1).
- Produces: `parseAnalyzeResponse(raw: string)` passa a retornar `{ nome_produto, tipo, peso_volume_unidade, unidade_medida, lote: string | null, vencimento: string | null }`.
  - `lote`: string com trim; string vazia → `null`; número → `String(n)`; qualquer outro tipo → `null`.
  - `vencimento`: só se `isIsoDate`; senão `null` (nunca lança).

- [ ] **Step 1: Atualizar/escrever testes.** Os 4 `deepEqual` existentes que retornam sucesso passam a esperar `lote: null, vencimento: null`. Novos:

```js
test('parseia lote e vencimento quando presentes', () => {
  const r = parseAnalyzeResponse('{"nome_produto":"X","tipo":"seco","lote":" L2345 ","vencimento":"2026-12-31"}');
  assert.equal(r.lote, 'L2345');
  assert.equal(r.vencimento, '2026-12-31');
});
test('vencimento em formato inválido vira null sem falhar a análise', () => {
  for (const v of ['12/2026', 'N/A', 20261231, '2026-02-30']) {
    const r = parseAnalyzeResponse(JSON.stringify({ nome_produto: 'X', tipo: 'seco', vencimento: v }));
    assert.equal(r.vencimento, null);
  }
});
test('lote numérico vira string; vazio/objeto vira null', () => {
  const base = { nome_produto: 'X', tipo: 'seco' };
  assert.equal(parseAnalyzeResponse(JSON.stringify({ ...base, lote: 1234 })).lote, '1234');
  assert.equal(parseAnalyzeResponse(JSON.stringify({ ...base, lote: '  ' })).lote, null);
  assert.equal(parseAnalyzeResponse(JSON.stringify({ ...base, lote: {} })).lote, null);
});
```

- [ ] **Step 2: Rodar** `npm test` — esperado: FAIL nos testes novos e nos `deepEqual` atualizados.
- [ ] **Step 3: Implementar** a normalização de `lote`/`vencimento` em `parseAnalyzeResponse` (`js/analyzeSchema.js`).
- [ ] **Step 4: Rodar** `npm test` — esperado: PASS.
- [ ] **Step 5: Commit**

```bash
git add js/analyzeSchema.js tests/analyzeSchema.test.js
git commit -m "feat: parse lote and vencimento from AI response leniently"
```

---

## Task 3: `/api/analyze` com 2 fotos, lote/vencimento e autenticação (TDD nos módulos puros)

**Files:**
- Create: `js/bearerToken.js`, `js/analyzeRequest.js`
- Modify: `api/analyze.js`
- Test: `tests/bearerToken.test.js`, `tests/analyzeRequest.test.js`

**Interfaces:**
- Consumes: `parseAnalyzeResponse` (Task 2); `SUPABASE_URL`, `SUPABASE_ANON_KEY` de `js/config.js`.
- Produces:
  - `extractBearerToken(header: string | undefined): string | null` — `'Bearer abc'`/`'bearer abc'` → `'abc'`; ausente, `'Basic x'`, `'Bearer '` → `null`.
  - `class RequestError extends Error { status: number }` e `buildUserContent(images: unknown): Array<ContentBlock>` em `js/analyzeRequest.js`. `images` = `[{ imageBase64, mediaType, lado: 'frente' | 'verso' }]`. Retorna, para cada foto na ordem frente→verso, um bloco `{type:'text', text:'Foto da frente:'}` (ou `'Foto do verso:'`) seguido do bloco `{type:'image', source:{type:'base64', media_type, data}}`, e um bloco final `{type:'text', text:'Analise as fotos deste produto de estoque.'}`. Lança `RequestError`: 400 se não for array, tiver >2 itens, lado repetido/inválido, **sem frente**, faltar `imageBase64`, ou `mediaType` fora de `image/jpeg|image/png|image/webp`; 413 se a soma dos `imageBase64.length` > 4_000_000.
  - Contrato do endpoint: `POST /api/analyze`, header `Authorization: Bearer <access_token>`, body `{ images: [...] }`; resposta 200 = retorno de `parseAnalyzeResponse`; 401 sem/ com token inválido; 400/413 vindos de `RequestError`; 502 falha da IA.

- [ ] **Step 1: Escrever testes que falham.**

```js
// bearerToken.test.js
test('extrai token de header Bearer', () => {
  assert.equal(extractBearerToken('Bearer abc'), 'abc');
  assert.equal(extractBearerToken('bearer abc'), 'abc');
});
test('retorna null para header ausente ou não-Bearer', () => {
  for (const h of [undefined, '', 'Basic x', 'Bearer ']) assert.equal(extractBearerToken(h), null);
});
// analyzeRequest.test.js (img = (lado, len = 10) => ({ imageBase64: 'a'.repeat(len), mediaType: 'image/jpeg', lado }))
test('uma foto: rótulo, imagem e texto final', () => {
  const c = buildUserContent([img('frente')]);
  assert.equal(c.length, 3);
  assert.deepEqual(c[0], { type: 'text', text: 'Foto da frente:' });
  assert.equal(c[1].type, 'image');
});
test('duas fotos saem em ordem frente→verso mesmo se enviadas invertidas', () => {
  const c = buildUserContent([img('verso'), img('frente')]);
  assert.equal(c.length, 5);
  assert.equal(c[0].text, 'Foto da frente:');
  assert.equal(c[2].text, 'Foto do verso:');
});
test('só verso → 400 mencionando frente', () => {
  assert.throws(() => buildUserContent([img('verso')]), (e) => e.status === 400 && /frente/.test(e.message));
});
test('lado repetido, >2 fotos, não-array e mediaType inválido → 400', () => {
  assert.throws(() => buildUserContent([img('frente'), img('frente')]), (e) => e.status === 400);
  assert.throws(() => buildUserContent([img('frente'), img('verso'), img('verso')]), (e) => e.status === 400);
  assert.throws(() => buildUserContent(undefined), (e) => e.status === 400);
  assert.throws(() => buildUserContent([{ ...img('frente'), mediaType: 'image/gif' }]), (e) => e.status === 400);
});
test('soma de base64 acima de 4.000.000 → 413', () => {
  assert.throws(() => buildUserContent([img('frente', 2_500_000), img('verso', 2_500_000)]), (e) => e.status === 413);
});
```

- [ ] **Step 2: Rodar** `npm test` — esperado: FAIL (módulos inexistentes).
- [ ] **Step 3: Implementar** `js/bearerToken.js` e `js/analyzeRequest.js` conforme Interfaces.
- [ ] **Step 4: Rodar** `npm test` — esperado: PASS.
- [ ] **Step 5: Reescrever o handler `api/analyze.js`:**
  - Após o check de método: `extractBearerToken(req.headers.authorization)`; sem token → 401 `{error:'Não autenticado'}`; com token, `createClient(SUPABASE_URL, SUPABASE_ANON_KEY).auth.getUser(token)` (client criado uma vez no módulo, import de `../js/config.js`); `error` ou sem `data.user` → 401.
  - `buildUserContent(req.body?.images)` dentro de try; `RequestError` → `res.status(e.status).json({error: e.message})`; demais erros → 502 como hoje. Remover `MAX_BASE64_LENGTH` e o corpo antigo `{imageBase64, mediaType}`.
  - `messages[0].content` = retorno de `buildUserContent`.
  - `SYSTEM_PROMPT`: dizer que chegam 1 ou 2 fotos (frente, depois verso opcional); acrescentar ao JSON de exemplo `"lote": "L1234", "vencimento": "2026-12-31"`; regras: `lote` = código após "LOTE"/"LOT"/"L:" (texto exato, sem inventar); `vencimento` = data após "VAL"/"VENC"/"VALIDADE"/"USAR ATÉ"/"BEST BEFORE", sempre `YYYY-MM-DD`; só mês/ano → último dia do mês; ano de 2 dígitos → `20xx`; se não aparecer legível em nenhuma foto → `null` (nunca inventar nem usar data de fabricação/embalagem); a frente costuma não ter lote/vencimento, o verso/lateral/fundo sim.
- [ ] **Step 6: Verificação manual do 401** (precisa `vercel dev` ou deploy preview; se indisponível, registrar como pendente pra Task 9):

```bash
curl -s -o /dev/null -w "%{http_code}\n" -X POST http://localhost:3000/api/analyze -H 'Content-Type: application/json' -d '{"images":[]}'
```
Esperado: `401`.
- [ ] **Step 7: Commit**

```bash
git add js/bearerToken.js js/analyzeRequest.js api/analyze.js tests/bearerToken.test.js tests/analyzeRequest.test.js
git commit -m "feat: analyze API accepts front/back photos, returns lote/vencimento, requires Supabase JWT"
```

---

## Task 4: Colunas na tabela e no export (TDD no export)

**Files:**
- Modify: `js/xlsxExport.js`, `js/render.js`, `index.html` (cabeçalhos), `styles.css` (se necessário `min-width` da tabela)
- Test: `tests/xlsxExport.test.js`

**Interfaces:**
- Consumes: `formatVencimento` (Task 1). Linhas de `produtos` agora podem ter `responsavel`, `lote`, `vencimento` (todos `string | null`).
- Produces: `buildExportRows` acrescenta ao fim de cada linha: `LOTE: p.lote ?? '-'`, `VENCIMENTO: formatVencimento(p.vencimento)`, `RESPONSÁVEL: p.responsavel ?? '-'`.

- [ ] **Step 1: Atualizar testes.** No teste de ordenação, fixtures ganham `lote: 'L1'`/`responsavel: 'Ana'`/`vencimento: '2026-12-31'` (2º produto sem os três) e os objetos esperados passam a incluir `LOTE: 'L1'`, `VENCIMENTO: '31/12/2026'`, `RESPONSÁVEL: 'Ana'` (e `'-'`, `'-'`, `'-'` no 2º). Novo teste: produto sem os 3 campos → os 3 colunas `'-'`.
- [ ] **Step 2: Rodar** `npm test` — esperado: FAIL.
- [ ] **Step 3: Implementar** em `js/xlsxExport.js`.
- [ ] **Step 4: Rodar** `npm test` — esperado: PASS.
- [ ] **Step 5: UI da tabela.** `index.html`: `<th>` novos `Lote`, `Vencimento`, `Responsável` (ordem: Nome, Tipo, Quantidade, Lote, Vencimento, Responsável, Criado em, Qtd (KG/L), ações). `js/render.js`: `<td>` correspondentes (`escapeHtml(p.lote ?? '-')`, `formatVencimento(p.vencimento)`, `escapeHtml(p.responsavel ?? '-')`); `colspan` do "sem-resultado" de 6 → 9.
- [ ] **Step 6: Commit**

```bash
git add js/xlsxExport.js js/render.js index.html styles.css tests/xlsxExport.test.js
git commit -m "feat: add Lote, Vencimento and Responsável columns to table and export"
```

---

## Task 5: Migrations Supabase (tabela, storage, RLS em 2 etapas)

**Files:**
- Create: `supabase/migrations/20261217_01_auth_lote_fotos.sql` (aditiva), `supabase/migrations/20261217_02_lockdown_rls.sql`
- Modify: `supabase/schema.sql` (estado final completo)

**Interfaces:**
- Produces (colunas novas em `produtos`): `responsavel text`, `responsavel_id uuid default auth.uid() references auth.users(id)`, `lote text`, `vencimento date`, `foto_frente_path text`, `foto_verso_path text` — todas nullable. Bucket privado `produto-fotos`.

- [ ] **Step 1: Escrever `..._01_auth_lote_fotos.sql`** (idempotente: `add column if not exists`, `on conflict do nothing`, `drop policy if exists` antes de `create policy`):
  - `alter table produtos add column ...` para as 6 colunas.
  - `insert into storage.buckets (id, name, public) values ('produto-fotos','produto-fotos',false) on conflict (id) do nothing;`
  - Policies `to authenticated` em `storage.objects` para `bucket_id = 'produto-fotos'`: `select`, `insert`, `update` (update necessário pro `upsert`).
  - Policies novas `to authenticated` em `produtos`: `select using (true)`, `insert with check (responsavel_id = auth.uid())`, `update using (true)`; e `catalogo_produtos`: `select using (true)`. (Coexistem com as `*_public` até o passo 02.)
- [ ] **Step 2: Escrever `..._02_lockdown_rls.sql`:** `drop policy if exists` de `produtos_select_public`, `produtos_insert_public`, `produtos_update_public`, `catalogo_produtos_select_public`.
- [ ] **Step 3: Atualizar `supabase/schema.sql`** para o estado final (colunas novas no `create table`, bucket e policies de storage, só policies `authenticated`, sem as `*_public`).
- [ ] **Step 4: Revisar** o SQL das duas migrations lendo-as (não aplicar ainda — aplicação é Task 9). Conferir que `02` é o único lugar que remove acesso anônimo.
- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261217_01_auth_lote_fotos.sql supabase/migrations/20261217_02_lockdown_rls.sql supabase/schema.sql
git commit -m "feat: supabase migrations for responsavel/lote/vencimento/fotos and authenticated RLS"
```

---

## Task 6: Login com Google e gate do app

**Files:**
- Create: `js/authUser.js`, `js/auth.js`
- Modify: `index.html` (seção de login, chip do usuário no header, wrapper `#app-section`), `js/app.js` (init só após sessão), `styles.css`
- Test: `tests/authUser.test.js`

**Interfaces:**
- Produces:
  - `nomeResponsavel(user: { user_metadata?: { full_name?: string, name?: string }, email?: string }): string` — primeiro não-vazio (com trim) entre `full_name`, `name`, `email`; senão `'Sem nome'`.
  - `js/auth.js`: `signInWithGoogle(): Promise<void>` (`supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } })`), `signOut(): Promise<void>`, `onSession(callback: (session: Session | null) => void): void` (chama `getSession()` uma vez + `onAuthStateChange`, entregando só mudanças de usuário).

- [ ] **Step 1: Escrever teste que falha** (`tests/authUser.test.js`):

```js
test('usa full_name, depois name, depois email, depois fallback', () => {
  assert.equal(nomeResponsavel({ user_metadata: { full_name: ' Ana Souza ' }, email: 'a@x.com' }), 'Ana Souza');
  assert.equal(nomeResponsavel({ user_metadata: { name: 'Ana' }, email: 'a@x.com' }), 'Ana');
  assert.equal(nomeResponsavel({ user_metadata: {}, email: 'a@x.com' }), 'a@x.com');
  assert.equal(nomeResponsavel({}), 'Sem nome');
});
```

- [ ] **Step 2: Rodar** `npm test` — esperado: FAIL.
- [ ] **Step 3: Implementar** `js/authUser.js` e `js/auth.js`.
- [ ] **Step 4: Rodar** `npm test` — esperado: PASS.
- [ ] **Step 5: UI.** `index.html`: `<section id="login-section">` com botão `#login-btn` "Entrar com Google"; tudo que existe hoje em `<main>` (e o botão exportar) dentro de `<div id="app-section" hidden>`; no `<header>`: `<span id="user-name">` e `<button id="logout-btn">Sair</button>` (ambos dentro de `#app-section`/visíveis só logado). `js/app.js`: trocar a chamada direta `init()` por `onSession((session) => ...)`: sem sessão → mostra login, esconde app; com sessão → guarda `usuarioAtual = session.user`, preenche `#user-name` com `nomeResponsavel`, mostra app e roda `init()` **uma única vez** (flag `iniciado`); logout → `signOut()` e `location.reload()`.
- [ ] **Step 6: Verificação manual** (ainda sem Google configurado): `vercel dev` (ou servidor estático) → abrir a página → vê só o botão de login e nenhuma tabela. Clique em "Entrar com Google" leva ao Supabase (erro de provider desabilitado é esperado até a Task 9).
- [ ] **Step 7: Commit**

```bash
git add js/authUser.js js/auth.js js/app.js index.html styles.css tests/authUser.test.js
git commit -m "feat: google login gate with user name in header"
```

---

## Task 7: Captura de foto frente/verso e análise com as duas

**Files:**
- Create: `js/previewMerge.js`
- Modify: `index.html`, `js/app.js`, `styles.css`
- Test: `tests/previewMerge.test.js`

**Interfaces:**
- Consumes: contrato do `/api/analyze` (Task 3); `usuarioAtual`/sessão (Task 6) pra pegar `access_token` via `supabase.auth.getSession()`.
- Produces: `mergeVersoAnalysis(current: { lote: string, vencimento: string, peso_volume_unidade: string, unidade_medida: string }, analysis: { lote: string | null, vencimento: string | null, peso_volume_unidade: number | null, unidade_medida: string | null }): { lote: string, vencimento: string, peso_volume_unidade: string, unidade_medida: string }` — para cada campo, se `current` (com trim) já tem valor, mantém; senão usa o da análise (`null` → `''`, número → `String`). Nunca altera nome/tipo.
- Estado em `js/app.js`: `fotos = { frente: PhotoData | null, verso: PhotoData | null }` com `PhotoData = { base64: string, mediaType: 'image/jpeg', blob: Blob }`; `uploadId: string` (`crypto.randomUUID()` novo a cada foto da frente).
- `resizeImageForUpload(file)` passa a `maxDimension = 1600` e retorna `PhotoData` (adicionar `canvas.toBlob(..., 'image/jpeg', 0.8)` além do base64).

- [ ] **Step 1: Escrever testes que falham** (`tests/previewMerge.test.js`):

```js
const vazio = { lote: '', vencimento: '', peso_volume_unidade: '', unidade_medida: '' };
const analise = { lote: 'L99', vencimento: '2026-12-31', peso_volume_unidade: 250, unidade_medida: 'ml' };
test('preenche campos em branco com a análise do verso', () => {
  assert.deepEqual(mergeVersoAnalysis(vazio, analise),
    { lote: 'L99', vencimento: '2026-12-31', peso_volume_unidade: '250', unidade_medida: 'ml' });
});
test('não sobrescreve o que o usuário já digitou', () => {
  const r = mergeVersoAnalysis({ ...vazio, lote: ' MEU-LOTE ', peso_volume_unidade: '500' }, analise);
  assert.equal(r.lote, ' MEU-LOTE ');
  assert.equal(r.peso_volume_unidade, '500');
  assert.equal(r.vencimento, '2026-12-31');
});
test('análise com nulls deixa em branco', () => {
  const r = mergeVersoAnalysis(vazio, { lote: null, vencimento: null, peso_volume_unidade: null, unidade_medida: null });
  assert.deepEqual(r, vazio);
});
```

- [ ] **Step 2: Rodar** `npm test` — esperado: FAIL.
- [ ] **Step 3: Implementar** `js/previewMerge.js`.
- [ ] **Step 4: Rodar** `npm test` — esperado: PASS.
- [ ] **Step 5: UI e fluxo.**
  - `index.html`: manter `#photo-input` (rótulo "📷 Foto da frente") e adicionar `#photo-verso-input` (`accept="image/*" capture="environment" hidden`) com botão/label "📷 Foto do verso (opcional)" dentro de `#preview-card` (visível só após a frente); adicionar campos `#preview-lote` (`type="text"`) e `#preview-vencimento` (`type="date"`) no card; miniatura pequena de cada foto escolhida (`<img>` via `URL.createObjectURL`).
  - Nova foto da **frente**: zera todo o preview (como `handlePhotoSelected` faz hoje, incluindo lote/vencimento), descarta o verso, gera novo `uploadId`, analisa só com a frente; preenche nome/tipo/peso/unidade/lote/vencimento e badges de catálogo/duplicata como hoje.
  - Foto do **verso**: guarda em `fotos.verso`, analisa com **ambas** as fotos e aplica só `mergeVersoAnalysis` (lê os valores atuais dos inputs de lote, vencimento, peso, unidade; escreve de volta). Não toca em nome/tipo/badges.
  - `fetch('/api/analyze')` com `Authorization: Bearer <access_token>` e body `{ images: [{imageBase64, mediaType, lado}] }`. Em 401, toast "Sessão expirada, entre de novo" e `location.reload()`.
- [ ] **Step 6: Verificação manual** (requer Google configurado → se não, deixar marcado pra Task 9): foto da frente preenche o card; adicionar verso preenche lote/vencimento em branco mas não altera um lote digitado antes.
- [ ] **Step 7: Commit**

```bash
git add js/previewMerge.js js/app.js index.html styles.css tests/previewMerge.test.js
git commit -m "feat: front/back photo capture with AI analysis and non-destructive verso merge"
```

---

## Task 8: Upload das fotos, insert com novos campos e editar

**Files:**
- Create: `js/fotoPath.js` (puro, testado), `js/fotoStorage.js` (`uploadFoto`, usa Supabase — separado porque `supabaseClient.js` importa de `https://esm.sh/...`, que não roda no node)
- Modify: `js/app.js` (`handleAdd`, `onEditProduto`)
- Test: `tests/fotoPath.test.js`

**Interfaces:**
- Consumes: `fotos`, `uploadId`, `usuarioAtual` (Tasks 6–7); `nomeResponsavel` (Task 6); `isIsoDate`, `parseDataBr` (Task 1).
- Produces: em `js/fotoPath.js`: `FOTO_BUCKET = 'produto-fotos'` e `buildFotoPath(userId: string, uploadId: string, lado: 'frente' | 'verso'): string` → `` `${userId}/${uploadId}/${lado}.jpg` ``. Em `js/fotoStorage.js`: `uploadFoto(path: string, blob: Blob): Promise<void>` (`supabase.storage.from(FOTO_BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: true })`; lança em erro).

- [ ] **Step 1: Escrever teste que falha** (`tests/fotoPath.test.js`): `buildFotoPath('u1', 'abc', 'frente') === 'u1/abc/frente.jpg'` e `buildFotoPath('u1', 'abc', 'verso') === 'u1/abc/verso.jpg'`.
- [ ] **Step 2: Rodar** `npm test` — esperado: FAIL.
- [ ] **Step 3: Implementar** `js/fotoPath.js` e `js/fotoStorage.js`.
- [ ] **Step 4: Rodar** `npm test` — esperado: PASS.
- [ ] **Step 5: `handleAdd` em `js/app.js`:**
  - Exigir `fotos.frente` (toast "Tire a foto da frente do produto.").
  - Ler lote (trim, vazio → `null`) e vencimento (`<input type="date">` já entrega ISO; vazio → `null`; se `!isIsoDate` → toast "Vencimento inválido." e abortar).
  - Subir frente (e verso, se houver) com `buildFotoPath(usuarioAtual.id, uploadId, lado)`; **só se todos os uploads tiverem sucesso** fazer o insert; falha → toast "Erro ao enviar foto: …" e nada é inserido.
  - Insert acrescenta `responsavel: nomeResponsavel(usuarioAtual)`, `lote`, `vencimento`, `foto_frente_path`, `foto_verso_path` (`null` se não houver verso). `responsavel_id` vem do default `auth.uid()` — não enviar.
  - Após sucesso: esconder preview, limpar `fotos`.
- [ ] **Step 6: `onEditProduto`:** depois dos prompts de peso/unidade, dois prompts novos: `Lote (deixe em branco se não souber):` (pré-preenchido com `produto.lote ?? ''`) e `Vencimento dd/mm/aaaa (deixe em branco se não souber):` (pré-preenchido com `formatVencimento` se houver, senão `''`). Branco (após trim) → `null`; senão `parseDataBr`; resultado `null` → `window.alert('Vencimento inválido. Use dd/mm/aaaa.')` e **abortar sem salvar**. `update` inclui `lote` e `vencimento`. `responsavel` e fotos não mudam no editar.
- [ ] **Step 7: Verificação manual** (requer Task 9 aplicada): (a) adicionar produto com frente+verso → linha aparece com Responsável = seu nome, lote/vencimento, e 2 objetos no bucket em `produto-fotos/<seu user id>/<upload id>/`; (b) forçar falha (ex.: desligar a rede após a análise e clicar Adicionar) → toast de erro e **nenhuma linha nova**; (c) editar com `31/02/2026` → alerta e nada salvo; (d) produto antigo (sem responsavel) mostra `-`.
- [ ] **Step 8: Commit**

```bash
git add js/fotoPath.js js/fotoStorage.js js/app.js tests/fotoPath.test.js
git commit -m "feat: upload photos to supabase bucket and save responsavel/lote/vencimento on add and edit"
```

---

## Task 9: Rollout — Google OAuth, migrations, deploy e E2E

**Files:** nenhum código novo; ajuste de `.env.example`/README só se algo faltar.

Passos que **só o dono do projeto pode fazer** (credenciais/consoles — não automatizar):

- [ ] **Step 1: Google Cloud Console** → APIs & Services → Credentials → OAuth client ID (tipo *Web application*). Authorized redirect URI: `https://pnfmkqclpzluchrwnszn.supabase.co/auth/v1/callback`. Copiar Client ID e Client Secret.
- [ ] **Step 2: Supabase Dashboard** → Authentication → Providers → Google: habilitar e colar Client ID/Secret. Authentication → URL Configuration: *Site URL* = URL de produção na Vercel; *Redirect URLs* = URL de produção, previews (`https://*-<time>.vercel.app/**` se usar) e `http://localhost:3000`.

Passos de execução:

- [ ] **Step 3: Aplicar migration aditiva** `20261217_01_auth_lote_fotos.sql` no projeto Supabase (SQL Editor, ou `apply_migration` do MCP Supabase **com confirmação explícita do usuário antes**, por mexer no banco de produção). Verificar: `select column_name from information_schema.columns where table_name='produtos'` lista as 6 colunas novas; `select id, public from storage.buckets where id='produto-fotos'` → `public = false`. **Fallback:** se o `create policy` em `storage.objects` falhar com "must be owner", criar as 3 policies (select/insert/update, bucket `produto-fotos`, role `authenticated`) pela UI Storage → Policies.
- [ ] **Step 4: Rodar os passos de verificação manual pendentes** das Tasks 3, 6, 7 e 8 contra `vercel dev` (ou preview deploy). Incluir: enviar corpo com JSON inválido ao `/api/analyze` autenticado e anotar o status (pode ser 502; aceitável).
- [ ] **Step 5: Deploy.** Confirmar com o usuário o estado de `js/config.js` (hoje aponta pro projeto Supabase `pnfmkqclpzluchrwnszn` só no working tree; o deploy e o `api/analyze.js` importam esse arquivo, então a versão **commitada** precisa ter a URL/anon key corretas). Se o usuário confirmar, `git add js/config.js` num commit próprio `chore: point config to current supabase project`. Fazer push/deploy conforme o fluxo do usuário.
- [ ] **Step 6: Fechar cadastros antes do lockdown.** Supabase Dashboard → Authentication → Providers: **desabilitar o provider Email (ou ao menos os sign-ups)** e manter **Anonymous sign-ins desligado**. Senão qualquer pessoa com a anon key cria conta, vira `authenticated` (lê/edita tudo, gasta créditos da IA). Registrar a decisão do usuário sobre allowlist de e-mails/domínio (se quiser, tarefa extra: tabela `colaboradores(email)` usada nas policies RLS e no `api/analyze.js`).
- [ ] **Step 7: Aplicar `20261217_02_lockdown_rls.sql`** (mesma confirmação do Step 3) **depois** do deploy novo estar no ar e do Step 6. Verificar: com a anon key, sem login, `curl "$SUPABASE_URL/rest/v1/produtos?select=id" -H "apikey: $SUPABASE_ANON_KEY"` retorna `[]` (RLS bloqueia); logado no app, a tabela carrega normalmente e o Realtime atualiza entre duas abas/2 contas.
- [ ] **Step 8: E2E final com duas contas Google:** A adiciona produto (frente+verso) → B vê a linha em tempo real com Responsável = A; B edita lote; export `.xlsx` traz `LOTE`, `VENCIMENTO`, `RESPONSÁVEL` no fim; fotos visíveis no Storage do dashboard.

---

## Self-review (feito)

- **Cobertura:** login Google (T6, T9), RESPONSÁVEL (T4, T6, T8), LOTE e VENCIMENTO (T1–T4, T8), 2 fotos frente/verso (T3, T7), bucket (T5, T8), double-check manual preservado (campos editáveis no preview T7, opcionais T8, editar T8).
- **Tipos consistentes:** `PhotoData`, `buildFotoPath(userId, uploadId, lado)`, `nomeResponsavel(user)`, `mergeVersoAnalysis`, `buildUserContent(images)` usados com a mesma assinatura entre tasks. Chaves JSON da IA: `lote`, `vencimento` (ISO), idem nas colunas do banco.
- **Proporção:** código só onde assinatura + teste não determinam (prompt da IA descrito por regras, não por texto).
