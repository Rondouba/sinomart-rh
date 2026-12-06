# Sinomart RH

Application web de gestion du personnel de Sinomart (N'Djamena) : annuaire, équipes, planning des repos, demandes de permission, validation, dossiers individuels, discipline, récapitulatif mensuel pour la paie.

Réalisée selon le cahier des charges v2.0 (décembre 2026).

## Fonctionnalités

| Module | Contenu |
| --- | --- |
| Authentification | Connexion, mot de passe temporaire à changer au premier accès, blocage après 5 échecs, déconnexion après inactivité, demandes de réinitialisation traitées par les administrateurs |
| Tableau de bord | Effectif attendu par poste, absences du jour, demandes en attente, alertes (effectif minimum, plannings non validés, demandes en retard) |
| Personnel | Annuaire filtrable, fiche employé, import Excel/CSV, désactivation sans suppression |
| Équipes | Poste, chef unique, suppléance datée |
| Planning | Grille mensuelle par équipe, contrôle du repos hebdomadaire (art. 209), jours fériés, effectif minimum, soumission par le chef et validation |
| Demandes | Six types d'absence, justificatif (PDF/image), régularisation sous 48 h, demi-journée, chevauchements interdits, plafond « événement familial » (art. 216) |
| Validation | File des demandes, première décision verrouillée en transaction, mise à jour automatique des compteurs |
| Dossier | Permissions, absences non justifiées, avertissements, mises à pied (réservés aux administrateurs), repos |
| Récapitulatif | État mensuel par poste et équipe, export Excel, impression PDF |
| Paramètres | Comptes, jours fériés, postes et effectif minimum, règles, journal des connexions, suppression des données de démonstration |
| Journal d'audit | Toutes les opérations, non modifiable (verrou en base de données) |

Interface en **français, anglais, arabe (de droite à gauche) et espagnol**, thème clair, sombre ou système, utilisable sur téléphone, tablette et ordinateur, installable sur l'écran d'accueil.

## Architecture (MVC)

```
src/
├── server/db/schema.ts        Modèle : tables, types, contraintes (Drizzle ORM, PostgreSQL)
├── server/services/           Modèle : règles de gestion et accès aux données
│   └── rules.ts               Règles pures (quota, repos hebdomadaire, décompte des jours), testées
├── server/controllers/        Contrôleurs : actions serveur (droits, validation Zod, appel des services)
├── server/auth/               Sessions, mots de passe, contrôle d'accès par profil
├── app/                       Vues : pages et composants React (Next.js, rendu serveur)
├── components/                Composants d'interface réutilisables
└── i18n/ + messages/          Traductions (fr, en, ar, es)
```

Pile : Next.js 16 (App Router, Server Actions), React 19, TypeScript, Tailwind CSS 4, Drizzle ORM, PostgreSQL (Neon), next-intl, Zod. Hébergement Vercel. Aucun service payant requis.

La langue et le thème sont résolus côté serveur avant l'affichage : aucun clignotement ni texte mélangé au rechargement.

## Installation locale

Prérequis : Node.js 26 (22.18 au minimum), une base PostgreSQL.

```bash
npm install
cp .env.example .env.local      # renseigner DATABASE_URL et le premier compte
npm run build                   # lit .env.local, applique les migrations, crée les données de référence, compile
npm start
```

Développement : `npm run dev`. Contrôles : `npm run lint`, `npm test`, `node scripts/check-i18n.mjs`.

## Variables d'environnement

| Variable | Rôle |
| --- | --- |
| `DATABASE_URL` | Connexion PostgreSQL (fournie par l'intégration Neon de Vercel) |
| `INITIAL_ADMIN_EMAIL` / `INITIAL_ADMIN_PASSWORD` | Premier compte Directeur général, créé s'il n'existe aucun compte ; mot de passe à changer à la première connexion |
| `DATABASE_URL_UNPOOLED` | Connexion directe utilisée par les migrations (fournie par l'intégration Neon) |
| `SEED_DEMO` / `DEMO_PASSWORD` | Données fictives de démonstration et comptes de démonstration ; supprimables depuis Paramètres › Démonstration. Ignoré en production sauf `SEED_DEMO_IN_PRODUCTION=true` |
| `APP_SECRET` | Clé de chiffrement des mots de passe provisoires (recommandée) |
| `AUTO_STAFF_ACCOUNTS` | `false` pour ne pas créer automatiquement les accès du personnel au déploiement |
| `ALLOW_PREVIEW_MIGRATE` | Autorise la migration pendant un déploiement de prévisualisation (avec une branche Neon dédiée seulement) |

## Déploiement (Vercel)

1. Importer le dépôt dans Vercel.
2. Onglet **Storage** : créer une base **Neon** (offre gratuite) et la connecter au projet ; `DATABASE_URL` est ajoutée automatiquement.
3. Ajouter les variables `INITIAL_ADMIN_EMAIL` et `INITIAL_ADMIN_PASSWORD`.
4. Déployer : la commande de build applique les migrations avant la compilation.
5. Une fois connecté, retirer `INITIAL_ADMIN_PASSWORD` des variables du projet.
6. Pour aligner la région des fonctions sur celle de la base, consulter `/api/health` (compte administrateur) puis régler la région dans `vercel.json`.

## Sécurité

Voir [docs/SECURITY.md](docs/SECURITY.md).
