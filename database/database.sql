-- Powerlift Philippines - MySQL / MariaDB schema
-- Import in phpMyAdmin: create a database named "powerlift" (collation utf8mb4_unicode_ci),
-- select it, then Import this file.  (If you skip this, the site creates everything by itself on first load.)
-- The admin account is created automatically on the first page load (see config.php).

-- Admin, competition organizer and lifter accounts are kept in separate tables.
CREATE TABLE IF NOT EXISTS users__admin (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  email VARCHAR(120) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Competition organizers. level: 1 = staff, 2 = manager. They manage only the events assigned to them.
CREATE TABLE IF NOT EXISTS users__organizer (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  email VARCHAR(120) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  level TINYINT UNSIGNED NOT NULL DEFAULT 1,
  status VARCHAR(12) NOT NULL DEFAULT 'active',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users__lifter (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  email VARCHAR(120) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  photo VARCHAR(255) NOT NULL DEFAULT '',
  sex VARCHAR(6) NOT NULL DEFAULT '',
  birthdate DATE NULL,
  phone VARCHAR(20) NOT NULL DEFAULT '',
  city VARCHAR(100) NOT NULL DEFAULT '',
  team VARCHAR(100) NOT NULL DEFAULT '',
  emergency_name VARCHAR(100) NOT NULL DEFAULT '',
  emergency_phone VARCHAR(20) NOT NULL DEFAULT '',
  profile_done TINYINT(1) NOT NULL DEFAULT 0,
  status VARCHAR(12) NOT NULL DEFAULT 'active',
  closed_at DATETIME NULL,
  delete_after DATETIME NULL,
  province VARCHAR(60) NOT NULL DEFAULT '',
  barangay VARCHAR(100) NOT NULL DEFAULT '',
  emergency_relation VARCHAR(30) NOT NULL DEFAULT '',
  zip VARCHAR(4) NOT NULL DEFAULT '',
  close_reason VARCHAR(220) NOT NULL DEFAULT '',
  competed_before TINYINT(1) NOT NULL DEFAULT 0,
  id_status VARCHAR(10) NOT NULL DEFAULT '',
  id_note VARCHAR(255) NOT NULL DEFAULT '',
  history_done TINYINT(1) NOT NULL DEFAULT 0,
  declared_at DATETIME NULL,
  past_total SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  deleted_at DATETIME NULL,
  deleted_by VARCHAR(80) NOT NULL DEFAULT ''
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS events (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  place VARCHAR(160) NOT NULL,
  `date` DATE NOT NULL,
  capacity INT UNSIGNED NOT NULL,
  fee INT UNSIGNED NOT NULL DEFAULT 0,
  photo VARCHAR(255) NOT NULL DEFAULT '',
  reg_start DATE NULL,
  reg_end DATE NULL,
  male_slots INT UNSIGNED NULL,
  female_slots INT UNSIGNED NULL,
  only_category VARCHAR(30) NOT NULL DEFAULT '',
  only_division VARCHAR(20) NOT NULL DEFAULT '',
  organizer_id INT UNSIGNED NULL,
  province VARCHAR(60) NOT NULL DEFAULT '',
  city VARCHAR(100) NOT NULL DEFAULT '',
  cancelled_at DATETIME NULL,
  cancel_reason VARCHAR(300) NOT NULL DEFAULT '',
  deleted_at DATETIME NULL,
  deleted_by VARCHAR(80) NOT NULL DEFAULT '',
  delete_reason VARCHAR(300) NOT NULL DEFAULT '',
  CONSTRAINT fk_event_organizer FOREIGN KEY (organizer_id) REFERENCES users__organizer(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS news (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  tag VARCHAR(40) NOT NULL,
  title VARCHAR(200) NOT NULL,
  body TEXT NOT NULL,
  `date` DATE NOT NULL,
  photo VARCHAR(255) NOT NULL DEFAULT '',
  event_id INT UNSIGNED NULL,
  deleted_at DATETIME NULL,
  deleted_by VARCHAR(80) NOT NULL DEFAULT ''
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS registrations (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  event_id INT UNSIGNED NOT NULL,
  lifter_id INT UNSIGNED NOT NULL,
  sex VARCHAR(6) NOT NULL DEFAULT '',
  birthdate DATE NULL,
  age_division VARCHAR(20) NOT NULL DEFAULT '',
  weight DECIMAL(5,2) NOT NULL,
  weight_class VARCHAR(20) NOT NULL,
  equipment VARCHAR(20) NOT NULL,
  experience INT UNSIGNED NOT NULL,
  category VARCHAR(30) NOT NULL,
  fee INT UNSIGNED NOT NULL,
  payment_method VARCHAR(20) NOT NULL DEFAULT 'Pay at venue',
  payment_reference VARCHAR(100) NOT NULL DEFAULT '',
  payment_verified TINYINT(1) NOT NULL DEFAULT 0,
  payment_verified_at DATETIME NULL,
  pay_code VARCHAR(12) NOT NULL DEFAULT '',
  pay_token VARCHAR(80) NOT NULL DEFAULT '',
  paid_via VARCHAR(10) NOT NULL DEFAULT '',
  emergency_name VARCHAR(100) NOT NULL,
  emergency_phone VARCHAR(40) NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'For verification',
  note VARCHAR(500) NOT NULL DEFAULT '',
  requested VARCHAR(30) NOT NULL DEFAULT '[0,1,2]',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_reg_event (event_id, status),
  INDEX idx_reg_lifter (lifter_id),
  CONSTRAINT fk_reg_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
  CONSTRAINT fk_reg_lifter FOREIGN KEY (lifter_id) REFERENCES users__lifter(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS evidence (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  registration_id INT UNSIGNED NOT NULL,
  label VARCHAR(60) NOT NULL,
  original_name VARCHAR(120) NOT NULL,
  stored_name VARCHAR(80) NOT NULL,
  mime VARCHAR(40) NOT NULL,
  `size` INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_ev_reg FOREIGN KEY (registration_id) REFERENCES registrations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS champions (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  meet VARCHAR(150) NOT NULL,
  `year` VARCHAR(4) NOT NULL,
  category VARCHAR(80) NOT NULL,
  total VARCHAR(10) NOT NULL DEFAULT '',
  note VARCHAR(150) NOT NULL DEFAULT '',
  photo VARCHAR(255) NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at DATETIME NULL,
  deleted_by VARCHAR(80) NOT NULL DEFAULT ''
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS results (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  registration_id INT UNSIGNED NOT NULL UNIQUE,
  bodyweight DECIMAL(5,2) NOT NULL,
  weight_class VARCHAR(20) NOT NULL,
  squat DECIMAL(5,1) NOT NULL DEFAULT 0,
  bench DECIMAL(5,1) NOT NULL DEFAULT 0,
  deadlift DECIMAL(5,1) NOT NULL DEFAULT 0,
  published TINYINT(1) NOT NULL DEFAULT 0,
  CONSTRAINT fk_res_reg FOREIGN KEY (registration_id) REFERENCES registrations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- A lifter's outside meet results, typed by the organizer after checking the proof.
-- Together with the results published here, they set the lifter's category.
CREATE TABLE IF NOT EXISTS lifter_records (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  lifter_id INT UNSIGNED NOT NULL,
  meet_name VARCHAR(100) NOT NULL,
  meet_date DATE NOT NULL,
  equipment VARCHAR(20) NOT NULL DEFAULT 'Raw',
  bodyweight DECIMAL(5,2) NOT NULL,
  squat DECIMAL(5,1) NOT NULL,
  bench DECIMAL(5,1) NOT NULL,
  deadlift DECIMAL(5,1) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at DATETIME NULL,
  deleted_by VARCHAR(80) NOT NULL DEFAULT '',
  INDEX idx_record_lifter (lifter_id),
  CONSTRAINT fk_record_lifter FOREIGN KEY (lifter_id) REFERENCES users__lifter(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Competitions lifters can pick when they list their history (the search box). Filled by the site's upgrade.
CREATE TABLE IF NOT EXISTS meet_list (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  meet_date DATE NOT NULL,
  source VARCHAR(160) NOT NULL DEFAULT '',
  UNIQUE KEY meet_once (name, meet_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Results from meets held elsewhere (for example international championships); no lifter account needed.
CREATE TABLE IF NOT EXISTS past_results (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  meet VARCHAR(150) NOT NULL,
  place VARCHAR(160) NOT NULL DEFAULT '',
  `date` DATE NOT NULL,
  lifter VARCHAR(100) NOT NULL,
  division VARCHAR(80) NOT NULL DEFAULT '',
  squat DECIMAL(5,1) NULL,
  bench DECIMAL(5,1) NULL,
  deadlift DECIMAL(5,1) NULL,
  total DECIMAL(6,1) NULL,
  note VARCHAR(150) NOT NULL DEFAULT '',
  photo VARCHAR(255) NOT NULL DEFAULT '',
  deleted_at DATETIME NULL,
  deleted_by VARCHAR(80) NOT NULL DEFAULT ''
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS settings (
  k VARCHAR(60) NOT NULL PRIMARY KEY,
  v TEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS activity_logs (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  actor_role VARCHAR(10) NOT NULL DEFAULT '',
  actor_id INT UNSIGNED NULL,
  actor_name VARCHAR(80) NOT NULL,
  action VARCHAR(60) NOT NULL,
  details VARCHAR(300) NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- What happened, shown under the bell. Admin notices have no user_id (shared by admins); others carry their own.
CREATE TABLE IF NOT EXISTS notifications (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  role VARCHAR(10) NOT NULL,
  user_id INT UNSIGNED NULL,
  title VARCHAR(120) NOT NULL,
  body VARCHAR(255) NOT NULL,
  link VARCHAR(60) NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  read_at DATETIME NULL,
  about VARCHAR(20) NOT NULL DEFAULT '',
  INDEX idx_notify (role, user_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Birth certificate, valid ID and past competition proof. The files are private, in data/evidence.
CREATE TABLE IF NOT EXISTS identity_files (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  lifter_id INT UNSIGNED NOT NULL,
  label VARCHAR(60) NOT NULL,
  original_name VARCHAR(120) NOT NULL,
  stored_name VARCHAR(80) NOT NULL,
  mime VARCHAR(40) NOT NULL,
  `size` INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ocr_text TEXT NULL,
  ocr_at DATETIME NULL,
  word_count SMALLINT UNSIGNED NULL,
  img_width SMALLINT UNSIGNED NULL,
  img_height SMALLINT UNSIGNED NULL,
  sharpness DECIMAL(9,1) NULL,
  file_hash CHAR(64) NOT NULL DEFAULT '',
  edited_with VARCHAR(40) NOT NULL DEFAULT '',
  INDEX idx_identity (lifter_id),
  INDEX idx_identity_hash (file_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Competitions a lifter had before (their own record, checked with the proof of identity).
CREATE TABLE IF NOT EXISTS past_competitions (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  lifter_id INT UNSIGNED NOT NULL,
  meet_name VARCHAR(100) NOT NULL,
  meet_date DATE NOT NULL,
  division VARCHAR(20) NOT NULL,
  INDEX idx_past (lifter_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One-time links sent by email (new account, change email, change password). Only a fingerprint of each link is kept.
CREATE TABLE IF NOT EXISTS email_links (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  purpose VARCHAR(10) NOT NULL,
  email VARCHAR(120) NOT NULL,
  lifter_id INT UNSIGNED NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_link_email (email, purpose)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- What the admin removed. data is a JSON copy of the rows; the files are in data/archive/<folder>.
CREATE TABLE IF NOT EXISTS archive (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  kind VARCHAR(30) NOT NULL,
  name VARCHAR(160) NOT NULL,
  removed_by VARCHAR(80) NOT NULL,
  folder VARCHAR(120) NOT NULL,
  data LONGTEXT NOT NULL,
  removed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS login_attempts (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  ident CHAR(64) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_login_ident (ident, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The health form a lifter fills in before joining. answers is a JSON list of the questions answered "yes".
CREATE TABLE IF NOT EXISTS medical_surveys (
  lifter_id INT UNSIGNED NOT NULL PRIMARY KEY,
  answers VARCHAR(300) NOT NULL DEFAULT '[]',
  medications VARCHAR(300) NOT NULL DEFAULT '',
  allergies VARCHAR(300) NOT NULL DEFAULT '',
  details VARCHAR(600) NOT NULL DEFAULT '',
  updated_at DATETIME NOT NULL,
  CONSTRAINT fk_medical_lifter FOREIGN KEY (lifter_id) REFERENCES users__lifter(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Changes that need another person's approval. kind: status, id, refund or reversal.
CREATE TABLE IF NOT EXISTS approval_requests (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  kind VARCHAR(10) NOT NULL,
  registration_id INT UNSIGNED NULL,
  lifter_id INT UNSIGNED NULL,
  event_id INT UNSIGNED NULL,
  new_status VARCHAR(30) NOT NULL DEFAULT '',
  amount INT UNSIGNED NOT NULL DEFAULT 0,
  reason VARCHAR(500) NOT NULL,
  state VARCHAR(10) NOT NULL DEFAULT 'Pending',
  requester_role VARCHAR(10) NOT NULL,
  requester_id INT UNSIGNED NOT NULL,
  requester_name VARCHAR(80) NOT NULL,
  requester_level TINYINT UNSIGNED NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  decided_at DATETIME NULL,
  INDEX idx_request_state (state, event_id),
  CONSTRAINT fk_request_reg FOREIGN KEY (registration_id) REFERENCES registrations(id) ON DELETE CASCADE,
  CONSTRAINT fk_request_lifter FOREIGN KEY (lifter_id) REFERENCES users__lifter(id) ON DELETE CASCADE,
  CONSTRAINT fk_request_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row per decision on a request: who approved or rejected it, at what level, and when.
CREATE TABLE IF NOT EXISTS approval_steps (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  request_id INT UNSIGNED NOT NULL,
  approver_role VARCHAR(10) NOT NULL,
  approver_id INT UNSIGNED NOT NULL,
  approver_name VARCHAR(80) NOT NULL,
  level TINYINT UNSIGNED NOT NULL,
  decision VARCHAR(10) NOT NULL,
  note VARCHAR(300) NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_step_request FOREIGN KEY (request_id) REFERENCES approval_requests(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Every payment, refund and reversal. Rows are only added, never changed, and stay if the entry is removed.
CREATE TABLE IF NOT EXISTS payment_transactions (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  registration_id INT UNSIGNED NULL,
  event_id INT UNSIGNED NULL,
  request_id INT UNSIGNED NULL,
  kind VARCHAR(10) NOT NULL,
  amount INT UNSIGNED NOT NULL,
  method VARCHAR(30) NOT NULL DEFAULT '',
  reference VARCHAR(100) NOT NULL DEFAULT '',
  lifter_name VARCHAR(80) NOT NULL DEFAULT '',
  recorded_by VARCHAR(80) NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_pay_reg (registration_id),
  CONSTRAINT fk_pay_reg FOREIGN KEY (registration_id) REFERENCES registrations(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Updates sent to lifters. event_id NULL means every lifter; otherwise the lifters entered in that event.
CREATE TABLE IF NOT EXISTS announcements (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  event_id INT UNSIGNED NULL,
  title VARCHAR(120) NOT NULL,
  body VARCHAR(1000) NOT NULL,
  author_role VARCHAR(10) NOT NULL,
  author_id INT UNSIGNED NOT NULL,
  author_name VARCHAR(80) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_announce_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The website's content as of 4 December 2026 (no accounts). The meets and news of @powerlifting.philippines on
-- Instagram carry fee 0 and 100 slots (fees and slots were not posted); the three PowerLift meets have their own.
-- Organizers are accounts, so every meet starts as managed by the admin. Used only when the database is brand new.
SET NAMES utf8mb4;

INSERT INTO events (`id`, `name`, `place`, `date`, `capacity`, `fee`, `photo`, `reg_start`, `reg_end`, `male_slots`, `female_slots`, `only_category`, `only_division`, `province`, `city`) VALUES
(1, 'Raw Bench Press Nationals 2026', 'Gymzilla PH, 37 Scout Borromeo St.', '2026-12-05', 100, 0, 'uploads/events/e5a1c0d9b7f24c3a9d1e6b80.jpg', NULL, '2026-11-29', NULL, NULL, '', '', 'Metro Manila', 'Quezon City'),
(2, 'PAP Visayas Powerlifting Championships 2026', 'Insular Square Mall', '2026-10-22', 100, 0, 'uploads/events/51200fd26908a06f1484c911.jpg', NULL, NULL, NULL, NULL, '', '', 'Cebu', 'Mandaue City'),
(3, 'ELYU Powerlifting Classic 2026', 'SM City La Union', '2026-11-07', 100, 0, 'uploads/events/ba050962eb34a3e72f2135ab.jpg', NULL, NULL, NULL, NULL, '', '', 'La Union', 'San Fernando City'),
(96, 'PowerLift Novice Cup 2026', 'Bulihan Covered Court, Bulihan', '2026-12-14', 20, 800, 'uploads/events/dc55032f44053794ed00b117.jpg', '2026-12-04', '2026-12-10', 10, 10, 'Novice', '', 'Cavite', 'Silang'),
(97, 'PowerLift Sub-Junior Challenge 2026', 'Tagaytay City Gymnasium', '2026-12-18', 20, 600, 'uploads/events/0c2b0384b2b8ecda69fc5f40.jpg', '2026-12-04', '2026-12-14', NULL, NULL, '', 'Sub-Junior', 'Cavite', 'Tagaytay City'),
(98, 'PowerLift Junior Classic 2026', 'Amoranto Sports Complex', '2026-12-23', 24, 1000, 'uploads/events/4ae5899b4968973805783a08.jpg', '2026-12-04', '2026-12-19', 12, 12, '', 'Junior', 'Metro Manila', 'Quezon City');

INSERT INTO news (`id`, `tag`, `title`, `body`, `date`, `photo`, `event_id`) VALUES
(1, 'Event', 'Raw Bench Press Nationals 2026 set for December 5 in Quezon City', 'The Powerlifting Association of the Philippines (PAP) will hold the 2026 Raw Bench Press Nationals on December 5, 2026 at Gymzilla PH, Quezon City.\n\nThe meet has Open, Novice, Sub-Junior, Junior, Master, Developmental and Interschool divisions, with IPF weight classes for men and women.\n\nNominations closed on November 21 (preliminary) and November 29 (final). Competitors need a valid PAP membership on the day of the meet, and drug testing may be carried out under IPF anti-doping rules. Late and walk-in entries are not accepted.\n\nSource: @powerlifting.philippines on Instagram', '2026-11-01', 'uploads/news/d9077e81c11375f030b0efad.jpg', 1),
(2, 'International', 'National records in Istanbul at the World Open Equipped Championships', 'Regie Ramirez and Veronica Ompod represented the Philippines at the 2026 World Open Equipped Powerlifting Championships in Istanbul, Türkiye on November 9.\n\nRamirez totalled 672.5 kg (squat 252.5, bench press 150, deadlift 270), with national records in the squat and total and a silver medal in the deadlift.\n\nOmpod totalled 435 kg (squat 177.5, bench press 92.5, deadlift 170), with national records in the squat and total.\n\nThe team was coached by Raymond Debuque, Eddie Torres and Allan Paje, with support from the Philippine Sports Commission and Titan Support Systems Philippines.\n\nSource: @powerlifting.philippines on Instagram', '2026-11-14', 'uploads/news/dbb1fb30e93a0200b58eabed.jpg', NULL),
(3, 'International', 'Team Philippines wins 18 medals at the World Junior and Sub-Junior Championships', 'The five-lifter Philippine delegation won 13 gold, 2 silver and 3 bronze medals and set 10 Asian junior records at the 2026 World Junior and Sub-Junior Classic and Equipped Powerlifting Championships, held August 18 to 29 in Sun City, South Africa.\n\nJane Erasmo placed 2nd Best Lifter among junior women, with five Asian junior records and gold in the squat, bench press, deadlift and total in Equipped Junior. Ashley Rose Cruz set three Asian junior records in Classic Junior and added a silver and a bronze in Equipped Junior. Alexei Agabon set two Asian junior records and took two bronze medals in Classic Junior.\n\nLyra Shaine Silvano swept the gold medals in Classic and Equipped Sub-Junior, and Rhadlee Marzan won squat gold and bench press silver in Classic Junior.\n\nThe delegation was led by PAP President Filippo Scarlata with coaches Eddie Torres and Allan Paje.\n\nSource: @powerlifting.philippines on Instagram', '2026-09-12', 'uploads/news/6150283598f9039ec03ba62d.jpg', NULL),
(4, 'Announcement', 'Visayas Powerlifting Championships moved to Mandaue City', 'The 2026 PAP Visayas Powerlifting Championships were rescheduled to October 22 to 23, 2026 at Insular Square Mall, Mandaue City, Cebu.\n\nAthletes received the updated nominations and further details by email.\n\nSource: @powerlifting.philippines on Instagram', '2026-10-02', 'uploads/news/b2779e4b610ce54b4ea0e280.jpg', 2),
(72, 'Event', 'Registration open: PowerLift Novice Cup 2026', 'PowerLift Novice Cup 2026 takes place on 14 December 2026 at Bulihan Covered Court, Bulihan.\n\nRegistration opens 4 December 2026 and closes 10 December 2026.\n\nNovice category only.\n\nSlots: 10 male and 10 female lifters. Registration closes automatically once they are taken.', '2026-12-04', 'uploads/news/62ace6b88ce77ed0f9d92d01.jpg', 96),
(73, 'Event', 'Registration open: PowerLift Sub-Junior Challenge 2026', 'PowerLift Sub-Junior Challenge 2026 takes place on 18 December 2026 at Tagaytay City Gymnasium.\n\nRegistration opens 4 December 2026 and closes 14 December 2026.\n\nSub-Junior category only.\n\nOnly 20 lifter slots are available, so register early.', '2026-12-04', 'uploads/news/97a691e72275a743ccc866c2.jpg', 97),
(74, 'Event', 'Registration open: PowerLift Junior Classic 2026', 'PowerLift Junior Classic 2026 takes place on 23 December 2026 at Amoranto Sports Complex.\n\nRegistration opens 4 December 2026 and closes 19 December 2026.\n\nJunior category only.\n\nSlots: 12 male and 12 female lifters. Registration closes automatically once they are taken.', '2026-12-04', 'uploads/news/cafcf015105e30f08d1054bd.jpg', 98);

INSERT INTO champions (`id`, `name`, `meet`, `year`, `category`, `total`, `note`, `photo`, `created_at`) VALUES
(1, 'Rhadlee Marzan', '2026 World Junior & Sub-Junior Powerlifting Championships', '2026', 'Classic Junior', '', 'Gold in squat and silver in bench press', '', '2026-12-01 00:00:00'),
(2, 'Lyra Shaine Silvano', '2026 World Junior & Sub-Junior Powerlifting Championships', '2026', 'Sub-Junior · Classic & Equipped', '', 'Gold in squat, bench, deadlift and total in both divisions', '', '2026-12-01 00:00:00'),
(3, 'Alexei Agabon', '2026 World Junior & Sub-Junior Powerlifting Championships', '2026', 'Classic Junior', '', '2 Asian Junior records · bronze in deadlift and total', '', '2026-12-01 00:00:00'),
(4, 'Ashley Rose Cruz', '2026 World Junior & Sub-Junior Powerlifting Championships', '2026', 'Junior · Classic & Equipped', '', '3 Asian Junior records · silver in squat and bronze in deadlift (Equipped)', '', '2026-12-01 00:00:00'),
(5, 'Jane Erasmo', '2026 World Junior & Sub-Junior Powerlifting Championships', '2026', 'Equipped Junior · Women', '', '2nd Best Lifter · 5 Asian Junior records · gold in squat, bench, deadlift and total', '', '2026-12-01 00:00:00');

INSERT INTO past_results (`id`, `meet`, `place`, `date`, `lifter`, `division`, `squat`, `bench`, `deadlift`, `total`, `note`, `photo`) VALUES
(1, '2026 World Open Equipped Powerlifting Championships', 'Istanbul, Türkiye', '2026-11-09', 'Regie Ramirez', 'Open Equipped', 252.5, 150.0, 270.0, 672.5, 'National records: squat, total · silver in deadlift', 'uploads/results/da20217db20d58d44e31baa9.jpg'),
(2, '2026 World Open Equipped Powerlifting Championships', 'Istanbul, Türkiye', '2026-11-09', 'Veronica Ompod', 'Open Equipped', 177.5, 92.5, 170.0, 435.0, 'National records: squat, total', '');

INSERT INTO settings (`k`, `v`) VALUES
('champions_photo', 'uploads/champions/a90ba802b47836dea5c251ce.jpg'),
('contact_email', 'info@powerlift.ph'),
('facebook', 'https://www.facebook.com/powerlifting.ph'),
('instagram', 'https://www.instagram.com/powerlifting.philippines/'),
('youtube', 'https://www.youtube.com/results?search_query=powerlifting+philippines');
