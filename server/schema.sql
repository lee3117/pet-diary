-- 萌宠初养成数据库结构（MySQL 8.0）
-- 导入：mysql -u petdiary -p pet_diary < schema.sql
-- 本文件自带一份演示数据（团团），导入后打开小程序就能看到内容；
-- 演示数据都在最后一段，用 DELETE FROM ... 即可清空（见文件末尾注释）。

CREATE DATABASE IF NOT EXISTS pet_diary CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE pet_diary;

-- 宠物档案
CREATE TABLE IF NOT EXISTS pets (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id     VARCHAR(64) NOT NULL DEFAULT 'local',
  name        VARCHAR(20) NOT NULL,
  species     VARCHAR(16) NOT NULL DEFAULT 'cat',
  breed       VARCHAR(20) DEFAULT '',
  gender      VARCHAR(16) DEFAULT 'unknown',
  birthday    DATE NULL,
  weight      DECIMAL(5,2) NULL,
  neutered    TINYINT(1) NOT NULL DEFAULT 0,
  avatar_url  VARCHAR(255) DEFAULT '',
  note        VARCHAR(200) DEFAULT '',
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  INDEX idx_pets_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 打卡类型配置：每个宠物一份，可在小程序里新增 / 改名 / 换图标 / 隐藏 / 删除。
-- type_key 是打卡记录 checkins.type 里存的稳定标识（内置：feed/water/litter/walk/medicine；
-- 自定义：c_xxx（短 key，≤16 字符，老库 checkins.type 是 VARCHAR(16) 也能存），
-- 创建时由后端生成，之后不再改）。label/icon/hint/dup_check/show_on_home
-- 都可改；已有打卡记录的类型不允许删除（只能隐藏），历史记录才不会丢 label。
-- 老库升级：直接再导入一次本文件即可（CREATE TABLE IF NOT EXISTS），
-- 老宠物第一次打开打卡配置时，后端会自动按下面的内置 5 项补种。
CREATE TABLE IF NOT EXISTS checkin_types (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  pet_id      BIGINT UNSIGNED NOT NULL,
  type_key    VARCHAR(32) NOT NULL,
  label       VARCHAR(20) NOT NULL,
  icon        VARCHAR(8) NOT NULL DEFAULT 'paw',
  hint        VARCHAR(40) DEFAULT '',
  dup_check   TINYINT(1) NOT NULL DEFAULT 0,
  show_on_home TINYINT(1) NOT NULL DEFAULT 1,
  sort_order  INT NOT NULL DEFAULT 0,
  is_builtin  TINYINT(1) NOT NULL DEFAULT 0,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_checkin_types_pet_key (pet_id, type_key),
  INDEX idx_checkin_types_pet (pet_id, sort_order),
  CONSTRAINT fk_checkin_types_pet FOREIGN KEY (pet_id) REFERENCES pets (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 每日打卡：喂食 / 喝水 / 铲屎 / 遛狗 / 喂药 / 自定义
CREATE TABLE IF NOT EXISTS checkins (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  pet_id      BIGINT UNSIGNED NOT NULL,
  type        VARCHAR(32) NOT NULL,
  checkin_date DATE NOT NULL,
  checkin_time TIME NOT NULL,
  note        VARCHAR(100) DEFAULT '',
  created_by  VARCHAR(10) DEFAULT '我',
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  INDEX idx_checkins_pet_date (pet_id, checkin_date),
  CONSTRAINT fk_checkins_pet FOREIGN KEY (pet_id) REFERENCES pets (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 提醒事项：疫苗 / 驱虫 / 体检 / 复诊 / 其他
CREATE TABLE IF NOT EXISTS reminders (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  pet_id      BIGINT UNSIGNED NOT NULL,
  kind        VARCHAR(16) NOT NULL DEFAULT 'other',
  title       VARCHAR(30) NOT NULL,
  due_date    DATE NOT NULL,
  done        TINYINT(1) NOT NULL DEFAULT 0,
  done_at     DATE NULL,
  cycle_days  INT NULL,
  note        VARCHAR(100) DEFAULT '',
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  INDEX idx_reminders_pet_due (pet_id, due_date),
  CONSTRAINT fk_reminders_pet FOREIGN KEY (pet_id) REFERENCES pets (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 体重记录
CREATE TABLE IF NOT EXISTS weights (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  pet_id      BIGINT UNSIGNED NOT NULL,
  weight      DECIMAL(5,2) NOT NULL,
  measured_at DATE NOT NULL,
  note        VARCHAR(100) DEFAULT '',
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  INDEX idx_weights_pet_date (pet_id, measured_at),
  CONSTRAINT fk_weights_pet FOREIGN KEY (pet_id) REFERENCES pets (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 就诊记录：药单、化验单拍照存档（仅用户自行记录，不做诊断）
CREATE TABLE IF NOT EXISTS visits (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  pet_id      BIGINT UNSIGNED NOT NULL,
  visit_date  DATE NOT NULL,
  hospital    VARCHAR(40) DEFAULT '',
  reason      VARCHAR(40) DEFAULT '',
  diagnosis   VARCHAR(200) DEFAULT '',
  cost        DECIMAL(8,2) NULL,
  photo_url   VARCHAR(255) DEFAULT '',
  note        VARCHAR(100) DEFAULT '',
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  INDEX idx_visits_pet_date (pet_id, visit_date),
  CONSTRAINT fk_visits_pet FOREIGN KEY (pet_id) REFERENCES pets (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------- 演示数据（团团） ----------------
-- 日期都用 CURDATE() 偏移写，任何时候导入，演示内容都是“最近”的。
INSERT INTO pets (id, name, species, breed, gender, birthday, weight, neutered, note)
VALUES (1, '团团', 'cat', '橘猫', 'male', '2023-06-01', 4.20, 1, '演示数据')
ON DUPLICATE KEY UPDATE name = VALUES(name);

INSERT INTO checkin_types (pet_id, type_key, label, icon, hint, dup_check, show_on_home, sort_order, is_builtin) VALUES
  (1, 'feed',     '喂食', 'bowl', '建议 1-2 次/日', 1, 1, 10, 1),
  (1, 'water',    '喝水', 'drop', '建议 3-4 次/日', 0, 1, 20, 1),
  (1, 'litter',   '铲屎', 'poop', '建议 1-2 次/日', 0, 1, 30, 1),
  (1, 'walk',     '遛狗', 'dog', '建议 20 分钟',    0, 1, 40, 1),
  (1, 'medicine', '喂药', 'pill', '按医嘱',          1, 0, 50, 1)
ON DUPLICATE KEY UPDATE label = VALUES(label);

INSERT INTO checkins (pet_id, type, checkin_date, checkin_time, note, created_by) VALUES
  (1, 'feed',   CURDATE(), '08:00', '', '我'),
  (1, 'water',  CURDATE(), '09:30', '', '我'),
  (1, 'litter', CURDATE(), '12:30', '', '我');

INSERT INTO reminders (pet_id, kind, title, due_date, done, cycle_days, note) VALUES
  (1, 'vaccine', '猫三联', DATE_ADD(CURDATE(), INTERVAL 14 DAY), 0, 365, ''),
  (1, 'deworm',  '内驱',   DATE_ADD(CURDATE(), INTERVAL 19 DAY), 0, 90, '');

INSERT INTO weights (pet_id, weight, measured_at, note) VALUES
  (1, 4.00, DATE_SUB(CURDATE(), INTERVAL 6 DAY), ''),
  (1, 4.00, DATE_SUB(CURDATE(), INTERVAL 5 DAY), ''),
  (1, 4.10, DATE_SUB(CURDATE(), INTERVAL 4 DAY), ''),
  (1, 4.10, DATE_SUB(CURDATE(), INTERVAL 3 DAY), ''),
  (1, 4.10, DATE_SUB(CURDATE(), INTERVAL 2 DAY), ''),
  (1, 4.20, DATE_SUB(CURDATE(), INTERVAL 1 DAY), ''),
  (1, 4.20, CURDATE(), '');

INSERT INTO visits (pet_id, visit_date, hospital, reason, diagnosis, cost, note) VALUES
  (1, DATE_SUB(CURDATE(), INTERVAL 10 DAY), '小区门口宠物医院', '年度体检', '一切正常', 280.00, '');

-- 清空演示数据（保留表结构）：
--   DELETE FROM visits; DELETE FROM weights; DELETE FROM reminders;
--   DELETE FROM checkins; DELETE FROM checkin_types; DELETE FROM pets; ALTER TABLE pets AUTO_INCREMENT = 1;
