-- =====================================================================
-- XAMLE AGRI — Annuler une demande d'achat + remettre les offres d'exemple
-- Supabase > SQL Editor > New query > coller TOUT ce fichier > Run.
-- =====================================================================

-- 1. L'acheteur peut annuler sa demande (avec son jeton)
create or replace function public.annuler_interet(p_id uuid, p_jeton uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  delete from public.interets where id = p_id and jeton = p_jeton;
  return found;
end; $$;
revoke all on function public.annuler_interet(uuid, uuid) from public;
grant execute on function public.annuler_interet(uuid, uuid) to anon, authenticated;

-- 2. Les offres d'exemple ont disparu de la base : on les remet, seulement s'il n'y en a plus aucune
insert into public.stocks (filiere,produit,vendeur,region,quantite,unite,prix,formalise,disponibilite,icone,couleur,demo)
select * from (values
  ('Maraîchage','Piments Forts F1 sous serre','Coopérative Niayes Vertes (fictif)','Notto Gouye Diama (Thiès)',1200,'Kg',1400,true,'Stock immédiat • Chambre froide','flame','bg-red-50 text-red-700',true),
  ('Pisciculture','Tilapia Frais Calibré (450g+)','Ferme Piscicole Walo Aqua (fictif)','Richard-Toll (Saint-Louis)',850,'Kg',2300,true,'Récolte planifiable sous 5j','fish','bg-sky-50 text-sky-700',true),
  ('Aviculture','Poulets de Chair Prêts à Cuire','Aviculture Moderne (fictif)','Dakar / Rufisque',600,'Sujets',3200,true,'Abattage agréé • Hôtels & Restos','bird','bg-amber-50 text-amber-700',true),
  ('Apiculture','Miel Brut de Casamance (Fleurs sauvages)','GIE Apicole Kolda (fictif)','Kolda',300,'Litres',4500,false,'Stock disponible • Fûts alimentaires','droplet','bg-yellow-50 text-yellow-800',true),
  ('Transformation','Sankhal & Thiéré Séché Conditionné','GIE Femmes Transformatrices (fictif)','Fatick',900,'Kg',1100,true,'Sachet 1kg/5kg','wheat','bg-emerald-50 text-emerald-800',true)) as v(filiere,produit,vendeur,region,quantite,unite,prix,formalise,disponibilite,icone,couleur,demo)
where not exists (select 1 from public.stocks where demo);
