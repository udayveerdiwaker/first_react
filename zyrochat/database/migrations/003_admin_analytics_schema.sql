-- ============================================================================
-- ZyroChat Incremental Migration 003: Admin Analytics, Activity & Presence
-- Safe for existing XAMPP MySQL/MariaDB databases (CREATE TABLE IF NOT EXISTS).
-- Never drops, truncates, or duplicates existing conversations/messages.
-- ============================================================================

CREATE TABLE IF NOT EXISTS user_activity_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NULL,
  event_type VARCHAR(64) NOT NULL,
  feature_name VARCHAR(64) NOT NULL DEFAULT 'general',
  resource_type VARCHAR(64) NULL,
  resource_id VARCHAR(64) NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'success',
  error_category VARCHAR(64) NULL,
  request_id VARCHAR(64) NULL,
  metadata_json LONGTEXT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_ual_created (created_at),
  KEY idx_ual_user_created (user_id, created_at),
  KEY idx_ual_event_created (event_type, created_at),
  KEY idx_ual_feature_created (feature_name, created_at),
  CONSTRAINT fk_ual_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_presence (
  user_id BIGINT UNSIGNED NOT NULL,
  last_seen_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  last_feature VARCHAR(64) NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id),
  KEY idx_user_presence_seen (last_seen_at),
  CONSTRAINT fk_user_presence_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS admin_settings (
  setting_key VARCHAR(64) NOT NULL,
  setting_value_json LONGTEXT NOT NULL,
  updated_by BIGINT UNSIGNED NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (setting_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO admin_settings (setting_key, setting_value_json) VALUES
  ('activity_retention_days', '{"days": 90}'),
  ('online_window_seconds', '{"seconds": 300}'),
  ('privacy_notice', '{"enabled": true, "collectsOperationalEvents": true, "excludesSecretsAndChatBodies": true}');
