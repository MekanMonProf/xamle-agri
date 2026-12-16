-- XAMLE AGRI — mise à jour des noms de deux structures (SAE)
-- Supabase > SQL Editor > coller > Run. Peut être relancé sans danger.
update public.structures set
  sigle = 'FONSTAB',
  nom = 'Fonds d''appui à la stabulation',
  etiquette = 'Élevage',
  description = 'Appui aux éleveurs pour passer à l''élevage en stabulation (bétail nourri et logé en étable). [Détails de l''offre à confirmer par l''équipe]',
  maj_le = now()
where id = 'fondstap';

update public.structures set
  nom = 'Unité nationale d''appui aux partenariats public-privé',
  maj_le = now()
where id = 'unappp';

select id, sigle, nom from public.structures where id in ('fondstap', 'unappp');
