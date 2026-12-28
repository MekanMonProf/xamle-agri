-- XAMLE AGRI — Producteurs déjà formalisés ailleurs : vérification de leurs papiers
-- À exécuter une fois dans Supabase > SQL Editor (après dossiers.sql).
-- Ajoute le type de demande (FORMALISATION ou VERIFICATION) et les numéros déclarés.
-- Pour une VERIFICATION : statut 1 = papiers reçus, 5 = papiers vérifiés (producteur reconnu formalisé).

alter table public.dossiers add column if not exists type  text not null default 'FORMALISATION';
alter table public.dossiers add column if not exists ninea text;
alter table public.dossiers add column if not exists rccm  text;

do $$ begin
  alter table public.dossiers add constraint dossiers_type_ok check (type in ('FORMALISATION', 'VERIFICATION'));
exception when duplicate_object then null; end $$;

-- Envoi depuis l'application : formalisation (mandat + données) ou vérification (données + NINEA)
create or replace function public.soumettre_dossier(d jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.dossiers; t text := upper(coalesce(d ->> 'type', 'FORMALISATION'));
begin
  if t not in ('FORMALISATION', 'VERIFICATION') then raise exception 'Type de demande inconnu'; end if;
  if coalesce(trim(d ->> 'nom_activite'), '') = '' then raise exception 'Nom de l''activité manquant'; end if;
  if coalesce((d -> 'consentement' ->> 'donnees')::boolean, false) is not true then raise exception 'Consentement manquant'; end if;
  if t = 'FORMALISATION' and coalesce((d -> 'consentement' ->> 'mandat')::boolean, false) is not true then
    raise exception 'Mandat manquant';
  end if;
  if t = 'VERIFICATION' and length(regexp_replace(coalesce(d ->> 'ninea', ''), '\D', '', 'g')) < 7 then
    raise exception 'Numéro NINEA manquant';
  end if;
  insert into public.dossiers (type, ninea, rccm, forme, nom_activite, activite, commune, adresse, membres, pieces,
                               paiement, tel_paiement, langue, consentement)
  values (t, nullif(trim(d ->> 'ninea'), ''), nullif(trim(d ->> 'rccm'), ''),
          d ->> 'forme', d ->> 'nom_activite', d ->> 'activite', d ->> 'commune', d ->> 'adresse',
          coalesce(d -> 'membres', '[]'), coalesce(d -> 'pieces', '{}'),
          d ->> 'paiement', d ->> 'tel_paiement', d ->> 'langue',
          coalesce(d -> 'consentement', '{}') || jsonb_build_object('recu_le', now()))
  returning * into r;
  return jsonb_build_object('id', r.id, 'numero', r.numero, 'jeton', r.jeton);
end; $$;

revoke all on function public.soumettre_dossier(jsonb) from public;
grant execute on function public.soumettre_dossier(jsonb) to anon, authenticated;
