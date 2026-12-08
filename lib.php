<?php
declare(strict_types=1);

/*
 * Powerlift Philippines - shared backend library.
 * Database: MySQL / MariaDB (settings in config.php, tables in database/database.sql).
 * Requires: PHP 8.1+ with the pdo_mysql extension (enabled by default in XAMPP).
 */

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/features.php'; // organizers, approvals, payment records, health forms, announcements, OCR, PayMongo

date_default_timezone_set(APP_TIMEZONE);

// Never show raw errors (they could reveal passwords or paths). Log them and show a friendly message.
set_exception_handler(function (Throwable $e): void {
    error_log('Powerlift error: ' . $e->getMessage());
    http_response_code(500);
    $msg = $e instanceof PDOException
        ? 'Cannot reach the database. Start MySQL (XAMPP) and check the settings in config.php.'
        : 'Something went wrong on the server.';
    if (basename($_SERVER['SCRIPT_NAME'] ?? '') === 'api.php') {
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(['error' => $msg]);
    } else {
        header('Content-Type: text/plain; charset=utf-8');
        echo $msg;
    }
});

const DATA_DIR       = __DIR__ . '/data';
const EVIDENCE_DIR   = DATA_DIR . '/evidence';           // private: only served through api.php
const UPLOAD_DIR     = __DIR__ . '/uploads';             // public photos: champions, events, news
const SCHEMA_FILE    = __DIR__ . '/database/database.sql';
const SCHEMA_VERSION = 29;
const PLACES_FILE    = __DIR__ . '/assets/ph-places.json'; // provinces and their cities / municipalities
const BARANGAY_DIR   = __DIR__ . '/assets/barangays';      // one file per province: city => barangays
const RELATIONS      = ['Mother', 'Father', 'Guardian', 'Spouse', 'Sibling', 'Relative', 'Friend', 'Coach'];
const AVATAR_DIR     = DATA_DIR . '/avatars';            // private profile photos: served through api.php
const OUTBOX_DIR     = DATA_DIR . '/outbox';             // private: emails saved while sending is not set up
const ARCHIVE_DIR    = DATA_DIR . '/archive';            // private: copies of what the admin removed
const LINK_MINUTES   = 5;                                // an email link must be opened within this
const FORM_MINUTES   = 15;                               // extra time to fill in the form once the link was opened in time
const DELETION_DAYS  = 30;                               // a deleted account can be taken back this long
const CLOSE_REASONS  = ['Taking a break from competing', 'Injury or health reasons', 'Moving to another gym or federation', 'Privacy concerns', 'I have another account', 'The website is hard to use', 'Other'];
const ACCOUNT_TABLES = ['admin' => 'users__admin', 'organizer' => 'users__organizer', 'lifter' => 'users__lifter'];

const EVIDENCE_LABELS = ['Government-issued ID', 'Meet history proof', 'Proof of payment', 'Medical clearance'];
const PAST_ROWS = 7; // past competitions listed in detail (the total can be up to 999)
const ID_LABELS = ['Birth certificate (PSA)', 'Valid government ID', 'Past competition proof']; // proof of identity
const STATUSES        = ['For verification', 'Approved', 'Rejected', 'Evidence needed']; // what the admin can set
const PAYMENT_METHOD = 'Pay at venue';                    // kept on every entry; PayMongo can pay it online
const PUBLIC_SETTINGS = ['contact_email', 'contact_phone', 'facebook', 'instagram', 'youtube'];

// IPF GL points coefficients (A, B, C) for full powerlifting. Check the current IPF table before official scoring.
const GL_COEFFICIENTS = [
    'Male'   => ['Raw' => [1199.72839, 1025.18162, 0.00921], 'Equipped' => [1236.25115, 1449.21864, 0.01644]],
    'Female' => ['Raw' => [610.32796, 1045.59282, 0.03048], 'Equipped' => [758.63878, 949.31382, 0.02435]],
];
// DOTS coefficients (constant, then bodyweight to the 1st .. 4th power) and the heaviest bodyweight the formula takes.
const DOTS_COEFFICIENTS = [
    'Male'   => [[-307.75076, 24.0900756, -0.1918759221, 0.0007391293, -0.000001093], 210.0],
    'Female' => [[-57.96288, 13.6175032, -0.1126655495, 0.0005158568, -0.0000010706], 150.0],
];

function is_https(): bool
{
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || ($_SERVER['SERVER_PORT'] ?? '') === '443';
}

function security_headers(): void
{
    header_remove('X-Powered-By');
    header('X-Frame-Options: DENY');
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: same-origin');
    header("Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
        . "font-src https://fonts.gstatic.com; img-src 'self' data: blob: https://images.unsplash.com; connect-src 'self'; "
        . "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'");
}

ini_set('session.use_strict_mode', '1');
session_set_cookie_params(['httponly' => true, 'samesite' => 'Lax', 'path' => '/', 'secure' => is_https()]);
if (session_status() === PHP_SESSION_NONE) {
    session_start();
}
if (empty($_SESSION['csrf'])) {
    $_SESSION['csrf'] = bin2hex(random_bytes(24));
}

/* ---------- Database ---------- */
function db(): PDO
{
    static $pdo = null;
    if ($pdo) {
        return $pdo;
    }
    foreach ([DATA_DIR, EVIDENCE_DIR, UPLOAD_DIR . '/champions', UPLOAD_DIR . '/events', UPLOAD_DIR . '/news', UPLOAD_DIR . '/results', AVATAR_DIR, ARCHIVE_DIR] as $dir) {
        if (!is_dir($dir)) {
            mkdir($dir, 0775, true);
        }
    }
    // Apache protection files (re-created automatically if missing)
    if (!is_file(DATA_DIR . '/.htaccess')) {
        file_put_contents(DATA_DIR . '/.htaccess', "Require all denied\n");
    }
    if (!is_file(UPLOAD_DIR . '/.htaccess')) {
        file_put_contents(UPLOAD_DIR . '/.htaccess',"<FilesMatch \"\\.(php|phtml|phar)$\">\n  Require all denied\n</FilesMatch>\n");
    }
    $opts = [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
    ];
    $dsn = fn(bool $withDb) => 'mysql:host=' . DB_HOST . ';port=' . DB_PORT . ($withDb ? ';dbname=' . DB_NAME : '') . ';charset=utf8mb4';
    try {
        $conn = new PDO($dsn(true), DB_USER, DB_PASS, $opts);
    } catch (PDOException $e) {
        if ((int)$e->getCode() !== 1049) { // 1049 = database does not exist yet
            throw $e;
        }
        $boot = new PDO($dsn(false), DB_USER, DB_PASS, $opts);
        $boot->exec('CREATE DATABASE IF NOT EXISTS `' . DB_NAME . '` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
        $conn = new PDO($dsn(true), DB_USER, DB_PASS, $opts);
    }
    $conn->exec("SET time_zone = '" . date('P') . "'");
    migrate($conn);
    $pdo = $conn;
    purge_expired_accounts($pdo);
    return $pdo;
}

function schema_version(PDO $pdo): int
{
    if ($pdo->query("SHOW TABLES LIKE 'settings'")->fetchColumn() === false) {
        return 0;
    }
    return (int)$pdo->query("SELECT v FROM settings WHERE k = 'schema_version'")->fetchColumn();
}

/** Creates the tables on first run and upgrades an older database without deleting its data. */
function migrate(PDO $pdo): void
{
    if (schema_version($pdo) >= SCHEMA_VERSION) {
        return;
    }
    $pdo->query("SELECT GET_LOCK('powerlift_migrate', 15)")->fetchColumn();
    try {
        $from = schema_version($pdo);
        if ($from >= SCHEMA_VERSION) {
            return;
        }
        group_account_tables($pdo); // before database.sql, so it does not create empty tables first
        $fresh = !table_exists($pdo, 'events');
        if (!is_file(SCHEMA_FILE)) {
            throw new RuntimeException('Missing database/database.sql.');
        }
        $sql = (string)file_get_contents(SCHEMA_FILE);
        $sql = preg_replace('/^\s*--.*$/m', '', $sql);
        foreach (preg_split('/;\s*(?:\r?\n|$)/', $sql) as $stmt) {
            $stmt = trim($stmt);
            // On an existing database only add the missing tables; never insert the sample rows again.
            if ($stmt !== '' && ($fresh || stripos($stmt, 'CREATE TABLE') === 0)) {
                $pdo->exec($stmt);
            }
        }
        split_users($pdo);
        add_new_columns($pdo);
        if ($from < 28) fill_event_places($pdo);
        if ($from < 26) {
            add_meet_list($pdo); // once, so a meet removed later stays removed
        }
        if ($from < 27) { // news posts that called an age group a "division" now call it a category
            $pdo->exec("UPDATE news n JOIN events e ON e.id = n.event_id
                        SET n.body = REPLACE(n.body, CONCAT(e.only_division, ' division only.'), CONCAT(e.only_division, ' category only.'))
                        WHERE e.only_division <> ''");
        }
        if ($from < 3) {
            set_first_admin($pdo); // never again, so a changed admin password is kept
        }
        $pdo->prepare("REPLACE INTO settings(k,v) VALUES('schema_version', ?)")->execute([(string)SCHEMA_VERSION]);
    } finally {
        $pdo->query("SELECT RELEASE_LOCK('powerlift_migrate')")->fetchColumn();
    }
}

function table_exists(PDO $pdo, string $table): bool
{
    $st = $pdo->prepare('SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?');
    $st->execute([$table]);
    return (int)$st->fetchColumn() > 0;
}

function column_exists(PDO $pdo, string $table, string $column): bool
{
    $st = $pdo->prepare('SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?');
    $st->execute([$table, $column]);
    return (int)$st->fetchColumn() > 0;
}

/** phpMyAdmin shows tables named users__* together under one "users" group. */
function group_account_tables(PDO $pdo): void
{
    foreach (['admins' => 'users__admin', 'lifters' => 'users__lifter'] as $old => $new) {
        if (table_exists($pdo, $old) && !table_exists($pdo, $new)) {
            $pdo->exec("RENAME TABLE `$old` TO `$new`");
        }
    }
}

/** Moves an old single "users" table into "users__admin" and "users__lifter", keeping every id. */
function split_users(PDO $pdo): void
{
    if (!table_exists($pdo, 'users')) {
        return;
    }
    $pdo->exec("INSERT IGNORE INTO users__admin(id,name,email,password_hash,created_at) SELECT id,name,email,password_hash,created_at FROM users WHERE role = 'admin'");
    $pdo->exec("INSERT IGNORE INTO users__lifter(id,name,email,password_hash,created_at) SELECT id,name,email,password_hash,created_at FROM users WHERE role <> 'admin'");
    // Never drop the old table unless every account arrived in its new one.
    $missing = (int)$pdo->query("SELECT COUNT(*) FROM users u WHERE
        (u.role = 'admin' AND NOT EXISTS (SELECT 1 FROM users__admin a WHERE a.id = u.id AND a.email = u.email)) OR
        (u.role <> 'admin' AND NOT EXISTS (SELECT 1 FROM users__lifter l WHERE l.id = u.id AND l.email = u.email))")->fetchColumn();
    if ($missing > 0) {
        throw new RuntimeException("Could not copy $missing account(s) out of the users table, so it was left in place.");
    }
    if (column_exists($pdo, 'registrations', 'user_id')) {
        $fk = $pdo->query("SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'registrations' AND CONSTRAINT_NAME = 'fk_reg_user'")->fetchColumn();
        if ($fk) {
            $pdo->exec('ALTER TABLE registrations DROP FOREIGN KEY fk_reg_user');
        }
        $pdo->exec('ALTER TABLE registrations CHANGE user_id lifter_id INT UNSIGNED NOT NULL');
        $pdo->exec('ALTER TABLE registrations ADD CONSTRAINT fk_reg_lifter FOREIGN KEY (lifter_id) REFERENCES users__lifter(id) ON DELETE CASCADE');
    }
    $pdo->exec('DROP TABLE users');
}

function add_new_columns(PDO $pdo): void
{
    if (!column_exists($pdo, 'activity_logs', 'actor_role')) {
        $pdo->exec("ALTER TABLE activity_logs ADD COLUMN actor_role VARCHAR(10) NOT NULL DEFAULT '' AFTER id");
    }
    $add = [
        'sex'                 => "VARCHAR(6) NOT NULL DEFAULT '' AFTER lifter_id",
        'birthdate'           => 'DATE NULL AFTER sex',
        'age_division'        => "VARCHAR(20) NOT NULL DEFAULT '' AFTER birthdate",
        'payment_method'      => "VARCHAR(20) NOT NULL DEFAULT 'GCash' AFTER fee",
        'payment_verified'    => 'TINYINT(1) NOT NULL DEFAULT 0 AFTER payment_reference',
        'payment_verified_at' => 'DATETIME NULL AFTER payment_verified',
    ];
    $added = false;
    foreach ($add as $column => $definition) {
        if (!column_exists($pdo, 'registrations', $column)) {
            $pdo->exec("ALTER TABLE registrations ADD COLUMN `$column` $definition");
            $added = true;
        }
    }
    if ($added) {
        $pdo->exec("UPDATE registrations SET payment_verified = 1, payment_verified_at = created_at WHERE status = 'Approved'");
    }
    foreach (['pay_code' => "VARCHAR(12) NOT NULL DEFAULT ''", 'pay_token' => "VARCHAR(32) NOT NULL DEFAULT ''", 'paid_via' => "VARCHAR(10) NOT NULL DEFAULT ''"] as $column => $definition) {
        if (!column_exists($pdo, 'registrations', $column)) $pdo->exec("ALTER TABLE registrations ADD COLUMN $column $definition");
    }
    $pdo->exec("ALTER TABLE registrations MODIFY payment_reference VARCHAR(100) NOT NULL DEFAULT ''");
    $pdo->exec('ALTER TABLE registrations MODIFY weight DECIMAL(5,2) NOT NULL');
    $pdo->exec('ALTER TABLE news MODIFY body TEXT NOT NULL');
    foreach (['events', 'news'] as $table) {
        if (!column_exists($pdo, $table, 'photo')) {
            $pdo->exec("ALTER TABLE $table ADD COLUMN photo VARCHAR(255) NOT NULL DEFAULT ''");
        }
    }
    if (!column_exists($pdo, 'past_results', 'photo')) {
        $pdo->exec("ALTER TABLE past_results ADD COLUMN photo VARCHAR(255) NOT NULL DEFAULT ''");
    }
    $profile = [
        'photo' => "VARCHAR(255) NOT NULL DEFAULT ''",
        'sex' => "VARCHAR(6) NOT NULL DEFAULT ''",
        'birthdate' => 'DATE NULL',
        'phone' => "VARCHAR(20) NOT NULL DEFAULT ''",
        'city' => "VARCHAR(100) NOT NULL DEFAULT ''",
        'team' => "VARCHAR(100) NOT NULL DEFAULT ''",
        'emergency_name' => "VARCHAR(100) NOT NULL DEFAULT ''",
        'emergency_phone' => "VARCHAR(20) NOT NULL DEFAULT ''",
        'profile_done' => 'TINYINT(1) NOT NULL DEFAULT 0',
        'status' => "VARCHAR(12) NOT NULL DEFAULT 'active'",
        'closed_at' => 'DATETIME NULL',
        'delete_after' => 'DATETIME NULL',
        'province' => "VARCHAR(60) NOT NULL DEFAULT ''",
        'barangay' => "VARCHAR(100) NOT NULL DEFAULT ''",
        'emergency_relation' => "VARCHAR(30) NOT NULL DEFAULT ''",
        'zip' => "VARCHAR(4) NOT NULL DEFAULT ''",
        'close_reason' => "VARCHAR(220) NOT NULL DEFAULT ''",
        'competed_before' => 'TINYINT(1) NOT NULL DEFAULT 0',
        'id_status' => "VARCHAR(10) NOT NULL DEFAULT ''", // '', review, verified, rejected
        'id_note' => "VARCHAR(255) NOT NULL DEFAULT ''",
        'history_done' => 'TINYINT(1) NOT NULL DEFAULT 0', // answered "have you competed before?"
        'declared_at' => 'DATETIME NULL', // last time they confirmed their details are true
        'past_total' => 'SMALLINT UNSIGNED NOT NULL DEFAULT 0', // how many competitions they say they had
    ];
    foreach ($profile as $column => $definition) {
        if (!column_exists($pdo, 'users__lifter', $column)) {
            $pdo->exec("ALTER TABLE users__lifter ADD COLUMN `$column` $definition");
        }
    }
    if (!column_exists($pdo, 'notifications', 'about')) {
        $pdo->exec("ALTER TABLE notifications ADD COLUMN about VARCHAR(20) NOT NULL DEFAULT ''");
        // Tie older notices to the account or meet they mention, so they are removed with it.
        $pdo->exec("UPDATE notifications n JOIN users__lifter u ON n.body LIKE CONCAT(u.name, ' %') OR n.body LIKE CONCAT(u.name, ':%')
                    SET n.about = CONCAT('lifter:', u.id) WHERE n.role = 'admin'");
        $pdo->exec("UPDATE notifications n JOIN events e ON n.body LIKE CONCAT(e.name, ' on %') SET n.about = CONCAT('event:', e.id) WHERE n.title = 'New meet'");
    }
    // Histories saved before the total existed: count the listed ones.
    $pdo->exec('UPDATE users__lifter u SET past_total = (SELECT COUNT(*) FROM past_competitions p WHERE p.lifter_id = u.id) WHERE past_total = 0');
    $meet = ['reg_start' => 'DATE NULL', 'reg_end' => 'DATE NULL', 'male_slots' => 'INT UNSIGNED NULL',
             'female_slots' => 'INT UNSIGNED NULL', 'only_category' => "VARCHAR(30) NOT NULL DEFAULT ''"];
    foreach ($meet as $column => $definition) {
        if (!column_exists($pdo, 'events', $column)) {
            $pdo->exec("ALTER TABLE events ADD COLUMN $column $definition");
        }
    }
    if (!column_exists($pdo, 'lifter_records', 'equipment')) { // IPF GL points have separate Raw and Equipped formulas
        $pdo->exec("ALTER TABLE lifter_records ADD COLUMN equipment VARCHAR(20) NOT NULL DEFAULT 'Raw' AFTER meet_date");
    }
    if (!column_exists($pdo, 'events', 'only_division')) {
        $pdo->exec("ALTER TABLE events ADD COLUMN only_division VARCHAR(20) NOT NULL DEFAULT ''");
        // An age-group restriction is checked against the lifter's age, so it is kept apart from the levels.
        $pdo->exec("UPDATE events SET only_division = only_category, only_category = '' WHERE only_category IN ('Sub-Junior','Junior','Open','Masters')");
    }
    if (!column_exists($pdo, 'news', 'event_id')) {
        $pdo->exec('ALTER TABLE news ADD COLUMN event_id INT UNSIGNED NULL');
        // Tie the automatic posts made earlier to their meets, so edits reach them too.
        $pdo->exec("UPDATE news n JOIN events e ON n.title = CONCAT('Registration open: ', e.name)
                    OR (n.title LIKE 'Registration opens %' AND RIGHT(n.title, CHAR_LENGTH(e.name) + 2) = CONCAT(': ', e.name))
                    SET n.event_id = e.id WHERE n.tag = 'Event'");
    }

    // Organizers, event location and cancellation, hiding instead of erasing, and reading ID documents.
    $hidden = ['deleted_at' => 'DATETIME NULL', 'deleted_by' => "VARCHAR(80) NOT NULL DEFAULT ''"];
    $new = [
        'events' => ['organizer_id' => 'INT UNSIGNED NULL', 'province' => "VARCHAR(60) NOT NULL DEFAULT ''", 'city' => "VARCHAR(100) NOT NULL DEFAULT ''",
                     'cancelled_at' => 'DATETIME NULL', 'cancel_reason' => "VARCHAR(300) NOT NULL DEFAULT ''"] + $hidden + ['delete_reason' => "VARCHAR(300) NOT NULL DEFAULT ''"],
        'news' => $hidden, 'champions' => $hidden, 'past_results' => $hidden, 'lifter_records' => $hidden, 'users__lifter' => $hidden,
        'identity_files' => ['ocr_text' => 'TEXT NULL', 'ocr_at' => 'DATETIME NULL', 'word_count' => 'SMALLINT UNSIGNED NULL', 'img_width' => 'SMALLINT UNSIGNED NULL',
                             'img_height' => 'SMALLINT UNSIGNED NULL', 'sharpness' => 'DECIMAL(9,1) NULL', 'file_hash' => "CHAR(64) NOT NULL DEFAULT ''",
                             'edited_with' => "VARCHAR(40) NOT NULL DEFAULT ''"],
    ];
    foreach ($new as $table => $columns) {
        foreach ($columns as $column => $definition) {
            if (!column_exists($pdo, $table, $column)) $pdo->exec("ALTER TABLE $table ADD COLUMN `$column` $definition");
        }
    }
    $linked = $pdo->query("SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'events' AND CONSTRAINT_NAME = 'fk_event_organizer'")->fetchColumn();
    if (!$linked) $pdo->exec('ALTER TABLE events ADD CONSTRAINT fk_event_organizer FOREIGN KEY (organizer_id) REFERENCES users__organizer(id) ON DELETE SET NULL');
    $pdo->exec("ALTER TABLE registrations MODIFY pay_token VARCHAR(80) NOT NULL DEFAULT ''"); // holds a PayMongo checkout id
    // Payments recorded before there was a payment history get their first row.
    $pdo->exec("INSERT INTO payment_transactions(registration_id,event_id,kind,amount,method,reference,lifter_name,recorded_by,created_at)
                SELECT r.id, r.event_id, 'payment', r.fee, IF(r.paid_via = 'venue', 'Cash at venue', r.payment_method), r.payment_reference, u.name, 'Earlier record',
                       COALESCE(r.payment_verified_at, r.created_at)
                FROM registrations r JOIN users__lifter u ON u.id = r.lifter_id
                WHERE r.payment_verified = 1 AND NOT EXISTS (SELECT 1 FROM payment_transactions p WHERE p.registration_id = r.id)");
}

/** Events made before they had a province and city: filled in when the venue names exactly one listed city. */
function fill_event_places(PDO $pdo): void
{
    $places = places();
    foreach ($pdo->query("SELECT id, place FROM events WHERE city = ''")->fetchAll() as $e) {
        $found = [];
        foreach ($places['cities'] as $province => $cities) {
            foreach ($cities as $city) {
                if (preg_match('/(^|, )' . preg_quote($city, '/') . '($|,)/iu', $e['place'])) $found[] = [$province, $city];
            }
        }
        if (count($found) === 1) $pdo->prepare('UPDATE events SET province = ?, city = ? WHERE id = ?')->execute([...$found[0], $e['id']]);
    }
}

/**
 * Philippine meets of 2026 for the competition history search, read on 30 November 2026 from the posts of
 * instagram.com/powerlifting.philippines: its calendar of events, and the later posts where a date was given.
 * Meets over several days carry their first day.
 */
function add_meet_list(PDO $pdo): void
{
    $meets = [
        ['Interschool Nationals & Novice Cup 2026', '2026-02-07'],
        ['SBD PH Nationals 2026', '2026-03-06'],
        ['Equipped Bench Press Nationals 2026', '2026-04-04'],
        ['Luzon Regionals 2026', '2026-05-09'],
        ['Mindanao Regionals 2026', '2026-06-13'],
        ['Equipped Nationals 2026', '2026-08-08'],
        ['PAP Visayas Powerlifting Championships 2026', '2026-10-22'], // moved from the calendar's September date
        ['L1FT Powerlifting Qualifiers 2026', '2026-10-25'],
        ['ELYU Powerlifting Classic 2026', '2026-11-07'],
        ['Kilos Powerlifting Cup 2026', '2026-11-22'],
        ['Raw Bench Press Nationals 2026', '2026-12-05'], // offered only once its day has come
    ];
    $add = $pdo->prepare("INSERT IGNORE INTO meet_list(name,meet_date,source) VALUES(?,?,'instagram.com/powerlifting.philippines')");
    foreach ($meets as $meet) $add->execute($meet);
}

/** Sets the admin sign-in from config.php. Runs only during the one-time create or upgrade. */
function set_first_admin(PDO $pdo): void
{
    $hash = password_hash(ADMIN_PASSWORD, PASSWORD_DEFAULT);
    $adminId = $pdo->query('SELECT id FROM users__admin ORDER BY id LIMIT 1')->fetchColumn();
    if ($adminId === false) {
        $pdo->prepare("INSERT INTO users__admin(name,email,password_hash) VALUES('Administrator',?,?)")
            ->execute([strtolower(ADMIN_EMAIL), $hash]);
    } else {
        $pdo->prepare('UPDATE users__admin SET email = ?, password_hash = ? WHERE id = ?')
            ->execute([strtolower(ADMIN_EMAIL), $hash, $adminId]);
    }
}

/* ---------- Auth helpers ---------- */
/** Changes when the password or the email changes, which signs out every session made before. */
function password_fingerprint(string $hash, string $email): string
{
    return hash('sha256', $hash . '|' . strtolower($email));
}

function sign_in(string $role, int $id, string $hash, string $email): void
{
    session_regenerate_id(true);
    $_SESSION['role'] = $role;
    $_SESSION['uid'] = $id;
    $_SESSION['pw'] = password_fingerprint($hash, $email);
}

function current_user(): ?array
{
    $role = (string)($_SESSION['role'] ?? '');
    $table = ACCOUNT_TABLES[$role] ?? null;
    if ($table === null || empty($_SESSION['uid'])) {
        return null;
    }
    $st = db()->prepare("SELECT * FROM $table WHERE id = ?");
    $st->execute([$_SESSION['uid']]);
    $u = $st->fetch();
    // A changed or reset password (or a changed email) signs out every other session, and so does closing the account.
    if (!$u || ($u['status'] ?? 'active') !== 'active' || !hash_equals(password_fingerprint($u['password_hash'], $u['email']), (string)($_SESSION['pw'] ?? ''))) {
        unset($_SESSION['uid'], $_SESSION['pw']);
        return null;
    }
    return $u + ['role' => $role];
}

/** Looks for an email among the admins first, then the lifters. */
function find_account(string $email): ?array
{
    foreach (ACCOUNT_TABLES as $role => $table) {
        $st = db()->prepare("SELECT * FROM $table WHERE email = ?");
        $st->execute([$email]);
        if ($row = $st->fetch()) {
            return $row + ['role' => $role];
        }
    }
    return null;
}

function log_activity(?array $actor, string $action, string $details = ''): void
{
    db()->prepare('INSERT INTO activity_logs(actor_role,actor_id,actor_name,action,details) VALUES(?,?,?,?,?)')->execute([
        $actor['role'] ?? '', $actor['id'] ?? null, mb_substr($actor['name'] ?? 'System', 0, 80), mb_substr($action, 0, 60), mb_substr($details, 0, 300),
    ]);
}

function all_settings(): array
{
    return db()->query('SELECT k, v FROM settings')->fetchAll(PDO::FETCH_KEY_PAIR);
}

/* ---------- Rules (the server is the source of truth) ---------- */
function valid_date(string $date): bool
{
    $d = DateTime::createFromFormat('!Y-m-d', $date);
    return $d !== false && $d->format('Y-m-d') === $date;
}

function is_past(string $date): bool
{
    return $date < date('Y-m-d');
}

/** IPF age divisions go by calendar year: the age the lifter turns in the year of the meet. */
function age_division(string $birthdate, string $meetDate): ?string
{
    $age = (int)substr($meetDate, 0, 4) - (int)substr($birthdate, 0, 4);
    if ($age < 14 || $age > 100) return null;
    if ($age <= 18) return 'Sub-Junior';
    if ($age <= 23) return 'Junior';
    if ($age <= 39) return 'Open';
    if ($age <= 49) return 'Masters 1';
    if ($age <= 59) return 'Masters 2';
    if ($age <= 69) return 'Masters 3';
    return 'Masters 4';
}

function weight_class(float $kg, string $sex, string $division): string
{
    $limits = $sex === 'Female' ? [47, 52, 57, 63, 69, 76, 84] : [59, 66, 74, 83, 93, 105, 120];
    if ($division === 'Sub-Junior' || $division === 'Junior') {
        array_unshift($limits, $sex === 'Female' ? 43 : 53);
    }
    foreach ($limits as $t) {
        if ($kg <= $t) {
            return $t . ' kg';
        }
    }
    return end($limits) . '+ kg';
}

/*
 * Two separate things:
 *   Competition division: sex, age and bodyweight (age_division and weight_class).
 *   Category: official performance, as the IPF GL points of the best verified total. Each total is scored with
 *   the Raw or Equipped formula it was lifted under.
 * The cut-offs are the organizer's own. The IPF publishes no Novice / Intermediate / Advanced standard.
 */
const LEVELS = ['Novice', 'Intermediate', 'Advanced'];   // no verified total yet counts as Novice
const LEVEL_GL = ['Intermediate' => 60, 'Advanced' => 80]; // the lowest IPF GL points of each
const DIVISIONS = ['Sub-Junior', 'Junior', 'Open', 'Masters']; // age groups a meet can be limited to
const PAST_DIVISIONS = ['Novice', 'Sub-Junior', 'Junior', 'Open', 'Masters']; // what a lifter entered in an earlier meet
const AGE_ORDER = ['Sub-Junior', 'Junior', 'Open', 'Masters 1', 'Masters 2', 'Masters 3', 'Masters 4'];

/** The age group of an age division (Masters 1–4 are all Masters). */
function age_group(string $division): string
{
    return str_starts_with($division, 'Masters') ? 'Masters' : $division;
}

function level_for(float $gl): string
{
    $level = LEVELS[0];
    foreach (LEVEL_GL as $name => $from) {
        if ($gl >= $from) $level = $name;
    }
    return $level;
}

/**
 * The lifter's category and official records.
 * Category: Intermediate or Advanced from verified lifts; otherwise Novice for a first-time competitor, and the
 * age group once they have competed (their answer in the profile, or a result on file). $on = the meet's date.
 * Lift records count only results published here and outside meets the organizer checked and typed in.
 */
function lifter_standing(PDO $pdo, int $lifterId, ?string $on = null): array
{
    $st = $pdo->prepare("SELECT r.sex, r.equipment, s.bodyweight, s.squat, s.bench, s.deadlift
        FROM results s JOIN registrations r ON r.id = s.registration_id
        WHERE r.lifter_id = ? AND r.status = 'Approved' AND s.published = 1");
    $st->execute([$lifterId]);
    $lifts = $st->fetchAll();
    $st = $pdo->prepare('SELECT x.id, x.meet_name, x.meet_date, x.equipment, x.bodyweight, x.squat, x.bench, x.deadlift, u.sex
        FROM lifter_records x JOIN users__lifter u ON u.id = x.lifter_id WHERE x.lifter_id = ? AND x.deleted_at IS NULL ORDER BY x.meet_date DESC, x.id DESC');
    $st->execute([$lifterId]);
    $outside = $st->fetchAll();

    $best = ['squat' => 0.0, 'bench' => 0.0, 'deadlift' => 0.0, 'total' => 0.0, 'gl' => 0.0, 'dots' => 0.0];
    foreach ([...$lifts, ...$outside] as $x) {
        foreach (['squat', 'bench', 'deadlift'] as $k) $best[$k] = max($best[$k], (float)$x[$k]);
        if ($x['squat'] <= 0 || $x['bench'] <= 0 || $x['deadlift'] <= 0) continue; // no total without all three
        $total = (float)$x['squat'] + (float)$x['bench'] + (float)$x['deadlift'];
        $best['total'] = max($best['total'], $total);
        $best['gl'] = max($best['gl'], gl_points($total, (float)$x['bodyweight'], $x['sex'], $x['equipment']));
        $best['dots'] = max($best['dots'], dots_points($total, (float)$x['bodyweight'], $x['sex']));
    }
    $st = $pdo->prepare('SELECT birthdate, competed_before FROM users__lifter WHERE id = ?');
    $st->execute([$lifterId]);
    $lifter = $st->fetch() ?: ['birthdate' => null, 'competed_before' => 0];
    $competed = $lifts !== [] || $outside !== [] || !empty($lifter['competed_before']) || past_meets($lifterId) !== [];
    $level = level_for($best['gl']);
    $category = $level;
    if ($level === 'Novice' && $competed) { // no longer a first-timer: they compete in their age group
        $division = $lifter['birthdate'] ? age_division($lifter['birthdate'], $on ?: date('Y-m-d')) : null;
        if ($division !== null) $category = age_group($division);
    }
    return $best + [
        'level' => $level,
        'competed' => $competed,
        'category' => $category,
        'outside' => array_map(function (array $x): array {
            $total = (float)$x['squat'] + (float)$x['bench'] + (float)$x['deadlift'];
            return ['id' => (string)$x['id'], 'meet' => $x['meet_name'], 'date' => $x['meet_date'], 'equipment' => $x['equipment'], 'bodyweight' => (float)$x['bodyweight'],
                'squat' => (float)$x['squat'], 'bench' => (float)$x['bench'], 'deadlift' => (float)$x['deadlift'],
                'total' => $total, 'gl' => gl_points($total, (float)$x['bodyweight'], $x['sex'], $x['equipment'])];
        }, $outside),
    ];
}

function lifter_category(PDO $pdo, int $lifterId, ?string $on = null): string
{
    return lifter_standing($pdo, $lifterId, $on)['category'];
}

/**
 * Call after results on file change. Entries for meets that are still to be decided follow the new category,
 * and the lifter is told. Meets with published results keep the category they were entered in.
 */
function apply_category(PDO $pdo, int $lifterId, string $before): void
{
    $st = $pdo->prepare("SELECT r.id, r.category, e.`date` FROM registrations r JOIN events e ON e.id = r.event_id
        WHERE r.lifter_id = ? AND r.status NOT IN ('Rejected','Cancelled') AND e.`date` >= ?
          AND NOT EXISTS (SELECT 1 FROM results s JOIN registrations x ON x.id = s.registration_id WHERE x.event_id = r.event_id AND s.published = 1)");
    $st->execute([$lifterId, date('Y-m-d')]);
    foreach ($st->fetchAll() as $entry) {
        $category = lifter_category($pdo, $lifterId, $entry['date']);
        if ($category !== $entry['category']) $pdo->prepare('UPDATE registrations SET category = ? WHERE id = ?')->execute([$category, $entry['id']]);
    }
    $now = lifter_category($pdo, $lifterId);
    if ($now !== $before) notify_lifter($lifterId, 'Your category changed', "Your category is now $now.", 'account');
}

/** Meets this lifter has finished here: those with published results. */
function meets_competed(PDO $pdo, int $lifterId): int
{
    $st = $pdo->prepare('SELECT COUNT(DISTINCT r.event_id) FROM results s JOIN registrations r ON r.id = s.registration_id WHERE r.lifter_id = ? AND s.published = 1');
    $st->execute([$lifterId]);
    return (int)$st->fetchColumn();
}

/* ---------- The news post that goes with a meet ---------- */
/** Its title and story, as of the day it was posted. */
function event_post(array $e, string $postedOn): array
{
    $long = fn(string $day) => date('j F Y', strtotime($day));
    $story = ["{$e['name']} takes place on {$long($e['date'])} at {$e['place']}."];
    if ($e['regStart'] || $e['regEnd']) {
        $story[] = 'Registration' . ($e['regStart'] ? " opens {$long($e['regStart'])}" : '') . ($e['regEnd'] ? ($e['regStart'] ? ' and' : '') . " closes {$long($e['regEnd'])}" : '') . '.';
    }
    if ($e['division'] !== '') $story[] = "{$e['division']} category only."; // an age group is a category too
    if ($e['category'] !== '') $story[] = "{$e['category']} category only.";
    $story[] = $e['maleSlots'] !== null
        ? ($e['femaleSlots'] === 0 ? "Male lifters only: {$e['maleSlots']} slots." : ($e['maleSlots'] === 0 ? "Female lifters only: {$e['femaleSlots']} slots." : "Slots: {$e['maleSlots']} male and {$e['femaleSlots']} female lifters."))
            . ' Registration closes automatically once they are taken.'
        : "Only {$e['capacity']} lifter slots are available, so register early.";
    $later = $e['regStart'] && $e['regStart'] > $postedOn;
    return [($later ? 'Registration opens ' . date('j F', strtotime($e['regStart'])) : 'Registration open') . ": {$e['name']}", implode("\n\n", $story)];
}

/** An events table row in the shape event_post() reads. */
function event_shape(array $row): array
{
    $slots = fn($v) => $v === null ? null : (int)$v;
    return [
        'name' => $row['name'], 'place' => $row['place'], 'date' => $row['date'], 'capacity' => (int)$row['capacity'],
        'regStart' => $row['reg_start'], 'regEnd' => $row['reg_end'], 'category' => $row['only_category'], 'division' => $row['only_division'],
        'maleSlots' => $slots($row['male_slots']), 'femaleSlots' => $slots($row['female_slots']),
    ];
}

function same_file(string $a, string $b): bool
{
    $a = __DIR__ . "/$a";
    $b = __DIR__ . "/$b";
    return is_file($a) && is_file($b) && hash_file('sha256', $a) === hash_file('sha256', $b);
}

/** A separate copy of an uploaded photo, so removing one record never breaks another. Returns '' on failure. */
function copy_photo(string $path, string $folder): string
{
    $copy = "uploads/$folder/" . bin2hex(random_bytes(12)) . '.' . pathinfo($path, PATHINFO_EXTENSION);
    return copy(__DIR__ . "/$path", __DIR__ . "/$copy") ? $copy : '';
}

/**
 * Brings a meet's news post in line with its new details. A title, story or photo that the admin
 * changed by hand is left alone. 'unused' lists photos to delete once the change is saved.
 */
function sync_event_posts(PDO $pdo, int $eventId, array $old, array $new, string $oldPhoto, string $newPhoto): array
{
    $result = ['updated' => false, 'kept' => false, 'unused' => []];
    $st = $pdo->prepare('SELECT id, title, body, `date`, photo FROM news WHERE event_id = ? FOR UPDATE');
    $st->execute([$eventId]);
    foreach ($st->fetchAll() as $post) {
        [$wasTitle, $wasBody] = event_post($old, $post['date']);
        [$title, $body] = event_post($new, $post['date']);
        $change = [];
        if ($title !== $wasTitle) {
            $automatic = ["Registration open: {$old['name']}"];
            if ($old['regStart']) $automatic[] = 'Registration opens ' . date('j F', strtotime($old['regStart'])) . ": {$old['name']}";
            if (in_array($post['title'], $automatic, true)) $change['title'] = mb_substr($title, 0, 200);
            else $result['kept'] = true;
        }
        if ($body !== $wasBody) {
            if (str_replace("\r\n", "\n", $post['body']) === $wasBody) $change['body'] = $body;
            else $result['kept'] = true;
        }
        if ($newPhoto !== $oldPhoto) {
            if ($post['photo'] === '' || ($oldPhoto !== '' && same_file($post['photo'], $oldPhoto))) {
                $change['photo'] = $newPhoto === '' ? '' : copy_photo($newPhoto, 'news');
                if ($post['photo'] !== '') $result['unused'][] = $post['photo'];
            } else {
                $result['kept'] = true;
            }
        }
        if ($change) {
            $set = implode(', ', array_map(fn($column) => "`$column` = ?", array_keys($change)));
            $pdo->prepare("UPDATE news SET $set WHERE id = ?")->execute([...array_values($change), $post['id']]);
            $result['updated'] = true;
        }
    }
    return $result;
}

/* ---------- Payments ---------- */
/** The code the cashier types or scans, like PL-7K3M9Q (no look-alike letters or digits). */
function new_pay_code(PDO $pdo): string
{
    $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    $used = $pdo->prepare('SELECT 1 FROM registrations WHERE pay_code = ?');
    do {
        $code = 'PL-';
        for ($i = 0; $i < 6; $i++) $code .= $alphabet[random_int(0, strlen($alphabet) - 1)];
        $used->execute([$code]);
    } while ($used->fetchColumn());
    return $code;
}
/** Marks an open, unpaid entry as paid. False when there was nothing to mark. */
function mark_paid(PDO $pdo, int $id, string $reference, string $via): bool
{
    $st = $pdo->prepare("UPDATE registrations SET payment_verified = 1, payment_verified_at = NOW(), payment_reference = ?, paid_via = ?
                         WHERE id = ? AND payment_verified = 0 AND status NOT IN ('Rejected','Cancelled')");
    $st->execute([$reference, $via, $id]);
    return $st->rowCount() === 1;
}

function gl_points(float $total, float $bodyweight, string $sex, string $equipment): float
{
    $k = GL_COEFFICIENTS[$sex][$equipment] ?? null;
    if (!$k || $total <= 0 || $bodyweight <= 0) return 0.0;
    $den = $k[0] - $k[1] * exp(-$k[2] * $bodyweight);
    return $den > 0 ? round($total * 100 / $den, 2) : 0.0;
}

/** DOTS score: total x 500 / a 4th-degree polynomial of bodyweight (as OpenPowerlifting computes it). Not an IPF formula. */
function dots_points(float $total, float $bodyweight, string $sex): float
{
    if (!isset(DOTS_COEFFICIENTS[$sex]) || $total <= 0 || $bodyweight <= 0) return 0.0;
    [$c, $heaviest] = DOTS_COEFFICIENTS[$sex];
    $bw = min(max($bodyweight, 40.0), $heaviest);
    $den = $c[0] + $c[1] * $bw + $c[2] * $bw ** 2 + $c[3] * $bw ** 3 + $c[4] * $bw ** 4;
    return round($total * 500 / $den, 2);
}

/* ---------- Upload helpers ---------- */
/** Detects the real file type from its first bytes (does not trust the browser's MIME or file name). */
function sniff_type(string $path): ?array
{
    $h = (string)file_get_contents($path, false, null, 0, 12);
    if (strncmp($h, "\xFF\xD8\xFF", 3) === 0) return ['image/jpeg', 'jpg'];
    if (strncmp($h, "\x89PNG\r\n\x1a\n", 8) === 0) return ['image/png', 'png'];
    if (strncmp($h, 'RIFF', 4) === 0 && substr($h, 8, 4) === 'WEBP') return ['image/webp', 'webp'];
    if (strncmp($h, '%PDF', 4) === 0) return ['application/pdf', 'pdf'];
    return null;
}

/* ---------- Lifter accounts ---------- */
function days_left(?string $until): int
{
    return $until ? max(0, (int)ceil((strtotime($until) - time()) / 86400)) : 0;
}

/* ---------- Notifications (the bell) ---------- */
// "about" names the account or meet a notice is on (lifter:5, event:9), so deleting that also deletes the notice.
function notify(string $role, ?int $userId, string $title, string $body, string $link, string $about = ''): void
{
    db()->prepare('INSERT INTO notifications(role,user_id,title,body,link,about) VALUES(?,?,?,?,?,?)')
        ->execute([$role, $userId, mb_substr($title, 0, 120), mb_substr($body, 0, 255), $link, $about]);
}
function notify_admin(string $title, string $body, string $link, string $about = ''): void
{
    notify('admin', null, $title, $body, $link, $about);
}
function notify_lifter(int $id, string $title, string $body, string $link): void
{
    notify('lifter', $id, $title, $body, $link);
}
/** The signed-in person's latest notices, newest first. */
function notifications_for(?array $user): array
{
    if (!$user) return [];
    $admin = $user['role'] === 'admin'; // admin notices are shared; organizers and lifters have their own
    $st = db()->prepare('SELECT * FROM notifications WHERE role = ? AND ' . ($admin ? 'user_id IS NULL' : 'user_id = ?') . ' ORDER BY id DESC LIMIT 20');
    $st->execute($admin ? ['admin'] : [$user['role'], $user['id']]);
    return array_map(fn($n) => ['id' => (string)$n['id'], 'title' => $n['title'], 'body' => $n['body'], 'link' => $n['link'], 'at' => $n['created_at'], 'read' => $n['read_at'] !== null], $st->fetchAll());
}

/* ---------- Archive: replaced and removed photos are copied here first ---------- */
/** Full path of a website photo such as uploads/news/abc.jpg, or '' when it is not one of ours. */
function upload_file(string $path): string
{
    return preg_match('#^uploads/(champions|events|news|results)/[a-f0-9]+\.(jpg|png|webp)\z#', $path) ? __DIR__ . '/' . $path : '';
}
/** Keeps a copy before something is removed: a folder in data/archive (files and record.json)
 *  and one row in the archive table. $tables is ['table name' => its rows], $files are full paths. */
function archive_removed(string $kind, string $name, string $by, array $tables, array $files = []): void
{
    $files = array_values(array_unique(array_filter($files, 'is_file')));
    $folder = date('Y-m-d_His') . '_' . trim((string)preg_replace('/[^a-z]+/', '-', strtolower($kind)), '-') . '_' . bin2hex(random_bytes(3));
    $dir = ARCHIVE_DIR . "/$folder";
    if (!is_dir($dir) && !mkdir($dir, 0775, true)) throw new RuntimeException('Could not create the archive folder.');
    foreach ($files as $file) {
        if (!copy($file, "$dir/" . basename($file))) throw new RuntimeException('Could not copy a file into the archive.');
    }
    $json = json_encode(['kind' => $kind, 'name' => $name, 'removedBy' => $by, 'removedAt' => date('Y-m-d H:i:s'),
        'files' => array_map('basename', $files), 'records' => array_filter($tables)], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    file_put_contents("$dir/record.json", $json);
    db()->prepare('INSERT INTO archive(kind,name,removed_by,folder,data) VALUES(?,?,?,?,?)')
        ->execute([$kind, mb_substr($name, 0, 160), mb_substr($by, 0, 80), $folder, $json]);
}

/* ---------- Email ---------- */
function mail_ready(): bool
{
    return defined('MAIL_ADDRESS') && MAIL_ADDRESS !== '' && MAIL_APP_PASSWORD !== '';
}
/** Sends a plain-text email through Gmail. While that is not set up, it is saved in data/outbox instead. */
function send_email(string $to, string $subject, string $body): void
{
    if (!mail_ready()) {
        if (!is_dir(OUTBOX_DIR)) mkdir(OUTBOX_DIR, 0775, true);
        file_put_contents(OUTBOX_DIR . '/' . date('Ymd-His') . '-' . bin2hex(random_bytes(3)) . '.txt', "To: $to\r\nSubject: $subject\r\n\r\n$body\r\n");
        return;
    }
    $socket = @stream_socket_client('ssl://smtp.gmail.com:465', $errorNumber, $errorText, 15);
    if (!$socket) throw new RuntimeException("Cannot reach Gmail: $errorText");
    stream_set_timeout($socket, 15);
    $say = function (?string $line, array $expected) use ($socket): void {
        if ($line !== null) fwrite($socket, $line . "\r\n");
        $reply = '';
        while (($part = fgets($socket, 1000)) !== false) {
            $reply .= $part;
            if (isset($part[3]) && $part[3] === ' ') break; // the last line of a reply has a space here
        }
        if (!in_array((int)substr($reply, 0, 3), $expected, true)) throw new RuntimeException('Gmail answered: ' . trim($reply));
    };
    try {
        $say(null, [220]);
        $say('EHLO localhost', [250]);
        $say('AUTH LOGIN', [334]);
        $say(base64_encode(MAIL_ADDRESS), [334]);
        $say(base64_encode(str_replace(' ', '', MAIL_APP_PASSWORD)), [235]);
        $say('MAIL FROM:<' . MAIL_ADDRESS . '>', [250]);
        $say("RCPT TO:<$to>", [250, 251]);
        $say('DATA', [354]);
        $headers = [
            'Date: ' . date('r'), 'From: Powerlift Philippines <' . MAIL_ADDRESS . '>', "To: <$to>",
            'Subject: =?UTF-8?B?' . base64_encode($subject) . '?=', 'MIME-Version: 1.0',
            'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64',
        ];
        $say(implode("\r\n", $headers) . "\r\n\r\n" . chunk_split(base64_encode($body)) . '.', [250]);
        fwrite($socket, "QUIT\r\n");
    } finally {
        fclose($socket);
    }
}

/* ---------- Competitions from before, typed by the lifter and checked with their proof ---------- */
function past_meets(int $lifterId): array
{
    $st = db()->prepare('SELECT meet_name, meet_date, division FROM past_competitions WHERE lifter_id = ? ORDER BY meet_date, id');
    $st->execute([$lifterId]);
    return array_map(fn($m) => ['name' => $m['meet_name'], 'date' => $m['meet_date'], 'division' => $m['division']], $st->fetchAll());
}
/**
 * Meets the site already knows, for the search box in a lifter's competition history. Names and dates only:
 * the listed Philippine meets, meets held here, outside results, verified records, champions' meets, and
 * histories the organizer checked. Meets that have not happened yet are left out.
 */
function known_meets(PDO $pdo): array
{
    $st = $pdo->prepare("SELECT name, `date` FROM events WHERE `date` <= ? AND deleted_at IS NULL AND cancelled_at IS NULL
        UNION ALL SELECT name, meet_date FROM meet_list WHERE meet_date <= ?
        UNION ALL SELECT meet, `date` FROM past_results WHERE deleted_at IS NULL
        UNION ALL SELECT meet_name, meet_date FROM lifter_records WHERE deleted_at IS NULL
        UNION ALL SELECT p.meet_name, p.meet_date FROM past_competitions p JOIN users__lifter u ON u.id = p.lifter_id WHERE u.id_status = 'verified'
        UNION ALL SELECT meet, NULL FROM champions WHERE deleted_at IS NULL
        ORDER BY `date` DESC, name");
    $st->execute([date('Y-m-d'), date('Y-m-d')]);
    $meets = [];
    $named = [];
    foreach ($st->fetchAll(PDO::FETCH_NUM) as [$name, $date]) {
        $name = trim((string)$name);
        $key = mb_strtolower($name);
        if ($name === '' || ($date === null && isset($named[$key]))) continue; // undated copies of a dated meet add nothing
        $named[$key] = true;
        $meets["$key|$date"] = ['name' => $name, 'date' => (string)$date];
    }
    return array_values($meets);
}
/** A meet name typed by hand: readable, with no markup or keyboard mashing. */
function valid_title(string $s): bool
{
    return mb_strlen($s) >= 3 && mb_strlen($s) <= 100 && preg_match('/^[\p{L}\p{N}][^<>]*$/u', $s) === 1 && !preg_match('/(\D)\1{4,}/u', $s);
}

/* ---------- Proof of identity ---------- */
function identity_files(int $lifterId): array
{
    $st = db()->prepare('SELECT id, label, original_name FROM identity_files WHERE lifter_id = ? ORDER BY id');
    $st->execute([$lifterId]);
    return array_map(fn($f) => ['id' => (string)$f['id'], 'label' => $f['label'], 'name' => $f['original_name']], $st->fetchAll());
}
/** Removes a lifter's identity files (all, or just one kind), from the database and the disk. */
function remove_identity_files(PDO $pdo, int $lifterId, ?string $label = null): void
{
    $where = 'lifter_id = ?' . ($label === null ? '' : ' AND label = ?');
    $args = $label === null ? [$lifterId] : [$lifterId, $label];
    $st = $pdo->prepare("SELECT stored_name FROM identity_files WHERE $where");
    $st->execute($args);
    $names = $st->fetchAll(PDO::FETCH_COLUMN);
    $pdo->prepare("DELETE FROM identity_files WHERE $where")->execute($args);
    foreach ($names as $name) @unlink(EVIDENCE_DIR . '/' . basename($name));
}

/** Removes a lifter for good, with their entries, evidence files and profile photo. */
function remove_lifter(PDO $pdo, int $id): void
{
    remove_identity_files($pdo, $id);
    $pdo->prepare('DELETE FROM past_competitions WHERE lifter_id = ?')->execute([$id]);
    $pdo->prepare('DELETE FROM email_links WHERE lifter_id = ?')->execute([$id]);
    $st = $pdo->prepare('SELECT e.stored_name FROM evidence e JOIN registrations r ON r.id = e.registration_id WHERE r.lifter_id = ?');
    $st->execute([$id]);
    $files = $st->fetchAll(PDO::FETCH_COLUMN);
    $st = $pdo->prepare('SELECT photo FROM users__lifter WHERE id = ?');
    $st->execute([$id]);
    $photo = (string)$st->fetchColumn();
    $pdo->prepare('DELETE FROM users__lifter WHERE id = ?')->execute([$id]);
    $pdo->prepare("DELETE FROM notifications WHERE (role = 'lifter' AND user_id = ?) OR about = ?")->execute([$id, "lifter:$id"]);
    foreach ($files as $file) @unlink(EVIDENCE_DIR . '/' . basename($file));
    if ($photo !== '') @unlink(AVATAR_DIR . '/' . basename($photo));
}

/** Accounts whose 30 days have passed are deleted the next time anyone uses the site. */
function purge_expired_accounts(PDO $pdo): void
{
    foreach ($pdo->query("SELECT id, email FROM users__lifter WHERE status = 'deletion' AND delete_after <= NOW()")->fetchAll() as $l) {
        remove_lifter($pdo, (int)$l['id']);
        log_activity(null, 'Account deleted after ' . DELETION_DAYS . ' days', $l['email']);
    }
}

function profile_data(array $l): array
{
    return [
        'profileDone' => (bool)$l['profile_done'], 'hasPhoto' => $l['photo'] !== '', 'photoVersion' => substr(md5($l['photo']), 0, 8),
        'sex' => $l['sex'], 'birthdate' => $l['birthdate'] ?? '', 'phone' => $l['phone'], 'city' => $l['city'], 'team' => $l['team'],
        'emergencyName' => $l['emergency_name'], 'emergencyPhone' => $l['emergency_phone'],
        'province' => $l['province'], 'barangay' => $l['barangay'], 'emergencyRelation' => $l['emergency_relation'],
        'zip' => $l['zip'],
        'idStatus' => $l['id_status'], 'idNote' => $l['id_note'], 'idFiles' => identity_files((int)$l['id']),
        'historyDone' => (bool)$l['history_done'], 'pastMeets' => past_meets((int)$l['id']), 'declaredAt' => $l['declared_at'] ?? '', 'pastTotal' => (int)$l['past_total'],
    ];
}

/* ---------- Strict checks for typed details ---------- */
/** What a new password is still missing, or '' when it is strong enough. Same rules as the browser. */
function password_problem(string $pw): string
{
    $rules = ['/.{8,}/su' => 'at least 8 characters', '/\p{Lu}/u' => 'an uppercase letter', '/\p{Ll}/u' => 'a lowercase letter',
              '/\d/' => 'a number', '/[^\p{L}\p{N}\s]/u' => 'a special character'];
    $need = [];
    foreach ($rules as $rule => $what) if (!preg_match($rule, $pw)) $need[] = $what;
    return $need ? 'Password still needs ' . implode(', ', $need) . '.' : '';
}
function places(): array
{
    return json_decode((string)file_get_contents(PLACES_FILE), true) ?: ['provinces' => [], 'cities' => [], 'zips' => []];
}
/** The barangays of a city, or [] when none are listed. Pass only a province that is in places(). */
function barangays(string $province, string $city): array
{
    $file = BARANGAY_DIR . '/' . trim((string)preg_replace('/[^a-z0-9]+/', '-', strtolower($province)), '-') . '.json';
    $list = is_file($file) ? json_decode((string)file_get_contents($file), true) : [];
    return $list[$city] ?? [];
}
/** The ZIP codes listed for a city, or [] when none are known. */
function zip_codes(array $places, string $province, string $city): array
{
    $known = $places['zips'][$province][$city] ?? [];
    return is_array($known) ? array_column($known, 0) : [(string)$known];
}
/** Letters (including ñ and accents), spaces, dots, apostrophes and hyphens; no keyboard mashing. */
function valid_name(string $s): bool
{
    return mb_strlen($s) >= 2 && mb_strlen($s) <= 80 && preg_match("/^\p{L}[\p{L} .'\-]*$/u", $s) === 1 && !preg_match('/(.)\1{3,}/u', $s);
}
/** Place, team and barangay names may also hold numbers and brackets. */
function valid_label(string $s): bool
{
    return mb_strlen($s) >= 2 && mb_strlen($s) <= 100 && preg_match("/^[\p{L}\p{N}][\p{L}\p{N} .,'&()\-]*$/u", $s) === 1 && !preg_match('/(.)\1{3,}/u', $s);
}
/** Philippine mobile number: exactly 11 digits, 09XXXXXXXXX. */
function valid_mobile(string $s): bool
{
    return preg_match('/^09\d{9}\z/', $s) === 1 && !preg_match('/(\d)\1{7,}/', $s);
}

/* ---------- Data for the front-end ---------- */
/** Published results with total, GL points and placing. Drafts too for the admin, or for an organizer's own events. */
function results_list(bool $includeDrafts, bool $withIds = false, ?int $organizerId = null): array
{
    $sql = "SELECT s.*, r.event_id, r.lifter_id, r.sex, r.equipment, r.category, r.age_division, u.name AS lifter_name
            FROM results s JOIN registrations r ON r.id = s.registration_id JOIN users__lifter u ON u.id = r.lifter_id
            JOIN events e ON e.id = r.event_id
            WHERE r.status = 'Approved'" . ($includeDrafts ? '' : ' AND (s.published = 1' . ($organizerId ? ' OR e.organizer_id = ' . $organizerId : '') . ')');
    $rows = [];
    foreach (db()->query($sql)->fetchAll() as $x) {
        $complete = $x['squat'] > 0 && $x['bench'] > 0 && $x['deadlift'] > 0;
        $total = $complete ? (float)$x['squat'] + (float)$x['bench'] + (float)$x['deadlift'] : 0.0;
        $rows[] = [
            'regId' => (string)$x['registration_id'], 'eventId' => (string)$x['event_id'], 'userId' => (string)$x['lifter_id'],
            'name' => $x['lifter_name'], 'sex' => $x['sex'], 'equipment' => $x['equipment'], 'category' => $x['category'],
            'ageDivision' => $x['age_division'], 'bodyweight' => (float)$x['bodyweight'], 'weightClass' => $x['weight_class'],
            'squat' => (float)$x['squat'], 'bench' => (float)$x['bench'], 'deadlift' => (float)$x['deadlift'],
            'total' => $total, 'gl' => gl_points($total, (float)$x['bodyweight'], $x['sex'], $x['equipment']),
            'dots' => dots_points($total, (float)$x['bodyweight'], $x['sex']),
            'published' => (bool)$x['published'], 'place' => 0,
        ];
    }
    // Placing: within event and equipment, the competition division (sex, age, weight class), then the category.
    // Equal totals: lighter lifter first.
    $order = fn($r) => [$r['eventId'], $r['sex'], $r['equipment'], array_search($r['ageDivision'], AGE_ORDER, true),
        (float)$r['weightClass'], $r['weightClass'], array_search($r['category'], LEVELS, true), $r['category'], -$r['total'], $r['bodyweight']];
    usort($rows, fn($a, $b) => $order($a) <=> $order($b));
    $group = '';
    $n = 0;
    foreach ($rows as &$row) {
        $g = implode('|', [$row['eventId'], $row['sex'], $row['equipment'], $row['ageDivision'], $row['weightClass'], $row['category']]);
        if ($g !== $group) {
            $group = $g;
            $n = 0;
        }
        if ($row['total'] > 0) {
            $row['place'] = ++$n;
        }
    }
    unset($row);
    if (!$includeDrafts && !$withIds) {
        foreach ($rows as &$row) {
            unset($row['userId'], $row['regId']);
        }
        unset($row);
    }
    return $rows;
}

/** One lifter as the admin (or the organizer of their event) sees them. */
function lifter_row(PDO $pdo, array $u): array
{
    // No name until the profile is filled in: the email stands in for it.
    return ['id' => (string)$u['id'], 'name' => $u['name'] ?: $u['email'], 'email' => $u['email'], 'createdAt' => $u['created_at'],
        'standing' => lifter_standing($pdo, (int)$u['id']), 'meetsCompeted' => meets_competed($pdo, (int)$u['id']),
        'status' => $u['status'], 'daysLeft' => days_left($u['delete_after']), 'closedAt' => $u['closed_at'] ?? '', 'closeReason' => $u['close_reason'],
        'medical' => medical_data((int)$u['id'])] + profile_data($u);
}

function bootstrap(): array
{
    $pdo  = db();
    $user = current_user();
    $role = $user['role'] ?? '';
    $isAdmin = $role === 'admin';
    $isOrganizer = $role === 'organizer';
    $me = $user ? (int)$user['id'] : 0;
    $str  = fn($v) => (string)$v;
    $rows_for = function (string $sql, array $params = []) use ($pdo): array {
        $st = $pdo->prepare($sql);
        $st->execute($params);
        return $st->fetchAll();
    };

    $events = array_map(fn($e) => [
        'id' => $str($e['id']), 'name' => $e['name'], 'place' => $e['place'], 'date' => $e['date'],
        'capacity' => (int)$e['capacity'], 'fee' => (int)$e['fee'], 'taken' => (int)$e['taken'], 'entries' => (int)$e['entries'], 'photo' => $e['photo'],
        'regStart' => $e['reg_start'] ?? '', 'regEnd' => $e['reg_end'] ?? '', 'category' => $e['only_category'], 'division' => $e['only_division'],
        'maleSlots' => $e['male_slots'] === null ? null : (int)$e['male_slots'], 'femaleSlots' => $e['female_slots'] === null ? null : (int)$e['female_slots'],
        'maleTaken' => (int)$e['male_taken'], 'femaleTaken' => (int)$e['female_taken'],
        'organizerId' => $str($e['organizer_id'] ?? ''), 'organizer' => $str($e['organizer_name'] ?? ''), 'province' => $e['province'], 'city' => $e['city'],
        'cancelled' => $e['cancelled_at'] !== null, 'cancelReason' => $e['cancel_reason'],
    ], $pdo->query("SELECT e.*, o.name AS organizer_name,
                      (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id AND r.sex = 'Male' AND r.status NOT IN ('Rejected','Cancelled')) AS male_taken,
                      (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id AND r.sex = 'Female' AND r.status NOT IN ('Rejected','Cancelled')) AS female_taken,
                      (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id AND r.status NOT IN ('Rejected','Cancelled')) AS taken,
                      (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id) AS entries
                    FROM events e LEFT JOIN users__organizer o ON o.id = e.organizer_id WHERE e.deleted_at IS NULL ORDER BY e.date ASC, e.id ASC")->fetchAll());

    $news = array_map(fn($n) => [
        'id' => $str($n['id']), 'tag' => $n['tag'], 'title' => $n['title'], 'body' => $n['body'], 'date' => $n['date'], 'photo' => $n['photo'],
    ], $pdo->query('SELECT * FROM news WHERE deleted_at IS NULL ORDER BY `date` DESC, id DESC')->fetchAll());

    $champions = array_map(fn($c) => [
        'id' => $str($c['id']), 'name' => $c['name'], 'meet' => $c['meet'], 'year' => $c['year'],
        'category' => $c['category'], 'total' => $c['total'], 'note' => $c['note'], 'photo' => $c['photo'],
    ], $pdo->query('SELECT * FROM champions WHERE deleted_at IS NULL ORDER BY `year` DESC, id DESC')->fetchAll());

    $allSettings = all_settings();
    $keys = PUBLIC_SETTINGS;
    $settings = [];
    foreach ($keys as $k) {
        $settings[$k] = $allSettings[$k] ?? '';
    }
    $settings['champions_photo'] = $allSettings['champions_photo'] ?? ''; // set only through the photo upload

    // Which entries a person may see: all (admin), their events' (organizer) or their own (lifter).
    $scope = $isAdmin ? ['1 = 1', []] : ($isOrganizer ? ['r.event_id IN (SELECT id FROM events WHERE organizer_id = ?)', [$me]] : ['r.lifter_id = ?', [$me]]);

    $registrations = [];
    $users = [];
    $logs = [];
    $transactions = [];
    if ($user) {
        $rows = $rows_for("SELECT r.*, u.name AS lifter_name, u.email AS lifter_email FROM registrations r JOIN users__lifter u ON u.id = r.lifter_id WHERE {$scope[0]} ORDER BY r.id ASC", $scope[1]);
        $files = $rows_for("SELECT v.id, v.registration_id, v.label, v.original_name FROM evidence v JOIN registrations r ON r.id = v.registration_id WHERE {$scope[0]} ORDER BY v.id ASC", $scope[1]);
        $evidence = [];
        foreach ($files as $f) {
            $evidence[$f['registration_id']][] = ['id' => $str($f['id']), 'label' => $f['label'], 'name' => $f['original_name']];
        }
        $history = $rows_for("SELECT p.*, e.name AS event_name FROM payment_transactions p LEFT JOIN registrations r ON r.id = p.registration_id LEFT JOIN events e ON e.id = p.event_id
                              WHERE " . ($isAdmin ? '1 = 1' : $scope[0]) . ' ORDER BY p.id DESC LIMIT 300', $isAdmin ? [] : $scope[1]);
        $lastKind = [];
        foreach ($history as $p) {
            $lastKind[$p['registration_id']] ??= $p['kind'];
            $transactions[] = ['id' => $str($p['id']), 'regId' => $str($p['registration_id'] ?? ''), 'kind' => $p['kind'], 'amount' => (int)$p['amount'], 'method' => $p['method'],
                'reference' => $p['reference'], 'lifter' => $p['lifter_name'], 'event' => (string)$p['event_name'], 'by' => $p['recorded_by'], 'at' => $p['created_at']];
        }
        foreach ($rows as $r) {
            $registrations[] = [
                'id' => $str($r['id']), 'eventId' => $str($r['event_id']), 'userId' => $str($r['lifter_id']),
                'name' => $r['lifter_name'], 'email' => $r['lifter_email'],
                'sex' => $r['sex'], 'birthdate' => $r['birthdate'] ?? '', 'ageDivision' => $r['age_division'],
                'weight' => (float)$r['weight'], 'weightClass' => $r['weight_class'], 'equipment' => $r['equipment'],
                'experience' => (int)$r['experience'], 'category' => $r['category'], 'fee' => (int)$r['fee'],
                'paymentMethod' => $r['payment_method'], 'paymentReference' => $r['payment_reference'],
                'paymentVerified' => (bool)$r['payment_verified'], 'paymentVerifiedAt' => $r['payment_verified_at'] ?? '',
                'payCode' => $r['pay_code'], 'paidVia' => $r['paid_via'],
                'refunded' => ($lastKind[$r['id']] ?? '') === 'refund', 'onlineStarted' => $r['pay_token'] !== '' && !str_starts_with($r['pay_token'], 'demo:') && !$r['payment_verified'],
                'emergencyName' => $r['emergency_name'], 'emergencyPhone' => $r['emergency_phone'],
                'status' => $r['status'], 'note' => $r['note'], 'createdAt' => $r['created_at'],
                'requested' => json_decode($r['requested'], true) ?: [0, 1, 2],
                'evidence' => $evidence[$r['id']] ?? [],
            ];
        }
    }
    if ($isAdmin) {
        foreach ($pdo->query('SELECT * FROM users__lifter WHERE deleted_at IS NULL ORDER BY name ASC, id ASC')->fetchAll() as $u) {
            $users[] = lifter_row($pdo, $u) + ['documents' => document_reports($pdo, $u)];
        }
        foreach ($pdo->query('SELECT actor_name, action, details, created_at FROM activity_logs ORDER BY id DESC LIMIT 200')->fetchAll() as $l) {
            $logs[] = ['actor' => $l['actor_name'], 'action' => $l['action'], 'details' => $l['details'], 'at' => $l['created_at']];
        }
    } elseif ($isOrganizer) {
        // Only the lifters entered in their events, and never their ID files or photo.
        $entrants = $rows_for('SELECT * FROM users__lifter WHERE id IN (SELECT r.lifter_id FROM registrations r JOIN events e ON e.id = r.event_id WHERE e.organizer_id = ?) ORDER BY name ASC, id ASC', [$me]);
        foreach ($entrants as $u) {
            $users[] = array_merge(lifter_row($pdo, $u), ['idFiles' => [], 'hasPhoto' => false, 'idNote' => '', 'closeReason' => '']);
        }
    }

    $archive = [];
    if ($isAdmin) {
        foreach ($pdo->query('SELECT * FROM archive ORDER BY id DESC LIMIT 200')->fetchAll() as $x) {
            $kept = json_decode($x['data'], true) ?: [];
            $records = $kept['records'] ?? [];
            foreach ($records as $part => $rows) { // password fingerprints stay on the server
                foreach ($rows as $i => $row) unset($records[$part][$i]['password_hash'], $records[$part][$i]['pay_token']);
            }
            $archive[] = ['id' => (string)$x['id'], 'kind' => $x['kind'], 'name' => $x['name'], 'by' => $x['removed_by'], 'at' => $x['removed_at'],
                'folder' => $x['folder'], 'files' => $kept['files'] ?? [], 'records' => (object)$records];
        }
    }

    $results = results_list($isAdmin, $isOrganizer, $isOrganizer ? $me : null);
    $myResults = [];
    if ($role === 'lifter') {
        foreach (results_list(false, true) as $x) {
            if ($x['userId'] === (string)$me) {
                $myResults[] = $x;
            }
        }
    }

    $own = [];
    if ($user) {
        $own = ['id' => (string)$me, 'role' => $role, 'name' => $user['name'], 'email' => $user['email']];
        if ($role === 'lifter') $own += profile_data($user) + ['standing' => lifter_standing($pdo, $me), 'medical' => medical_data($me)];
        if ($isOrganizer) $own['level'] = (int)$user['level'];
    }

    return [
        'user'  => $user ? $own : null,
        'levels' => LEVEL_GL,
        'meets' => $user ? known_meets($pdo) : [],
        'csrf'  => $_SESSION['csrf'],
        'today' => date('Y-m-d'),
        'places' => places(),
        'notifications' => notifications_for($user),
        'events' => $events, 'news' => $news, 'champions' => $champions, 'settings' => $settings,
        'registrations' => $registrations, 'users' => $users, 'results' => $results, 'myResults' => $myResults, 'archive' => $archive,
        'pastResults' => array_map(fn($p) => [
            'id' => $str($p['id']), 'meet' => $p['meet'], 'place' => $p['place'], 'date' => $p['date'], 'lifter' => $p['lifter'], 'division' => $p['division'],
            'squat' => (float)$p['squat'], 'bench' => (float)$p['bench'], 'deadlift' => (float)$p['deadlift'], 'total' => (float)$p['total'], 'note' => $p['note'], 'photo' => $p['photo'],
        ], $pdo->query('SELECT * FROM past_results WHERE deleted_at IS NULL ORDER BY `date` DESC, meet ASC, id ASC')->fetchAll()), 'logs' => $logs,
        'stats' => [
            'lifters' => (int)$pdo->query('SELECT COUNT(*) FROM users__lifter WHERE deleted_at IS NULL')->fetchColumn(),
            'entries' => (int)$pdo->query("SELECT COUNT(*) FROM registrations WHERE status NOT IN ('Rejected','Cancelled')")->fetchColumn(),
        ],
        'requests' => requests_for($pdo, $user),
        'transactions' => $transactions,
        'announcements' => announcements_for($pdo, $user),
        'removed' => $isAdmin ? removed_records($pdo) : [],
        'organizers' => $isAdmin ? array_map(fn($o) => ['id' => (string)$o['id'], 'name' => $o['name'], 'email' => $o['email'], 'level' => (int)$o['level'], 'status' => $o['status'],
            'events' => (int)$o['events'], 'createdAt' => $o['created_at']], $pdo->query('SELECT o.*, (SELECT COUNT(*) FROM events e WHERE e.organizer_id = o.id AND e.deleted_at IS NULL) AS events FROM users__organizer o ORDER BY o.name')->fetchAll()) : [],
        'healthQuestions' => HEALTH_QUESTIONS,
        'online' => ['ready' => paymongo_ready(), 'test' => str_starts_with(paymongo_key(), 'sk_test_'), 'practice' => practice_payments()],
        'ocr' => ocr_available(),
    ];
}
