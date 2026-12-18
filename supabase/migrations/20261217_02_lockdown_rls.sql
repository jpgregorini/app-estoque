-- Migration 02: remove o acesso anônimo (policies `*_public`).
--
-- Aplicar SOMENTE depois que o app com login Google estiver publicado e a
-- migration 01 (20261217_01_auth_lote_fotos.sql) já estiver aplicada. Depois
-- desta migration, apenas usuários autenticados leem/escrevem produtos e
-- leem o catálogo.

drop policy if exists "produtos_select_public" on produtos;
drop policy if exists "produtos_insert_public" on produtos;
drop policy if exists "produtos_update_public" on produtos;
drop policy if exists "catalogo_produtos_select_public" on catalogo_produtos;
