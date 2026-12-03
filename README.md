# Pronostique Classements

Application de pronostics entre étudiants, avec des crédits entièrement fictifs.

## Fonctionnalités

- Création de compte et connexion par e-mail
- 1 000 crédits virtuels attribués à chaque nouveau compte
- Matières partagées : maths, physique, chimie, anglais, français et informatique
- Participants et cotes gérés par l'administration
- Pronostics enregistrés dans une base commune
- Pot commun distribué aux gagnants lors de la clôture du classement
- Historique personnel et classement général des joueurs

Les crédits n'ont aucune valeur monétaire. Aucun achat, dépôt, retrait ou paiement réel n'est proposé.

## Stack

- Vite
- Supabase Auth
- Supabase Database (Postgres, RLS et fonctions RPC)

## Configuration locale

1. Installer les dépendances : `npm install`
2. Copier `.env.example` vers `.env.local`
3. Renseigner l'URL Supabase et la clé publishable du projet
4. Lancer `npm run dev`

Ne jamais placer de clé `service_role` ou de clé secrète dans le navigateur. Seule la clé publishable doit être utilisée dans cette application.

## Administration

Le premier compte doit être promu administrateur depuis l'éditeur SQL Supabase, après son inscription :

```sql
update public.profiles
set role = 'admin'
where id = (
  select id from auth.users
  where email = 'adresse@example.com'
);
```

L'administrateur peut ensuite ajouter des matières et des participants, modifier les cotes, enregistrer les rangs définitifs et clôturer les pronostics.

## Déploiement

Le site de production est hébergé sur Vercel. Les variables suivantes doivent être configurées dans les environnements Production, Preview et Development :

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

Les modifications du dépôt GitHub ne sont pas automatiquement déployées tant que l'intégration GitHub de Vercel n'est pas reliée au projet.
