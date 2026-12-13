-- =====================================================================
-- XAMLE AGRI — Marché partagé entre vendeurs + nouvelles SAE
-- Supabase > SQL Editor > New query > coller TOUT ce fichier > Run.
-- Peut être relancé sans danger.
--
-- Principe :
--  * un vendeur publie son offre depuis l'application (sans compte) par la
--    fonction publier_offre() et reçoit un jeton secret pour la retirer ;
--  * tout le monde voit les offres publiées (produit, vendeur, région,
--    quantité, prix, photo, téléphone), jamais le jeton.
-- =====================================================================

alter table public.stocks add column if not exists jeton     uuid default gen_random_uuid();
alter table public.stocks add column if not exists photo     text;   -- photo réduite (JPEG en base64)
alter table public.stocks add column if not exists telephone text;
alter table public.stocks alter column vendeur_id drop default;
alter table public.stocks drop constraint if exists stocks_photo_taille;
alter table public.stocks add constraint stocks_photo_taille check (photo is null or length(photo) < 400000);

-- Lecture publique de toutes les colonnes SAUF le jeton
revoke all on public.stocks from anon, authenticated;
grant select (id, filiere, produit, vendeur, region, quantite, unite, prix, formalise, disponibilite,
              icone, couleur, publie, demo, cree_le, photo, telephone)
  on public.stocks to anon, authenticated;

-- Publier une offre depuis l'application
create or replace function public.publier_offre(o jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.stocks;
begin
  if coalesce(trim(o ->> 'produit'), '') = '' then raise exception 'Produit manquant'; end if;
  if coalesce((o ->> 'quantite')::int, 0) <= 0 or coalesce((o ->> 'prix')::int, 0) <= 0 then
    raise exception 'Quantité ou prix invalide';
  end if;
  insert into public.stocks (vendeur_id, filiere, produit, vendeur, region, quantite, unite, prix, formalise,
                             disponibilite, icone, photo, telephone, publie, demo)
  values (null, coalesce(o ->> 'filiere', o ->> 'produit'), o ->> 'produit',
          coalesce(nullif(trim(o ->> 'vendeur'), ''), 'Producteur'), o ->> 'region',
          (o ->> 'quantite')::int, 'Kg', (o ->> 'prix')::int, coalesce((o ->> 'formalise')::boolean, false),
          'Nouveau • Disponible', coalesce(o ->> 'icone', 'sprout'), o ->> 'photo', o ->> 'telephone', true, false)
  returning * into r;
  return jsonb_build_object('id', r.id, 'jeton', r.jeton);
end; $$;

-- Retirer son offre (avec le jeton reçu à la publication)
create or replace function public.retirer_offre(p_id uuid, p_jeton uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  delete from public.stocks where id = p_id and jeton = p_jeton;
  return found;
end; $$;

revoke all on function public.publier_offre(jsonb)       from public;
revoke all on function public.retirer_offre(uuid, uuid)  from public;
grant execute on function public.publier_offre(jsonb)      to anon, authenticated;
grant execute on function public.retirer_offre(uuid, uuid) to anon, authenticated;

-- ---------------------------------------------------------------------
-- Nouvelles structures d'appui et d'encadrement (SAE)
-- Les textes entre crochets sont à compléter par l'équipe.
-- ---------------------------------------------------------------------
insert into public.structures (id, sigle, nom, categorie, etiquette, description, conditions, pieces, contact, ordre) values
  ('ana', 'ANA', 'Agence nationale de l''aquaculture', 'ENCADREMENT', 'Pisciculture',
   'Favorise le développement de l''aquaculture : conception des projets, encadrement technique et suivi des pisciculteurs.',
   'Producteurs, GIE et entreprises de pisciculture.', array['CNI valide']::text[], 'Bureaux et antennes régionales • Tél. : à confirmer', 150),
  ('plasepri', 'PLASEPRI', 'Plateforme d''appui au secteur privé et à la valorisation de la diaspora', 'FINANCEMENT', 'Financement des PME',
   'Soutient la création et le renforcement des petites et moyennes entreprises, notamment par des crédits accordés via les mutuelles d''épargne et de crédit partenaires.',
   '[À confirmer par l''équipe]', array['CNI valide','NINEA ou Récépissé GIE']::text[], 'Tél. : à confirmer', 160),
  ('onfp', 'ONFP', 'Office national de formation professionnelle', 'ENCADREMENT', 'Formation',
   'Formation professionnelle et renforcement des compétences. [Offre pour les producteurs à confirmer par l''équipe]',
   '[À confirmer par l''équipe]', array['CNI valide']::text[], 'Tél. : à confirmer', 170),
  ('unappp', 'UNAPPP', '[Nom complet à confirmer]', 'ENCADREMENT', '[À confirmer]',
   '[Description à compléter par l''équipe]', '[À confirmer]', '{}'::text[], 'Tél. : à confirmer', 180),
  ('senegal-numerique', 'Sénégal Numérique', 'Sénégal Numérique SA', 'ENCADREMENT', 'Numérique',
   '[Rôle pour les producteurs à préciser par l''équipe]', '[À confirmer]', '{}'::text[], 'Tél. : à confirmer', 190),
  ('fondstap', 'FONDSTAP', '[Nom complet à confirmer]', 'FINANCEMENT', '[À confirmer]',
   '[Description à compléter par l''équipe]', '[À confirmer]', '{}'::text[], 'Tél. : à confirmer', 200)
on conflict (id) do update set sigle = excluded.sigle, nom = excluded.nom, categorie = excluded.categorie,
  etiquette = excluded.etiquette, description = excluded.description, conditions = excluded.conditions,
  pieces = excluded.pieces, contact = excluded.contact, ordre = excluded.ordre, maj_le = now();
