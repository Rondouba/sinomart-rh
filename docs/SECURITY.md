# Sécurité

## Authentification
- Mots de passe hachés avec bcrypt (coût 12) ; politique : 10 caractères minimum, une lettre et un chiffre.
- Premier mot de passe toujours temporaire, changement imposé à la connexion.
- 5 échecs consécutifs : compte bloqué 15 minutes. 20 échecs par adresse IP en 15 minutes : nouvelles tentatives refusées. Le compteur est incrémenté en base de façon atomique, avant la vérification du mot de passe : des tentatives envoyées en rafale ne contournent pas la limite.
- Message d'erreur identique que le compte existe, soit bloqué, désactivé ou inexistant ; les écritures non indispensables sont faites après la réponse.
- « Mot de passe oublié » : réponse immédiate et identique, traitement après la réponse, 10 demandes par heure et par adresse IP.
- Un mauvais mot de passe actuel lors d'un changement compte comme un échec de connexion.
- Session : jeton aléatoire de 256 bits dans un cookie `__Host-srh_session` (`srh_session` en développement local), `HttpOnly`, `Secure`, `SameSite=Lax`. Seule l'empreinte SHA-256 du jeton est stockée.
- Expiration : 12 h au maximum, déconnexion après 30 minutes d'inactivité (paramétrable). Changer de mot de passe ferme toutes les sessions et en ouvre une nouvelle ; désactiver un compte ferme toutes ses sessions.
- Aucune inscription libre ; « mot de passe oublié » crée une demande traitée par un administrateur.

## Contrôle d'accès
- Quatre profils : employé, chef d'équipe, responsable du personnel, Directeur général.
- Connexion par e-mail ou par matricule. Chaque employé actif reçoit automatiquement un accès (au déploiement, à la création de sa fiche, à l'import), avec un mot de passe provisoire à changer à la première connexion.
- Le mot de passe provisoire est conservé chiffré (AES-256-GCM, clé tirée de `APP_SECRET` ou de `DATABASE_URL`, jamais stockée en base) uniquement jusqu'au premier changement ; les administrateurs peuvent le consulter pour le remettre, et chaque consultation est inscrite au journal d'audit.
- Présence : « en ligne » si une page a donné signe de vie depuis moins de 2 min 30 ; la déconnexion rend aussitôt « hors ligne ». Les signaux de présence ne prolongent pas la session.
- Un employé ne voit que son espace : ses demandes, ses repos, ses souhaits de repos et la messagerie. Les pages Personnel et Planning le renvoient vers son espace ; les actions du planning sont réservées à l'encadrement.
- Désigner un employé chef d'équipe lui donne les droits de chef ; l'ancien chef repasse au profil employé.
- Chaque page et chaque action serveur vérifie la session et le profil ; masquer un bouton n'est jamais une protection.
- Un chef d'équipe n'accède qu'à son équipe (et à l'équipe dont il est suppléant pendant la période prévue). Une fiche hors périmètre répond « introuvable ».
- Avertissements, mises à pied et certificats médicaux : administrateurs uniquement. Dans le planning et le tableau de bord, une mise à pied ou une absence non justifiée apparaît au chef d'équipe comme « Indisponible », sans le motif (RG25).
- Paramètres sensibles (postes, règles, suppression de la démonstration) : Directeur général uniquement. Le responsable du personnel gère les comptes de chef d'équipe ; les comptes d'administrateur relèvent du Directeur général. Personne ne peut modifier ou désactiver son propre compte, y compris en passant par la fiche employé ; le dernier Directeur général actif ne peut pas être désactivé.
- Séparation des tâches : un responsable du personnel ne statue pas sur une demande qui le concerne.
- `/api/health` (région d'exécution et latence de la base) : administrateurs uniquement, répond 404 aux autres.

## Messagerie interne
- Seuls les membres d'une conversation peuvent la lire ou y écrire ; une conversation inconnue répond « introuvable ».
- Messages en texte brut (2 000 caractères au plus), affichés sans HTML ; 20 messages par minute et par compte.
- Fichiers joints : PDF, images, Word, Excel, PowerPoint ; type vérifié sur le contenu ; 3 fichiers et 2 Mo par fichier ; 50 fichiers par jour et par compte. Téléchargement réservé aux membres de la conversation (404 sinon), avec `nosniff` et CSP `sandbox`.
- L'interrogation automatique des nouveaux messages ne prolonge pas la session.

## Données
- Requêtes paramétrées (Drizzle ORM) ; validation de toutes les entrées avec Zod.
- Justificatifs : 2 Mo maximum, 30 dépôts par utilisateur et par 24 h, type vérifié sur le contenu (signature PDF/JPEG/PNG/WEBP), stockés en base, servis uniquement après contrôle des droits, avec `nosniff` et une politique de contenu « sandbox ».
- Import Excel : volume décompressé et nombre de fichiers de l'archive contrôlés avant lecture (protection contre les « bombes zip »).
- Décisions sur les demandes : mise à jour conditionnelle en transaction ; une seule décision possible. Les demandes d'un même employé et les plannings d'une même équipe sont sérialisés par verrou.
- Journal d'audit : chaque opération, avec auteur, date, adresse IP, valeurs avant et après. Des déclencheurs PostgreSQL interdisent toute modification, suppression ou vidage (`TRUNCATE`).

## En-têtes HTTP
- Content-Security-Policy avec nonce par requête et `strict-dynamic` ; `frame-ancestors 'none'`.
- HSTS, X-Frame-Options DENY, X-Content-Type-Options nosniff, Referrer-Policy, Permissions-Policy, Cross-Origin-Opener-Policy, Cross-Origin-Resource-Policy.
- `style-src 'unsafe-inline'` reste nécessaire au rendu de Next.js et du thème ; les scripts, eux, sont limités par nonce.
- Les actions serveur de Next.js vérifient l'origine de la requête (protection CSRF).

## Protection des données personnelles
Le traitement relève de la loi n° 007/PR/2015 (Tchad). Sinomart doit vérifier auprès de l'ANSICE les formalités applicables, notamment pour l'hébergement des données hors du Tchad.

## Déploiement
- Les déploiements de prévisualisation ne migrent pas la base de production (`ALLOW_PREVIEW_MIGRATE=true` uniquement avec une branche Neon dédiée).
- Les migrations prennent un verrou PostgreSQL et utilisent la connexion directe (`DATABASE_URL_UNPOOLED`) quand elle existe.
- Les données de démonstration ne sont jamais créées en production, sauf `SEED_DEMO_IN_PRODUCTION=true` ; leurs comptes doivent changer de mot de passe à la première connexion.
- `INITIAL_ADMIN_PASSWORD` est à retirer des variables Vercel une fois le premier compte créé.
- Dépôt public : garder activée la protection des forks dans Vercel (Git Fork Protection).
