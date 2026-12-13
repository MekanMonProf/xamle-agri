-- =====================================================================
-- XAMLE AGRI — Espace conseiller : réception des dossiers de formalisation
-- Supabase > SQL Editor > New query > coller TOUT ce fichier > Run.
-- Peut être relancé sans danger.
--
-- Principe de sécurité :
--  * le téléphone du producteur ENVOIE son dossier par la fonction
--    soumettre_dossier() et reçoit un numéro + un jeton secret ;
--  * il ne peut relire que le STATUT de son propre dossier (avec ce jeton) ;
--  * seuls les conseillers (comptes listés dans public.conseillers,
--    connectés avec leur e-mail et mot de passe) voient le contenu
--    des dossiers et les font avancer.
-- =====================================================================

create sequence if not exists public.dossiers_numero start 1001;

create table if not exists public.dossiers (
  id             uuid primary key default gen_random_uuid(),
  numero         text unique not null default ('XA-' || nextval('public.dossiers_numero')),
  jeton          uuid not null default gen_random_uuid(),
  statut         int  not null default 1 check (statut between 1 and 5),
  -- 1 Dossier envoyé · 2 Vérification · 3 Paiement · 4 Dépôt · 5 Documents disponibles
  forme          text,                       -- Entreprise individuelle, GIE, Coopérative
  nom_activite   text not null,
  activite       text,
  commune        text,
  adresse        text,
  membres        jsonb not null default '[]',
  pieces         jsonb not null default '{}', -- photos réduites (JPEG en base64)
  paiement       text,
  tel_paiement   text,
  langue         text,
  consentement   jsonb not null default '{}', -- mandat + données (loi 2008-12), avec date
  note_conseiller text,
  cree_le        timestamptz not null default now(),
  maj_le         timestamptz not null default now(),
  constraint pieces_taille check (pg_column_size(pieces) < 4000000)
);

create table if not exists public.conseillers (
  email text primary key,
  nom   text
);

-- Ce projet ne donne pas de droits par défaut : on les accorde aux seuls conseillers connectés
-- (les règles ci-dessous limitent ensuite aux comptes listés dans public.conseillers).
revoke all on public.dossiers from anon;
grant select, update, delete on public.dossiers to authenticated;

alter table public.dossiers    enable row level security;
alter table public.conseillers enable row level security;  -- aucune règle : invisible depuis l'application

-- Le compte connecté est-il un conseiller ?
create or replace function public.est_conseiller() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.conseillers c
                 where lower(c.email) = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;

drop policy if exists "conseillers : lire"      on public.dossiers;
drop policy if exists "conseillers : modifier"  on public.dossiers;
drop policy if exists "conseillers : supprimer" on public.dossiers;
create policy "conseillers : lire"      on public.dossiers for select to authenticated using (public.est_conseiller());
create policy "conseillers : modifier"  on public.dossiers for update to authenticated using (public.est_conseiller()) with check (public.est_conseiller());
create policy "conseillers : supprimer" on public.dossiers for delete to authenticated using (public.est_conseiller());

create or replace function public.dossiers_maj() returns trigger language plpgsql as $$
begin new.maj_le := now(); return new; end; $$;
drop trigger if exists dossiers_maj on public.dossiers;
create trigger dossiers_maj before update on public.dossiers for each row execute function public.dossiers_maj();

-- Envoi d'un dossier depuis l'application (sans compte)
create or replace function public.soumettre_dossier(d jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.dossiers;
begin
  if coalesce(trim(d ->> 'nom_activite'), '') = '' then raise exception 'Nom de l''activité manquant'; end if;
  if coalesce((d -> 'consentement' ->> 'mandat')::boolean, false) is not true
     or coalesce((d -> 'consentement' ->> 'donnees')::boolean, false) is not true then
    raise exception 'Consentement manquant';
  end if;
  insert into public.dossiers (forme, nom_activite, activite, commune, adresse, membres, pieces,
                               paiement, tel_paiement, langue, consentement)
  values (d ->> 'forme', d ->> 'nom_activite', d ->> 'activite', d ->> 'commune', d ->> 'adresse',
          coalesce(d -> 'membres', '[]'), coalesce(d -> 'pieces', '{}'),
          d ->> 'paiement', d ->> 'tel_paiement', d ->> 'langue',
          coalesce(d -> 'consentement', '{}') || jsonb_build_object('recu_le', now()))
  returning * into r;
  return jsonb_build_object('id', r.id, 'numero', r.numero, 'jeton', r.jeton);
end; $$;

-- Le producteur relit le statut de SON dossier (numéro + jeton secret)
create or replace function public.statut_dossier(p_id uuid, p_jeton uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('statut', statut, 'note', note_conseiller, 'maj_le', maj_le, 'numero', numero)
  from public.dossiers where id = p_id and jeton = p_jeton;
$$;

revoke all on function public.soumettre_dossier(jsonb) from public;
revoke all on function public.statut_dossier(uuid, uuid) from public;
grant execute on function public.soumettre_dossier(jsonb)     to anon, authenticated;
grant execute on function public.statut_dossier(uuid, uuid)   to anon, authenticated;
grant execute on function public.est_conseiller()             to authenticated;

-- ---------------------------------------------------------------------
-- Comptes conseillers : créer d'abord le compte dans
-- Authentication > Users > Add user (e-mail + mot de passe, « Auto confirm »),
-- puis ajouter son e-mail ici et relancer ces lignes.
-- ---------------------------------------------------------------------
insert into public.conseillers (email, nom) values
  ('mekancamara@gmail.com', 'Conseiller XAMLE AGRI')
on conflict (email) do nothing;
