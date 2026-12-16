-- =====================================================================
-- XAMLE AGRI — Demandes d'aide (écran « Orientation » de l'application)
-- Supabase > SQL Editor > New query > coller TOUT ce fichier > Run.
-- Peut être relancé sans danger. À lancer APRÈS dossiers.sql
-- (il réutilise la table des conseillers et la fonction est_conseiller()).
--
-- Même principe que les dossiers :
--  * le téléphone ENVOIE la demande par soumettre_aide() et reçoit
--    un numéro + un jeton secret ;
--  * il ne relit que l'ÉTAPE de ses propres demandes (avec ce jeton) ;
--  * seuls les conseillers connectés voient les demandes et les font avancer.
-- =====================================================================

create sequence if not exists public.aides_numero start 1001;

create table if not exists public.aides (
  id              uuid primary key default gen_random_uuid(),
  numero          text unique not null default ('AI-' || nextval('public.aides_numero')),
  jeton           uuid not null default gen_random_uuid(),
  etape           int  not null default 1 check (etape between 1 and 5),
  -- 1 Demande reçue · 2 Formulaire préparé · 3 Relecture et signature · 4 Dépôt chez le partenaire · 5 Réponse du partenaire
  opp_id          text,
  opp_titre       text not null,
  opp_org         text,
  usage           text,
  nom             text,
  telephone       text,
  region          text,
  structure       text,
  activite        text,
  dossier_numero  text,
  consentement    jsonb not null default '{}',
  note_conseiller text,
  cree_le         timestamptz not null default now(),
  maj_le          timestamptz not null default now()
);

revoke all on public.aides from anon;
grant select, update, delete on public.aides to authenticated;
alter table public.aides enable row level security;

drop policy if exists "conseillers : lire"      on public.aides;
drop policy if exists "conseillers : modifier"  on public.aides;
drop policy if exists "conseillers : supprimer" on public.aides;
create policy "conseillers : lire"      on public.aides for select to authenticated using (public.est_conseiller());
create policy "conseillers : modifier"  on public.aides for update to authenticated using (public.est_conseiller()) with check (public.est_conseiller());
create policy "conseillers : supprimer" on public.aides for delete to authenticated using (public.est_conseiller());

create or replace function public.aides_maj() returns trigger language plpgsql as $$
begin new.maj_le := now(); return new; end; $$;
drop trigger if exists aides_maj on public.aides;
create trigger aides_maj before update on public.aides for each row execute function public.aides_maj();

-- Envoi d'une demande depuis l'application (sans compte)
create or replace function public.soumettre_aide(a jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.aides;
begin
  if coalesce(trim(a ->> 'opp_titre'), '') = '' then raise exception 'Aide non précisée'; end if;
  if coalesce((a -> 'consentement' ->> 'accord')::boolean, false) is not true then raise exception 'Accord manquant'; end if;
  insert into public.aides (opp_id, opp_titre, opp_org, usage, nom, telephone, region, structure, activite, dossier_numero, consentement)
  values (a ->> 'opp_id', a ->> 'opp_titre', a ->> 'opp_org', left(a ->> 'usage', 1000),
          a ->> 'nom', a ->> 'telephone', a ->> 'region', a ->> 'structure', a ->> 'activite', a ->> 'dossier_numero',
          coalesce(a -> 'consentement', '{}') || jsonb_build_object('recu_le', now()))
  returning * into r;
  return jsonb_build_object('id', r.id, 'numero', r.numero, 'jeton', r.jeton);
end; $$;

-- Le producteur relit l'étape de SES demandes : liste de {id, jeton}
create or replace function public.suivre_aides(liste jsonb) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'etape', a.etape, 'note', a.note_conseiller, 'maj_le', a.maj_le)), '[]'::jsonb)
  from public.aides a
  join jsonb_array_elements(coalesce(liste, '[]'::jsonb)) x
    on a.id::text = x ->> 'id' and a.jeton::text = x ->> 'jeton';
$$;

revoke all on function public.soumettre_aide(jsonb) from public;
revoke all on function public.suivre_aides(jsonb)   from public;
grant execute on function public.soumettre_aide(jsonb) to anon, authenticated;
grant execute on function public.suivre_aides(jsonb)   to anon, authenticated;

-- Vérification (doit afficher 0 la première fois)
select count(*) as demandes_d_aide from public.aides;
