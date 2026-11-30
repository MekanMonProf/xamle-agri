-- =====================================================================
-- XAMLE AGRI — fiches « Bon à savoir » (remplace les guides par étapes)
-- À exécuter une fois : SQL Editor > New query > coller > Run.
-- Ensuite, l'équipe peut modifier les textes dans Table Editor > guides.
-- =====================================================================

alter table public.guides add column if not exists resume text;
alter table public.guides add column if not exists avantages text[] not null default '{}';
alter table public.guides add column if not exists a_preparer text[] not null default '{}';

insert into public.guides (id, titre, resume, avantages, a_preparer, cout, ordre, publie) values ('gie', 'Le GIE', 'Travailler à plusieurs, avec une existence officielle.', array['Accéder aux financements réservés aux groupements', 'Vendre aux entreprises et aux marchés publics', 'Ouvrir un compte bancaire au nom du groupe'], array['Au moins 2 membres', 'La CNI de chaque membre', 'Le nom et l''activité du GIE', 'L''adresse du siège'], 'Coût et délai : [à renseigner par l''équipe]', 10, true)
on conflict (id) do update set titre = excluded.titre, resume = excluded.resume, avantages = excluded.avantages, a_preparer = excluded.a_preparer, cout = excluded.cout, ordre = excluded.ordre, publie = true;

insert into public.guides (id, titre, resume, avantages, a_preparer, cout, ordre, publie) values ('ninea', 'Le NINEA', 'Le numéro qui identifie votre activité auprès de l''État.', array['Facturer une entreprise ou l''État', 'Demander une subvention ou un crédit', 'Ouvrir un compte professionnel'], array['La CNI du responsable', 'Un certificat de résidence', 'Les statuts, pour un groupement'], 'Coût et délai : [à renseigner par l''équipe]', 20, true)
on conflict (id) do update set titre = excluded.titre, resume = excluded.resume, avantages = excluded.avantages, a_preparer = excluded.a_preparer, cout = excluded.cout, ordre = excluded.ordre, publie = true;

insert into public.guides (id, titre, resume, avantages, a_preparer, cout, ordre, publie) values ('rccm', 'Le RCCM', 'L''inscription officielle de votre structure au registre du commerce.', array['Prouver que votre activité existe légalement', 'Rassurer les acheteurs et les banques', 'Protéger le nom de votre structure'], array['La CNI du responsable', 'Les statuts, pour un GIE ou une société', 'L''adresse du siège'], 'Coût et délai : [à renseigner par l''équipe]', 30, true)
on conflict (id) do update set titre = excluded.titre, resume = excluded.resume, avantages = excluded.avantages, a_preparer = excluded.a_preparer, cout = excluded.cout, ordre = excluded.ordre, publie = true;

-- La carte professionnelle n'est plus affichée pour le moment.
update public.guides set publie = false where id not in ('gie', 'ninea', 'rccm');
