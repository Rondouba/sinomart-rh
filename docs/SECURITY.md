# Sécurité

## Authentification
- Mots de passe hachés avec bcrypt (coût 12) ; politique : 10 caractères minimum, une lettre et un chiffre.
- Premier mot de passe toujours temporaire, changement imposé à la connexion.
- 5 échecs consécutifs : compte bloqué 15 minutes. 20 échecs par adresse IP en 15 minutes : nouvelles tentatives refusées.
- Temps de réponse identique que le compte existe ou non ; message d'erreur identique.
- Session : jeton aléatoire de 256 bits dans un cookie `__Host-`, `HttpOnly`, `Secure`, `SameSite=Lax`. Seule l'empreinte SHA-256 du jeton est stockée.
- Expiration : 12 h au maximum, déconnexion après 30 minutes d'inactivité (paramétrable). Changer de mot de passe ferme les autres sessions ; désactiver un compte ferme toutes ses sessions.
- Aucune inscription libre ; « mot de passe oublié » crée une demande traitée par un administrateur.

## Contrôle d'accès
- Trois profils : chef d'équipe, responsable du personnel, Directeur général.
- Chaque page et chaque action serveur vérifie la session et le profil ; masquer un bouton n'est jamais une protection.
- Un chef d'équipe n'accède qu'à son équipe (et à l'équipe dont il est suppléant pendant la période prévue). Une fiche hors périmètre répond « introuvable ».
- Avertissements, mises à pied et certificats médicaux : administrateurs uniquement.
- Paramètres sensibles (postes, règles, suppression de la démonstration, comptes de Directeur général) : Directeur général uniquement. Personne ne peut modifier ou désactiver son propre compte ; le dernier Directeur général actif ne peut pas être désactivé.

## Données
- Requêtes paramétrées (Drizzle ORM) ; validation de toutes les entrées avec Zod.
- Justificatifs : 2 Mo maximum, type vérifié sur le contenu (signature PDF/JPEG/PNG/WEBP), stockés en base, servis uniquement après contrôle des droits, avec `nosniff` et une politique de contenu « sandbox ».
- Décisions sur les demandes : mise à jour conditionnelle en transaction ; une seule décision possible.
- Journal d'audit : chaque opération, avec auteur, date, adresse IP, valeurs avant et après. Un déclencheur PostgreSQL interdit toute modification ou suppression.

## En-têtes HTTP
- Content-Security-Policy avec nonce par requête et `strict-dynamic` ; `frame-ancestors 'none'`.
- HSTS, X-Frame-Options DENY, X-Content-Type-Options nosniff, Referrer-Policy, Permissions-Policy, Cross-Origin-Opener-Policy.
- Les actions serveur de Next.js vérifient l'origine de la requête (protection CSRF).

## Protection des données personnelles
Le traitement relève de la loi n° 007/PR/2015 (Tchad). Sinomart doit vérifier auprès de l'ANSICE les formalités applicables, notamment pour l'hébergement des données hors du Tchad.
