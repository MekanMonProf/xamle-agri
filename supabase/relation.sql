-- =====================================================================
-- XAMLE AGRI — Mise en relation acheteurs / vendeurs sur le Marché
-- Supabase > SQL Editor > New query > coller TOUT ce fichier > Run.
-- Peut être relancé sans danger. À lancer APRÈS marche.sql.
--
-- Principe :
--  * l'acheteur touche « Je suis intéressé » sur une offre : sa demande est
--    enregistrée (fonction marquer_interet) ; il reçoit un jeton pour la suivre ;
--  * le vendeur voit les demandes sur SES offres (avec le jeton de l'offre)
--    et accepte ou refuse ;
--  * le numéro du vendeur n'est donné à l'acheteur qu'après l'accord,
--    et le numéro de l'acheteur n'est donné au vendeur qu'après l'accord ;
--  * les conseillers voient toutes les mises en relation et peuvent répondre
--    à la place d'un vendeur qui n'a pas l'application.
-- =====================================================================

-- Le numéro du vendeur n'est plus lisible par tout le monde
revoke select on public.stocks from anon;
grant select (id, filiere, produit, vendeur, region, quantite, unite, prix, formalise, disponibilite,
              icone, couleur, publie, demo, cree_le, photo)
  on public.stocks to anon;
grant select (id, filiere, produit, vendeur, region, quantite, unite, prix, formalise, disponibilite,
              icone, couleur, publie, demo, cree_le, photo, telephone)
  on public.stocks to authenticated;   -- seuls les conseillers ont un compte

create table if not exists public.interets (
  id              uuid primary key default gen_random_uuid(),
  offre_id        uuid not null references public.stocks(id) on delete cascade,
  jeton           uuid not null default gen_random_uuid(),   -- remis à l'acheteur
  acheteur_nom    text not null,
  acheteur_tel    text not null,
  acheteur_region text,
  quantite        int  not null check (quantite > 0),
  message         text,
  statut          text not null default 'EN_ATTENTE' check (statut in ('EN_ATTENTE','ACCEPTEE','REFUSEE')),
  repondu_par     text,                                       -- 'VENDEUR' ou 'CONSEILLER'
  cree_le         timestamptz not null default now(),
  maj_le          timestamptz not null default now()
);
create index if not exists interets_offre on public.interets(offre_id);

alter table public.interets enable row level security;
revoke all on public.interets from anon;
grant select, update, delete on public.interets to authenticated;

drop policy if exists "conseillers : lire"      on public.interets;
drop policy if exists "conseillers : modifier"  on public.interets;
drop policy if exists "conseillers : supprimer" on public.interets;
create policy "conseillers : lire"      on public.interets for select to authenticated using (public.est_conseiller());
create policy "conseillers : modifier"  on public.interets for update to authenticated using (public.est_conseiller()) with check (public.est_conseiller());
create policy "conseillers : supprimer" on public.interets for delete to authenticated using (public.est_conseiller());

drop trigger if exists interets_maj on public.interets;
create trigger interets_maj before update on public.interets for each row execute function public.dossiers_maj();

-- 1. L'acheteur se déclare intéressé
create or replace function public.marquer_interet(i jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.interets;
begin
  if not exists (select 1 from public.stocks where id = (i ->> 'offre_id')::uuid and publie) then
    raise exception 'Offre introuvable';
  end if;
  if coalesce(trim(i ->> 'acheteur_nom'), '') = '' or coalesce(trim(i ->> 'acheteur_tel'), '') = '' then
    raise exception 'Nom et téléphone de l''acheteur obligatoires';
  end if;
  insert into public.interets (offre_id, acheteur_nom, acheteur_tel, acheteur_region, quantite, message)
  values ((i ->> 'offre_id')::uuid, trim(i ->> 'acheteur_nom'), trim(i ->> 'acheteur_tel'), i ->> 'acheteur_region',
          greatest(1, coalesce((i ->> 'quantite')::int, 1)), left(i ->> 'message', 300))
  returning * into r;
  return jsonb_build_object('id', r.id, 'jeton', r.jeton);
end; $$;

-- 2. L'acheteur suit sa demande ; le contact du vendeur n'apparaît qu'après l'accord
create or replace function public.suivre_interets(ids jsonb) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', it.id, 'statut', it.statut, 'maj_le', it.maj_le,
           'vendeur', case when it.statut = 'ACCEPTEE' then s.vendeur end,
           'telephone', case when it.statut = 'ACCEPTEE' then coalesce(s.telephone, '') end)), '[]'::jsonb)
  from jsonb_array_elements(ids) e
  join public.interets it on it.id = (e ->> 'id')::uuid and it.jeton = (e ->> 'jeton')::uuid
  join public.stocks s on s.id = it.offre_id;
$$;

-- 3. Le vendeur voit les demandes sur ses offres (jeton de chaque offre) ;
--    le numéro de l'acheteur n'apparaît qu'après l'accord
create or replace function public.demandes_recues(offres jsonb) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', it.id, 'offre_id', it.offre_id, 'acheteur_nom', it.acheteur_nom, 'acheteur_region', it.acheteur_region,
           'quantite', it.quantite, 'message', it.message, 'statut', it.statut, 'cree_le', it.cree_le,
           'acheteur_tel', case when it.statut = 'ACCEPTEE' then it.acheteur_tel end) order by it.cree_le desc), '[]'::jsonb)
  from jsonb_array_elements(offres) e
  join public.stocks s on s.id = (e ->> 'id')::uuid and s.jeton = (e ->> 'jeton')::uuid
  join public.interets it on it.offre_id = s.id;
$$;

-- 4. Le vendeur accepte ou refuse (avec le jeton de son offre)
create or replace function public.repondre_interet(p_id uuid, p_offre_jeton uuid, p_accepte boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.interets;
begin
  update public.interets it set statut = case when p_accepte then 'ACCEPTEE' else 'REFUSEE' end, repondu_par = 'VENDEUR'
  from public.stocks s
  where it.id = p_id and s.id = it.offre_id and s.jeton = p_offre_jeton
  returning it.* into r;
  if r.id is null then raise exception 'Demande introuvable'; end if;
  return jsonb_build_object('statut', r.statut, 'acheteur_tel', case when r.statut = 'ACCEPTEE' then r.acheteur_tel end);
end; $$;

revoke all on function public.marquer_interet(jsonb)                   from public;
revoke all on function public.suivre_interets(jsonb)                   from public;
revoke all on function public.demandes_recues(jsonb)                   from public;
revoke all on function public.repondre_interet(uuid, uuid, boolean)    from public;
grant execute on function public.marquer_interet(jsonb)                to anon, authenticated;
grant execute on function public.suivre_interets(jsonb)                to anon, authenticated;
grant execute on function public.demandes_recues(jsonb)                to anon, authenticated;
grant execute on function public.repondre_interet(uuid, uuid, boolean) to anon, authenticated;

-- 5. L'acheteur annule sa demande (avec son jeton)
create or replace function public.annuler_interet(p_id uuid, p_jeton uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  delete from public.interets where id = p_id and jeton = p_jeton;
  return found;
end; $$;
revoke all on function public.annuler_interet(uuid, uuid) from public;
grant execute on function public.annuler_interet(uuid, uuid) to anon, authenticated;
