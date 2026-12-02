-- ===========================================================================
-- update-2026-11-25.sql — Mise à jour du 25 novembre 2026 : le chiffrement
-- ===========================================================================
--
-- POURQUOI CE FICHIER
--   Le projet doit protéger ce que MySQL n'a pas à afficher en clair : le nom
--   d'une configuration, le budget déclaré et le coût total engagé. Ces trois
--   valeurs parlent de la personne, pas des pièces. Le catalogue (noms de
--   processeurs, cartes graphiques, caractéristiques, prix des composants,
--   mesures de FPS) reste en clair, parce qu'il est public et que le site s'en
--   sert pour comparer — un champ chiffré ne peut plus être trié ni joint par
--   MySQL.
--
-- CE QUE CE SCRIPT FAIT : IL AJOUTE, IL NE RETIRE RIEN
--   Trois colonnes « ombres » sont ajoutées à côté des anciennes :
--
--     name_enc         VARCHAR(1024)  l'enveloppe chiffrée du nom
--     budget_enc       VARCHAR(255)   l'enveloppe chiffrée du budget
--     total_price_enc  VARCHAR(255)   l'enveloppe chiffrée du total
--
--   Elles sont NULL par défaut : une base qui n'a pas encore été migrée
--   continue de lire les anciennes colonnes `name`, `budget`, `total_price`,
--   et le site fonctionne exactement comme avant. C'est ce qui rend la
--   migration réversible — voir plus bas.
--
--   Pourquoi 1024 pour un nom de 150 caractères : l'enveloppe contient le
--   nonce (12 octets), le tag d'intégrité (16 octets) et le chiffré, le tout
--   encodé en base64. `VARCHAR(n)` compte des CARACTÈRES, or AES chiffre des
--   OCTETS, et `clean_text()` compte les caractères : un nom de 150 caractères
--   latins donne 150 octets, donc 243 caractères d'enveloppe (le cas courant),
--   mais 150 caractères non latins peuvent en donner 600, donc 843. 512 aurait
--   refusé une saisie licite. 1024 couvre le pire cas sans gouffre. Les
--   montants, eux, font au pire 13 caractères (« 9999999999.99 »), soit 59
--   caractères d'enveloppe : 255 suffit largement.
--
-- CE QUE CE SCRIPT NE FAIT PAS
--   - Il ne chiffre AUCUNE ligne : c'est le travail de backend/crypto-migrate.php,
--     qui a besoin de la clé pour le faire, et qui refuse de marcher sans elle.
--   - Il ne supprime aucune colonne, aucune table, aucune ligne.
--   - Il ne touche ni au catalogue, ni aux prix, ni aux benchmarks.
--
-- COMMENT LE LANCER
--   1. Démarrer Apache et MySQL dans XAMPP, ouvrir phpMyAdmin.
--   2. Cliquer sur la base `buildwise` dans la colonne de gauche.
--   3. Onglet « Importer » → choisir ce fichier → « Exécuter ».
--   4. Contrôler que les trois colonnes sont apparues : la dernière requête du
--      fichier les liste.
--
--   En ligne de commande, la même chose :
--     "C:\xampp\mysql\bin\mysql.exe" -u root buildwise < "C:\xampp\htdocs\BuildWise-MySQL\database\update-2026-11-25.sql"
--
--   Puis, pour chiffrer réellement les lignes déjà présentes :
--     "C:\xampp\php\php.exe" "C:\xampp\htdocs\BuildWise-MySQL\backend\crypto-migrate.php"
--        (affiche ce qui SERAIT fait, sans rien écrire)
--     "C:\xampp\php\php.exe" "...\backend\crypto-migrate.php" --apply
--     "C:\xampp\php\php.exe" "...\backend\crypto-migrate.php" --apply --purge-plain
--        (met les anciennes colonnes à NULL, seulement quand tout relit bien)
--
-- COMMENT REVENIR EN ARRIÈRE
--   Tant que `--purge-plain` n'a pas été lancé, les anciennes colonnes sont
--   intactes : `crypto-migrate.php --revert` vide les colonnes chiffrées et le
--   site retombe sur le texte d'origine, sans rien perdre.
--
--   Après `--purge-plain`, la valeur en clair n'existe plus dans la base : le
--   retour arrière passe par un re-chiffrement avec la même clé, ou par la
--   sauvegarde SQL du jour (dossier `backups/`, règle du projet).
--
--   Pour retirer complètement les colonnes (déconseillé, c'est de la
--   destruction) :
--     ALTER TABLE `configurations`
--       DROP COLUMN `name_enc`, DROP COLUMN `budget_enc`, DROP COLUMN `total_price_enc`;
--
-- AVANT DE LE LANCER : fais une sauvegarde (dossier `backups/`). C'est la règle
-- du projet : aucune structure ne bouge sans sauvegarde préalable.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 1. Les trois colonnes qui recevront les enveloppes AES-256-GCM.
--    NULL = « rien de chiffré ici », donc l'ancienne colonne reprend la main.
-- ---------------------------------------------------------------------------
ALTER TABLE `configurations`
  ADD COLUMN `name_enc`        VARCHAR(1024) NULL DEFAULT NULL AFTER `name`,
  ADD COLUMN `budget_enc`      VARCHAR(255) NULL DEFAULT NULL AFTER `budget`,
  ADD COLUMN `total_price_enc` VARCHAR(255) NULL DEFAULT NULL AFTER `total_price`;

-- ---------------------------------------------------------------------------
-- 2. `name` devient facultatif, pour la seule raison qui compte : une
--    configuration dont le nom est chiffré n'a plus rien à écrire dans la
--    colonne en clair. Les lignes existantes gardent leur valeur, elles ne
--    passent pas à NULL — c'est un relâchement de contrainte, pas une écriture.
--    `budget` et `total_price` étaient déjà NULL autorisés, rien à changer.
-- ---------------------------------------------------------------------------
ALTER TABLE `configurations`
  MODIFY COLUMN `name` VARCHAR(150) NULL DEFAULT NULL;

-- ---------------------------------------------------------------------------
-- 3. Vérification : les trois lignes doivent apparaître, toutes NULL autorisées.
-- ---------------------------------------------------------------------------
SELECT `TABLE_NAME`, `COLUMN_NAME`, `COLUMN_TYPE`, `IS_NULLABLE`
FROM `information_schema`.`COLUMNS`
WHERE `TABLE_SCHEMA` = DATABASE()
  AND `TABLE_NAME` = 'configurations'
  AND `COLUMN_NAME` IN ('name_enc', 'budget_enc', 'total_price_enc');

-- ---------------------------------------------------------------------------
-- 4. Ce que la base contient, avant migration (à lire une fois, pour mémoire) :
--    combien de configurations existent, et si elles ont déjà un nom chiffré.
-- ---------------------------------------------------------------------------
SELECT COUNT(*) AS configurations_totalles,
       SUM(CASE WHEN `name_enc` IS NULL THEN 1 ELSE 0 END)  AS restent_en_clair,
       SUM(CASE WHEN `name` IS NULL THEN 1 ELSE 0 END)      AS nom_deja_purge
FROM `configurations`;
