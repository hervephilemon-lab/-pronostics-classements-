# Pronostique Classements

Application web de démonstration de pronostics sur des classements entre étudiants, avec crédits fictifs.

## Lancer en local
```bash
npm install
npm run dev
```

## État actuel
Cette première version est une maquette interactive : matière, participants, ordre du classement, mises fictives, règlement de la première place et historique sont stockés dans le navigateur (localStorage). Les données ne sont donc pas partagées entre utilisateurs et ne constituent pas encore une plateforme multijoueur.

## Avant une vraie mise en ligne multijoueur
Il faudra connecter une base de données et une authentification (par exemple Supabase), déplacer les soldes et règlements côté serveur, sécuriser les actions administrateur et activer les politiques d'accès (RLS). Les crédits doivent rester gratuits, fictifs et non convertibles en argent réel.
