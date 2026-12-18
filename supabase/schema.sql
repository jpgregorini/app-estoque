-- Estado final do schema (após as migrations 20261217_01 e 20261217_02).
-- Acesso somente para usuários autenticados (login Google); sem policies anônimas.

create table if not exists produtos (
  id bigint generated always as identity primary key,
  nome text not null,
  tipo text not null check (tipo in ('seco', 'resfriado', 'congelado')),
  quantidade integer not null check (quantidade >= 0),
  produto_novo boolean not null default false,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  peso_volume_unidade numeric check (peso_volume_unidade is null or peso_volume_unidade > 0),
  unidade_medida text check (unidade_medida is null or unidade_medida in ('g', 'ml', 'kg', 'l')),
  responsavel text,
  responsavel_id uuid default auth.uid() references auth.users(id) on delete set null,
  lote text,
  vencimento date,
  foto_frente_path text,
  foto_verso_path text,
  constraint peso_volume_unidade_par check ((peso_volume_unidade is null) = (unidade_medida is null))
);

alter table produtos enable row level security;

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

alter publication supabase_realtime add table produtos;

create table if not exists catalogo_produtos (
  id bigint generated always as identity primary key,
  marca text,
  produto text not null,
  unidades text[] not null default '{}'
);

alter table catalogo_produtos enable row level security;

drop policy if exists "catalogo_produtos_select_authenticated" on catalogo_produtos;
create policy "catalogo_produtos_select_authenticated" on catalogo_produtos
  for select to authenticated
  using (true);

-- Bucket privado de fotos dos produtos (frente/verso).
insert into storage.buckets (id, name, public)
values ('produto-fotos', 'produto-fotos', false)
on conflict (id) do nothing;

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
