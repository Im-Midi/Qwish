CREATE TABLE IF NOT EXISTS migration_versions (
  version VARCHAR(80) PRIMARY KEY,
  description VARCHAR(255) NOT NULL,
  applied_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- NG v1: phone 为新注册主路径，username 降级为可改昵称。
-- 老库需手动执行：ALTER TABLE users ADD COLUMN phone VARCHAR(20) NULL UNIQUE AFTER username;
CREATE TABLE IF NOT EXISTS users (
  id INT PRIMARY KEY,
  username VARCHAR(80) NOT NULL UNIQUE,
  phone VARCHAR(20) NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(32) NOT NULL DEFAULT 'user',
  school_id INT NULL,
  school_role VARCHAR(32) NULL,
  disabled BOOLEAN NOT NULL DEFAULT FALSE,
  profile JSON NOT NULL,
  learning JSON NOT NULL,
  daily JSON NOT NULL,
  path_progress JSON NOT NULL,
  pokedex JSON NOT NULL,
  battle_stats JSON NOT NULL,
  pokemon JSON NOT NULL,
  bag JSON NOT NULL,
  opened_starter_ball BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  INDEX idx_users_school_id (school_id),
  INDEX idx_users_disabled (disabled),
  INDEX idx_users_role (role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS schools (
  id INT PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  code VARCHAR(40) NOT NULL,
  invite_code VARCHAR(40) NOT NULL UNIQUE,
  city VARCHAR(60) NOT NULL DEFAULT '',
  description VARCHAR(240) NOT NULL DEFAULT '',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by INT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  INDEX idx_schools_active (active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS chat_messages (
  id INT PRIMARY KEY,
  channel ENUM('world','school') NOT NULL DEFAULT 'world',
  school_id INT NULL,
  user_id INT NOT NULL,
  content VARCHAR(280) NOT NULL,
  likes JSON NOT NULL,
  hidden BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_chat_channel_school_id (channel, school_id),
  INDEX idx_chat_hidden_created_at (hidden, created_at),
  INDEX idx_chat_user_id (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS friendships (
  id BIGINT PRIMARY KEY,
  requester_id INT NOT NULL,
  addressee_id INT NOT NULL,
  user_low_id INT AS (LEAST(requester_id, addressee_id)) STORED,
  user_high_id INT AS (GREATEST(requester_id, addressee_id)) STORED,
  status ENUM('pending','accepted','rejected') NOT NULL DEFAULT 'pending',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_friendships_canonical_pair (user_low_id, user_high_id),
  INDEX idx_friendships_requester (requester_id, status),
  INDEX idx_friendships_addressee (addressee_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS private_messages (
  id BIGINT PRIMARY KEY,
  from_user_id INT NOT NULL,
  to_user_id INT NOT NULL,
  content VARCHAR(500) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_private_pair (from_user_id, to_user_id, created_at),
  INDEX idx_private_to_user (to_user_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS battle_history (
  id VARCHAR(64) PRIMARY KEY,
  scope ENUM('friend') NOT NULL DEFAULT 'friend',
  challenger_user_id INT NOT NULL,
  opponent_user_id INT NOT NULL,
  winner VARCHAR(32) NOT NULL,
  payload JSON NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_battle_history_challenger_created (challenger_user_id, created_at),
  INDEX idx_battle_history_opponent_created (opponent_user_id, created_at),
  INDEX idx_battle_history_scope_created (scope, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS coop_dungeon_sessions (
  id VARCHAR(64) PRIMARY KEY,
  host_user_id INT NOT NULL,
  partner_user_id INT NOT NULL,
  dungeon_id VARCHAR(80) NOT NULL,
  status ENUM('invited','ready','in-progress','completed','cancelled','expired') NOT NULL DEFAULT 'invited',
  payload JSON NOT NULL,
  expires_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  INDEX idx_coop_dungeon_host_updated (host_user_id, updated_at),
  INDEX idx_coop_dungeon_partner_updated (partner_user_id, updated_at),
  INDEX idx_coop_dungeon_status_expires (status, expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS user_inventory_items (
  user_id INT NOT NULL,
  item_id INT NOT NULL,
  item_key VARCHAR(120) NOT NULL,
  display_name VARCHAR(160) NOT NULL DEFAULT '',
  category VARCHAR(80) NOT NULL DEFAULT '',
  qty INT NOT NULL,
  cost INT NULL,
  sprite VARCHAR(255) NOT NULL DEFAULT '',
  effect TEXT NULL,
  payload JSON NOT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, item_id),
  CONSTRAINT chk_user_inventory_items_qty_positive CHECK (qty > 0),
  CONSTRAINT fk_user_inventory_items_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_user_inventory_items_item_key (item_key),
  INDEX idx_user_inventory_items_category (category)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS user_pokemon (
  instance_id VARCHAR(64) PRIMARY KEY,
  user_id INT NOT NULL,
  pokemon_id INT NOT NULL,
  nickname VARCHAR(120) NOT NULL DEFAULT '',
  level INT NOT NULL DEFAULT 1,
  exp INT NOT NULL DEFAULT 0,
  friendship INT NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT FALSE,
  source VARCHAR(80) NOT NULL DEFAULT '',
  obtained_at DATETIME(3) NULL,
  evolution_history JSON NOT NULL,
  payload JSON NOT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_user_pokemon_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_user_pokemon_user_active (user_id, active),
  INDEX idx_user_pokemon_pokemon_id (pokemon_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS user_pokedex_entries (
  user_id INT NOT NULL,
  pokemon_id INT NOT NULL,
  seen BOOLEAN NOT NULL DEFAULT TRUE,
  caught BOOLEAN NOT NULL DEFAULT FALSE,
  first_seen_at DATETIME(3) NULL,
  first_caught_at DATETIME(3) NULL,
  payload JSON NOT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, pokemon_id),
  CONSTRAINT fk_user_pokedex_entries_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_user_pokedex_entries_caught (user_id, caught)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS audit_events (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  event_type VARCHAR(80) NOT NULL,
  actor_user_id INT NULL,
  target_user_id INT NULL,
  school_id INT NULL,
  entity_type VARCHAR(80) NULL,
  entity_id VARCHAR(120) NULL,
  payload JSON NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_audit_event_type (event_type),
  INDEX idx_audit_actor_created_at (actor_user_id, created_at),
  INDEX idx_audit_entity (entity_type, entity_id),
  INDEX idx_audit_created_at (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS app_state (
  state_key VARCHAR(80) PRIMARY KEY,
  state_value JSON NOT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS question_subjects (
  subject VARCHAR(32) PRIMARY KEY,
  display_name VARCHAR(80) NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  target_approved_count INT NOT NULL DEFAULT 1000,
  sort_order INT NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS question_templates (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  subject VARCHAR(32) NOT NULL,
  template_key VARCHAR(100) NOT NULL,
  kind VARCHAR(120) NOT NULL,
  min_grade TINYINT NOT NULL DEFAULT 1,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  config JSON NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_question_templates_subject_key (subject, template_key),
  INDEX idx_question_templates_subject_enabled (subject, enabled, min_grade)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS question_materials (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  subject VARCHAR(32) NOT NULL,
  material_hash CHAR(64) NOT NULL,
  payload JSON NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  source VARCHAR(80) NOT NULL DEFAULT 'json-seed',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_question_materials_subject_hash (subject, material_hash),
  INDEX idx_question_materials_subject_enabled (subject, enabled)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS questions (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  subject VARCHAR(32) NOT NULL,
  knowledge_point VARCHAR(100) NOT NULL,
  template_key VARCHAR(100) NOT NULL,
  grade TINYINT NOT NULL,
  difficulty TINYINT NOT NULL,
  prompt TEXT NOT NULL,
  choices JSON NOT NULL,
  answer TEXT NOT NULL,
  explanation TEXT NULL,
  source VARCHAR(40) NOT NULL DEFAULT 'generated',
  status ENUM('draft','pending_review','approved','rejected','archived') NOT NULL DEFAULT 'approved',
  prompt_hash CHAR(64) NOT NULL,
  full_hash CHAR(64) NOT NULL,
  generated_by VARCHAR(80) NOT NULL DEFAULT 'script',
  reviewed_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_questions_subject_full_hash (subject, full_hash),
  INDEX idx_questions_subject_status (subject, status),
  INDEX idx_questions_subject_knowledge (subject, knowledge_point, status),
  INDEX idx_questions_grade_difficulty (subject, grade, difficulty, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS question_generation_jobs (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  subject VARCHAR(32) NOT NULL,
  target_count INT NOT NULL,
  generated_count INT NOT NULL DEFAULT 0,
  inserted_count INT NOT NULL DEFAULT 0,
  duplicate_count INT NOT NULL DEFAULT 0,
  status ENUM('queued','running','completed','shortfall','failed') NOT NULL DEFAULT 'queued',
  params JSON NOT NULL,
  started_at DATETIME(3) NULL,
  finished_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_question_generation_jobs_subject_created (subject, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS question_audit_logs (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  question_id BIGINT NULL,
  action VARCHAR(80) NOT NULL,
  actor_id INT NULL,
  before_payload JSON NULL,
  after_payload JSON NULL,
  reason TEXT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_question_audit_question (question_id),
  INDEX idx_question_audit_action_created (action, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO migration_versions (version, description)
VALUES ('2026-05-21-001-question-bank-db', 'Initial MySQL schema plus question bank tables')
ON DUPLICATE KEY UPDATE description = VALUES(description);

INSERT INTO app_state (state_key, state_value)
VALUES
  ('nextUserId', CAST('1' AS JSON)),
  ('nextSchoolId', CAST('1' AS JSON)),
  ('nextChatId', CAST('1' AS JSON)),
  ('nextFriendshipId', CAST('1' AS JSON)),
  ('nextPrivateMessageId', CAST('1' AS JSON)),
  ('nextCoopDungeonSessionId', CAST('1' AS JSON))
ON DUPLICATE KEY UPDATE state_key = VALUES(state_key);

INSERT INTO migration_versions (version, description)
VALUES ('2026-05-21-003-normalized-inventory-pokemon-draft', 'Add normalized inventory, pokemon, and pokedex tables while retaining JSON runtime columns')
ON DUPLICATE KEY UPDATE description = VALUES(description);

INSERT INTO migration_versions (version, description)
VALUES ('2026-05-22-001-battle-history', 'Add friend battle history table compatible with JSON runtime storage')
ON DUPLICATE KEY UPDATE description = VALUES(description);
