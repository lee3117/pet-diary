-- 萌宠初养成：老库升级补丁 —— 只补打卡配置表 checkin_types
-- 适用：2026-12-08 之前建的库（那时还没有打卡配置功能），
--       小程序报 "Table 'pet_diary.checkin_types' doesn't exist" 时用。
-- 用法（在 server/ 目录下，密码用你自己的）：
--   mysql -u root -p pet_diary < upgrade-checkin-types.sql
-- 只建这一个表、只给 1 号宠物补种内置 5 项，不动 pets / checkins 等已有数据，
-- 可反复跑（IF NOT EXISTS + ON DUPLICATE KEY UPDATE，不会重复建、不会重复插）。
-- 其他宠物第一次打开打卡配置时，后端会自动补种内置 5 项。

CREATE TABLE IF NOT EXISTS checkin_types (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  pet_id       BIGINT UNSIGNED NOT NULL,
  type_key     VARCHAR(32) NOT NULL,
  label        VARCHAR(20) NOT NULL,
  icon         VARCHAR(8) NOT NULL DEFAULT 'paw',
  hint         VARCHAR(40) DEFAULT '',
  dup_check    TINYINT(1) NOT NULL DEFAULT 0,
  show_on_home TINYINT(1) NOT NULL DEFAULT 1,
  sort_order   INT NOT NULL DEFAULT 0,
  is_builtin   TINYINT(1) NOT NULL DEFAULT 0,
  created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_checkin_types_pet_key (pet_id, type_key),
  INDEX idx_checkin_types_pet (pet_id, sort_order),
  CONSTRAINT fk_checkin_types_pet FOREIGN KEY (pet_id) REFERENCES pets (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO checkin_types (pet_id, type_key, label, icon, hint, dup_check, show_on_home, sort_order, is_builtin) VALUES
  (1, 'feed',     '喂食', 'bowl', '建议 1-2 次/日', 1, 1, 10, 1),
  (1, 'water',    '喝水', 'drop', '建议 3-4 次/日', 0, 1, 20, 1),
  (1, 'litter',   '铲屎', 'poop', '建议 1-2 次/日', 0, 1, 30, 1),
  (1, 'walk',     '遛狗', 'dog', '建议 20 分钟',    0, 1, 40, 1),
  (1, 'medicine', '喂药', 'pill', '按医嘱',          1, 0, 50, 1)
ON DUPLICATE KEY UPDATE label = VALUES(label);
