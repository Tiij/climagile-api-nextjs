-- =============================================================================
-- Climagile — Initial schema (MySQL/MariaDB)
-- =============================================================================
-- Manual SQL migration to apply on o2switch (and any other managed host) where
-- running `drizzle-kit migrate` is not possible.
--
-- This file is intentionally hand-written to match the legacy
-- `api/migration.sql` + `api/migration_v2.sql` 1:1 and to match the Drizzle
-- schema in `src/lib/db/schema.ts`.
--
-- Usage (o2switch):
--   1. cPanel → phpMyAdmin → select database
--   2. SQL tab → paste the contents below → Execute
-- =============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- ---------------------------------------------------------------------------
-- leads
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `leads` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `timestamp` DATETIME NOT NULL,
  `nom` VARCHAR(120) NOT NULL,
  `societe` VARCHAR(120) DEFAULT NULL,
  `email` VARCHAR(180) NOT NULL,
  `telephone` VARCHAR(30) NOT NULL,
  `type_installation` ENUM('air-air','air-eau') NOT NULL,
  `mode` ENUM('simple','pieces') NOT NULL,
  `segment` ENUM('B2B','B2C') NOT NULL,
  `particulier_devis` TINYINT(1) NOT NULL DEFAULT 0,
  `puissance_kw` VARCHAR(120) DEFAULT NULL,
  `source` VARCHAR(80) DEFAULT 'site-climagile.fr',
  `platform` ENUM('web','ios','android') NOT NULL DEFAULT 'web',
  `app_version` VARCHAR(20) DEFAULT NULL,
  `payload_json` JSON NOT NULL,
  `project_id` VARCHAR(60) DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_timestamp` (`timestamp`),
  KEY `idx_email` (`email`),
  KEY `idx_type_installation` (`type_installation`),
  KEY `idx_segment` (`segment`),
  KEY `idx_platform` (`platform`),
  KEY `idx_project_id` (`project_id`),
  KEY `idx_created_at` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- beta_inscriptions
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `beta_inscriptions` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `email` VARCHAR(180) NOT NULL,
  `source` VARCHAR(80) DEFAULT 'cta-install-appli',
  `platform` ENUM('web','ios','android') NOT NULL DEFAULT 'web',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_email` (`email`),
  KEY `idx_source` (`source`),
  KEY `idx_created_at` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- rate_limit (counter per (ip, endpoint, window_start))
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `rate_limit` (
  `ip` VARCHAR(45) NOT NULL,
  `endpoint` VARCHAR(20) NOT NULL,
  `window_start` DATETIME NOT NULL,
  `request_count` SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  `last_blocked_at` DATETIME DEFAULT NULL,
  `total_blocks` INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`ip`,`endpoint`,`window_start`),
  KEY `idx_window` (`window_start`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- rate_limit_backoff (exponential backoff per (ip, endpoint))
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `rate_limit_backoff` (
  `ip` VARCHAR(45) NOT NULL,
  `endpoint` VARCHAR(20) NOT NULL,
  `backoff_count` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `blocked_until` DATETIME NOT NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`ip`,`endpoint`),
  KEY `idx_blocked_until` (`blocked_until`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;
