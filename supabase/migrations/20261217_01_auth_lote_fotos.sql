-- Migration 01 (aditiva e idempotente): login Google, responsável, lote,
-- vencimento e fotos (frente/verso) dos produtos.
--
-- Esta migration NÃO remove nenhum acesso existente. As policies antigas
-- `*_public` continuam valendo, então o app em produção segue funcionando
-- até a migration 02 (20261217_02_lockdown_rls.sql) ser aplicada.

-- 1) Novas colunas em produtos (todas nullable) -----------------------------
alter table produtos add column if not exists responsavel text;
alter table produtos add column if not exists responsavel_id uuid default auth.uid() references auth.users(id) on delete set null;
alter table produtos add column if not exists lote text;
alter table produtos add column if not exists vencimento date;
alter table produtos add column if not exists foto_frente_path text;
alter table produtos add column if not exists foto_verso_path text;

-- 2) Bucket privado de fotos -------------------------------------------------
insert into storage.buckets (id, name, public)
values ('produto-fotos', 'produto-fotos', false)
on conflict (id) do nothing;

-- 3) Policies do bucket (somente usuários autenticados) ----------------------
-- O update é necessário para o upload com upsert.
drop policy if exists "produto_fotos_select_authenticated" on storage.objects;
create policy "produto_fotos_select_authenticated" on storage.objects
  for select to authenticated
  using (bucket_id = 'produto-fotos');

drop policy if exists "produto_fotos_insert_authenticated" on storage.objects;
create policy "produto_fotos_insert_authenticated" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'produto-fotos');

drop policy if exists "produto_fotos_update_authenticated" on storage.objects;
create policy "produto_fotos_update_authenticated" on storage.objects
  for update to authenticated
  using (bucket_id = 'produto-fotos')
  with check (bucket_id = 'produto-fotos');

-- 4) Policies de produtos para usuários autenticados -------------------------
drop policy if exists "produtos_select_authenticated" on produtos;
create policy "produtos_select_authenticated" on produtos
  for select to authenticated
  using (true);

drop policy if exists "produtos_insert_authenticated" on produtos;
create policy "produtos_insert_authenticated" on produtos
  for insert to authenticated
  with check (responsavel_id = auth.uid());

drop policy if exists "produtos_update_authenticated" on produtos;
create policy "produtos_update_authenticated" on produtos
  for update to authenticated
  using (true);

-- 5) Policy de catalogo_produtos para usuários autenticados ------------------
drop policy if exists "catalogo_produtos_select_authenticated" on catalogo_produtos;
create policy "catalogo_produtos_select_authenticated" on catalogo_produtos
  for select to authenticated
  using (true);
