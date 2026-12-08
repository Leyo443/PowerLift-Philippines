<?php
declare(strict_types=1);

require __DIR__ . '/lib.php';
require __DIR__ . '/api_features.php'; // approvals, organizers, restoring, health forms, announcements, OCR, online payment
security_headers();

function respond(array $data, int $code = 200): never
{
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}
function fail(string $message, int $code = 400): never
{
    // Undo anything half-done before reporting the problem.
    global $pdo;
    if ($pdo instanceof PDO && $pdo->inTransaction()) $pdo->rollBack();
    respond(['error' => $message], $code);
}
function require_login(): array
{
    $u = current_user();
    if (!$u) fail('Please sign in first.', 401);
    return $u;
}
function require_role(string $role): array
{
    $u = require_login();
    if ($u['role'] !== $role) fail('You do not have permission to do that.', 403);
    return $u;
}
/** The admin or an organizer with at least this access level (1 staff, 2 manager). */
function require_staff(int $level = 1): array
{
    $u = require_login();
    if (access_level($u) < $level) fail('You do not have permission to do that.', 403);
    return $u;
}
/** The admin, or the organizer this event is assigned to. */
function require_event(?array $ev, int $level = 1): array
{
    $u = require_staff($level);
    if (!$ev || $ev['deleted_at'] !== null) fail('Event not found.', 404);
    if (!manages_event($u, $ev['organizer_id'])) fail('That event is assigned to another organizer.', 403);
    return $u;
}
function event_row(int $id): ?array
{
    return one('SELECT * FROM events WHERE id = ?', [$id]);
}
/** Only a lifter with a checked ID, whose category still fits the entry, can be approved. */
function check_approval(PDO $pdo, array $r): void
{
    $l = one('SELECT id, id_status, sex, birthdate, status FROM users__lifter WHERE id = ?', [$r['lifter_id']]);
    if ($l['status'] === 'removed') fail('This lifter account was removed.');
    if ($l['id_status'] !== 'verified') fail('This lifter’s ID is not verified yet. The admin checks it on the Verification page.');
    if ($l['sex'] !== $r['sex'] || $l['birthdate'] !== $r['birthdate']) fail('The entry’s birthday or sex does not match the checked ID. Ask the lifter to edit and save the entry.');
    $meet = one('SELECT `date`, only_category, only_division FROM events WHERE id = ?', [$r['event_id']]);
    $level = lifter_category($pdo, (int)$l['id'], $meet['date']);
    if ($r['category'] !== $level) fail("The entry says {$r['category']}, but the record on file makes this lifter $level. Ask them to edit and save the entry.");
    require_fit($meet, $level, $r['age_division']);
}
function text(array $in, string $key, int $max = 200): string
{
    $v = isset($in[$key]) && is_scalar($in[$key]) ? trim((string)$in[$key]) : '';
    return mb_substr($v, 0, $max);
}
function run(string $sql, array $params = []): PDOStatement
{
    $st = db()->prepare($sql);
    $st->execute($params);
    return $st;
}
function one(string $sql, array $params = []): ?array
{
    return run($sql, $params)->fetch() ?: null;
}
function scalar(string $sql, array $params = []): mixed
{
    return run($sql, $params)->fetchColumn();
}
function new_password(array $in, string $key = 'password'): string
{
    $pw = (string)($in[$key] ?? '');
    if ($problem = password_problem($pw)) fail($problem);
    if ($pw !== (string)($in['confirm'] ?? '')) fail('The two passwords do not match.');
    return $pw;
}
/** Validates the fields shared by a new entry and an edited one. */
function entry_fields(array $in, string $meetDate): array
{
    $sex = text($in, 'sex', 6);
    $birthdate = text($in, 'birthdate', 10);
    $weight = round((float)($in['weight'] ?? 0), 2);
    $equipment = text($in, 'equipment', 20);
    $method = text($in, 'paymentMethod', 20);
    $emergencyName = text($in, 'emergencyName', 100);
    $emergencyPhone = text($in, 'emergencyPhone', 40);

    if (!in_array($sex, ['Male', 'Female'], true)) fail('Choose Male or Female (used for the weight class).');
    if (!valid_date($birthdate) || $birthdate > date('Y-m-d')) fail('Enter your birthdate.');
    $division = age_division($birthdate, $meetDate);
    if ($division === null) fail('Lifters must turn at least 14 in the year of the meet. Check the birthdate.');
    if (!($weight >= 25 && $weight <= 350)) fail('Enter a bodyweight between 25 and 350 kg.');
    if (!in_array($equipment, ['Raw', 'Equipped'], true)) fail('Choose Raw or Equipped.');
    if ($method !== PAYMENT_METHOD) fail('Payment is at the venue only.');
    if (!valid_name($emergencyName)) fail('Enter your emergency contact’s real name.');
    if (!valid_mobile($emergencyPhone)) fail('Their mobile number must be 11 digits starting with 09.');

    return compact('sex', 'birthdate', 'division', 'weight', 'equipment', 'method', 'emergencyName', 'emergencyPhone');
}
function event_fields(array $in): array
{
    $name = text($in, 'name', 120);
    $place = text($in, 'place', 160);
    $date = text($in, 'date', 10);
    $capacity = (int)($in['capacity'] ?? 0);
    $fee = (int)($in['fee'] ?? -1);
    $male = text($in, 'maleSlots', 5);
    $female = text($in, 'femaleSlots', 5);
    if (($male === '') !== ($female === '')) fail('Fill both male and female slots, or neither.');
    $maleSlots = $male === '' ? null : (int)$male;
    $femaleSlots = $female === '' ? null : (int)$female;
    if ($maleSlots !== null) {
        if ($maleSlots < 0 || $femaleSlots < 0 || $maleSlots > 1000 || $femaleSlots > 1000) fail('Each group can have 0 to 1000 slots.');
        $capacity = $maleSlots + $femaleSlots;
    }
    if ($name === '' || $place === '' || !valid_date($date) || $date < '2000-01-01' || $date > '2100-12-31' || $capacity < 1 || $capacity > 2000 || $fee < 0 || $fee > 1000000) {
        fail('Fill in name, venue, date, slots (1 or more) and fee.');
    }
    $regStart = text($in, 'regStart', 10) ?: null;
    $regEnd = text($in, 'regEnd', 10) ?: null;
    foreach ([$regStart, $regEnd] as $day) {
        if ($day !== null && !valid_date($day)) fail('Check the registration dates.');
    }
    if ($regStart && $regEnd && $regStart > $regEnd) fail('Registration must open before it closes.');
    if (($regStart && $regStart > $date) || ($regEnd && $regEnd > $date)) fail('Registration cannot open or close after the meet date.');
    // One Category list: a performance level or an age group. Each kind is stored in its own column.
    $choice = text($in, 'category', 20);
    if ($choice !== '' && !in_array($choice, [...LEVELS, ...DIVISIONS], true)) fail('Choose a valid category.');
    $category = in_array($choice, LEVELS, true) ? $choice : '';
    $division = in_array($choice, DIVISIONS, true) ? $choice : '';
    // Where the venue is, so the nearest meets can be suggested.
    $province = text($in, 'province', 60);
    $city = text($in, 'city', 100);
    $places = places();
    if (!in_array($province, $places['provinces'], true)) fail('Choose the province of the venue.');
    $listed = $places['cities'][$province] ?? null;
    if ($listed !== null ? !in_array($city, $listed, true) : !valid_label($city)) fail('Choose the city or municipality of the venue.');
    return compact('name', 'place', 'date', 'capacity', 'fee', 'maleSlots', 'femaleSlots', 'regStart', 'regEnd', 'category', 'division', 'province', 'city');
}
/** The organizer an event belongs to: the admin chooses; an organizer's own events are theirs. */
function event_owner(array $u, array $in): ?int
{
    if ($u['role'] === 'organizer') return (int)$u['id'];
    $id = (int)($in['organizerId'] ?? 0);
    if (!$id) return null;
    if (!one("SELECT 1 FROM users__organizer WHERE id = ? AND status = 'active'", [$id])) fail('Choose an active organizer.');
    return $id;
}
/** A meet may be limited to one category: a performance level or an age group. Novices join Novice (or open) meets only. */
function require_fit(array $ev, string $category, string $division): void
{
    $only = $ev['only_category'] ?: $ev['only_division'];
    if (!fits_event($ev, $category, $division)) fail("Not qualified. This meet is for $only lifters only, and the category on record is $category.");
}
function fits_event(array $ev, string $category, string $division): bool
{
    $only = $ev['only_category'] ?: $ev['only_division'];
    if ($only === '') return true;
    return $ev['only_category'] !== '' ? $category === $only : age_group($division) === $only && $category !== 'Novice';
}
/** A notice about a new meet, only to the lifters who qualify for it. */
function notify_qualified(PDO $pdo, int $eventId, string $title, string $body): void
{
    $ev = one('SELECT * FROM events WHERE id = ?', [$eventId]);
    foreach (run("SELECT id, birthdate, sex FROM users__lifter WHERE status = 'active'")->fetchAll() as $l) {
        if ($ev['only_category'] !== '' || $ev['only_division'] !== '') {
            $division = $l['birthdate'] ? age_division($l['birthdate'], $ev['date']) : null;
            if ($division === null || !fits_event($ev, lifter_category($pdo, (int)$l['id'], $ev['date']), $division)) continue;
        }
        if (($l['sex'] === 'Male' && $ev['male_slots'] !== null && (int)$ev['male_slots'] === 0) || ($l['sex'] === 'Female' && $ev['female_slots'] !== null && (int)$ev['female_slots'] === 0)) continue;
        notify('lifter', (int)$l['id'], $title, $body, 'events', "event:$eventId");
    }
}
function active_count(int $eventId, string $sex = '', int $excludeId = 0): int
{
    return (int)scalar("SELECT COUNT(*) FROM registrations WHERE event_id = ? AND status NOT IN ('Rejected','Cancelled') AND (? = '' OR sex = ?) AND id != ?",
        [$eventId, $sex, $sex, $excludeId]);
}
/** Stops when the meet, or the slots for this sex, are already full. Call with the meet row locked. */
function require_slot(array $ev, string $sex, int $excludeId = 0): void
{
    $limit = $sex === 'Female' ? $ev['female_slots'] : $ev['male_slots'];
    if ($limit !== null && (int)$limit === 0) fail('This meet is for ' . ($sex === 'Female' ? 'male' : 'female') . ' lifters only.');
    if (active_count((int)$ev['id'], '', $excludeId) >= (int)$ev['capacity']) fail('Registration closed. All slots for this meet are taken.');
    if ($limit !== null && active_count((int)$ev['id'], $sex, $excludeId) >= (int)$limit) {
        fail('All ' . strtolower($sex) . ' slots for this meet are taken.');
    }
}
/** The signed-in lifter's entry, only while it can still be changed. */
function own_open_entry(array $user, int $id): array
{
    $r = one('SELECT r.*, e.date AS meet_date, e.name AS meet_name FROM registrations r JOIN events e ON e.id = r.event_id WHERE r.id = ? AND r.lifter_id = ?', [$id, $user['id']]);
    if (!$r) fail('Registration not found.', 404);
    if (is_past($r['meet_date'])) fail('This meet is already over.');
    return $r;
}
function entry_label(int $id): array
{
    $r = one('SELECT r.*, u.name AS lifter_name, e.name AS meet_name FROM registrations r JOIN users__lifter u ON u.id = r.lifter_id JOIN events e ON e.id = r.event_id WHERE r.id = ?', [$id]);
    if (!$r) fail('Registration not found.', 404);
    return $r;
}
/** Streams a private upload. Check who is asking before calling this. */
function send_private_file(array $f): void
{
    $path = EVIDENCE_DIR . '/' . basename($f['stored_name']);
    if (!is_file($path)) fail('File not found.', 404);
    header('Content-Type: ' . $f['mime']);
    header('Content-Length: ' . filesize($path));
    header("Content-Disposition: inline; filename*=UTF-8''" . rawurlencode($f['original_name']));
    header('Cache-Control: private, no-store');
    // Chrome's PDF viewer cannot run inside a sandbox policy, so PDFs rely on nosniff and their content type.
    if ($f['mime'] === 'application/pdf') {
        header_remove('Content-Security-Policy');
    } else {
        header("Content-Security-Policy: sandbox; default-src 'none'; img-src 'self' data:");
    }
    readfile($path);
    exit;
}
/** Saves a private profile photo and returns its file name ('' when none was chosen). */
function save_avatar(?array $f): string
{
    if (!$f || $f['error'] === UPLOAD_ERR_NO_FILE) return '';
    if ($f['error'] !== UPLOAD_ERR_OK || $f['size'] > 3 * 1024 * 1024) fail('The photo must be under 3 MB.');
    $type = sniff_type($f['tmp_name']);
    if (!$type || $type[0] === 'application/pdf') fail('The photo must be a JPG, PNG or WEBP image.');
    $name = bin2hex(random_bytes(16)) . '.' . $type[1];
    if (!move_uploaded_file($f['tmp_name'], AVATAR_DIR . '/' . $name)) fail('Could not save the photo.', 500);
    return $name;
}
/** Saves an uploaded public photo and returns its path ('' when none was chosen). */
function save_photo(?array $f, string $folder): string
{
    if (!$f || $f['error'] === UPLOAD_ERR_NO_FILE) return '';
    if ($f['error'] !== UPLOAD_ERR_OK || $f['size'] > 3 * 1024 * 1024) fail('The photo must be under 3 MB.');
    $type = sniff_type($f['tmp_name']);
    if (!$type || $type[0] === 'application/pdf') fail('The photo must be a JPG, PNG or WEBP image.');
    $stored = bin2hex(random_bytes(12)) . '.' . $type[1];
    if (!move_uploaded_file($f['tmp_name'], UPLOAD_DIR . "/$folder/$stored")) fail('Could not save the photo.', 500);
    return "uploads/$folder/$stored";
}
/** Removes a photo this app saved; anything else is left alone. */
function delete_photo(string $path): void
{
    if (preg_match('#^uploads/(champions|events|news|results)/([a-f0-9]+\.(?:jpg|png|webp))$#', $path, $m)) {
        @unlink(UPLOAD_DIR . "/{$m[1]}/{$m[2]}");
    }
}
/** The photo a record should have after an edit: a new upload, none (removed) or the old one. */
function next_photo(array $in, string $folder, string $old): string
{
    $new = save_photo($_FILES['photo'] ?? null, $folder);
    if ($old !== '' && ($new !== '' || !empty($in['removePhoto']))) { // the old photo is kept in the archive
        archive_removed($new !== '' ? 'replaced photo' : 'removed photo', $old, current_user()['name'] ?? 'Admin', [], [upload_file($old)]);
    }
    if ($new !== '') return $new;
    return empty($in['removePhoto']) ? $old : '';
}
/** Emails a one-time link. A new one replaces the earlier one, with a short wait between sends. */
function send_link(string $purpose, string $email, ?int $lifterId, string $name = ''): void
{
    run('DELETE FROM email_links WHERE expires_at < NOW()');
    $ago = scalar('SELECT TIMESTAMPDIFF(SECOND, MAX(created_at), NOW()) FROM email_links WHERE email = ? AND purpose = ?', [$email, $purpose]);
    if ($ago !== null && (int)$ago < 60) fail('A link was just sent. Check your email, or try again in a minute.', 429);
    // One visitor cannot flood inboxes: 10 links an hour.
    $ident = hash('sha256', 'mail|' . ($_SERVER['REMOTE_ADDR'] ?? ''));
    if ((int)scalar('SELECT COUNT(*) FROM login_attempts WHERE ident = ? AND created_at > NOW() - INTERVAL 1 HOUR', [$ident]) >= 10) {
        fail('Too many links were requested. Please try again later.', 429);
    }
    run('INSERT INTO login_attempts(ident) VALUES(?)', [$ident]);

    $token = bin2hex(random_bytes(32));
    $link = rtrim(APP_URL, '/') . '/#/' . ($purpose === 'register' ? 'register' : 'change') . '/' . $token;
    [$subject, $what] = [
        'register' => ['Verify your email address', 'verify your email and create your Powerlift Philippines password'],
        'password' => ['Change your password', 'set a new password for your Powerlift Philippines account'],
        'email' => ['Change your email', 'change the email of your Powerlift Philippines account'],
    ][$purpose];
    $body = ($name === '' ? 'Hello,' : "Hello $name,") . "\n\nOpen this link to $what:\n$link\n\nOpen it within " . LINK_MINUTES
        . " minutes. It can be used only once. If you did not ask for it, ignore this email.\n\nPowerlift Philippines";
    try {
        send_email($email, $subject, $body);
    } catch (RuntimeException $e) {
        error_log('Powerlift email error: ' . $e->getMessage());
        fail('The email could not be sent. Please try again later.', 502);
    }
    run('DELETE FROM email_links WHERE email = ? AND purpose = ?', [$email, $purpose]);
    run('INSERT INTO email_links(purpose,email,lifter_id,token_hash,expires_at) VALUES(?,?,?,?,NOW() + INTERVAL ' . LINK_MINUTES . ' MINUTE)',
        [$purpose, $email, $lifterId, hash('sha256', $token)]);
}
/** The unexpired link behind a token, or stops with a message. */
function link_for(string $token, array $purposes): array
{
    $row = preg_match('/^[a-f0-9]{64}\z/', $token) ? one('SELECT * FROM email_links WHERE token_hash = ? AND expires_at > NOW()', [hash('sha256', $token)]) : null;
    if (!$row || !in_array($row['purpose'], $purposes, true)) fail('This link has expired or was already used. Ask for a new one.', 410);
    return $row;
}

function sql_dump(PDO $pdo): string
{
    $out = "-- Powerlift Philippines backup " . date('Y-m-d H:i') . "\n-- Import into an EMPTY database. Evidence files and photos are not included.\nSET NAMES utf8mb4;\nSET FOREIGN_KEY_CHECKS=0;\n\n";
    foreach ($pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN) as $table) {
        $create = $pdo->query("SHOW CREATE TABLE `$table`")->fetch(PDO::FETCH_NUM)[1];
        $out .= $create . ";\n";
        $temporary = in_array($table, ['login_attempts', 'email_links'], true); // the table, not its short-lived rows
        foreach ($temporary ? [] : $pdo->query("SELECT * FROM `$table`")->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $values = array_map(fn($v) => $v === null ? 'NULL' : $pdo->quote((string)$v), array_values($row));
            $out .= "INSERT INTO `$table` (`" . implode('`,`', array_keys($row)) . '`) VALUES (' . implode(',', $values) . ");\n";
        }
        $out .= "\n";
    }
    return $out . "SET FOREIGN_KEY_CHECKS=1;\n";
}

$action = $_GET['action'] ?? '';
$method = $_SERVER['REQUEST_METHOD'];

/* ---------- Private evidence download (owner or admin only) ---------- */
if ($action === 'evidence' && $method === 'GET') {
    $u = require_login();
    $f = one('SELECT e.*, r.lifter_id, ev.organizer_id FROM evidence e JOIN registrations r ON r.id = e.registration_id JOIN events ev ON ev.id = r.event_id WHERE e.id = ?', [(int)($_GET['id'] ?? 0)]);
    $own = $f && $u['role'] === 'lifter' && (int)$f['lifter_id'] === (int)$u['id'];
    if (!$f || (!$own && !manages_event($u, $f['organizer_id']))) fail('File not found.', 404);
    send_private_file($f);
}

/* ---------- Proof of identity (the lifter or an admin) ---------- */
if ($action === 'identity' && $method === 'GET') {
    $u = require_login();
    $f = one('SELECT * FROM identity_files WHERE id = ?', [(int)($_GET['id'] ?? 0)]);
    if (!$f || ($u['role'] !== 'admin' && !($u['role'] === 'lifter' && (int)$f['lifter_id'] === (int)$u['id']))) fail('File not found.', 404);
    send_private_file($f);
}

/* ---------- A file kept in the archive (admin only) ---------- */
if ($action === 'archive_file' && $method === 'GET') {
    require_role('admin');
    $x = one('SELECT folder, data FROM archive WHERE id = ?', [(int)($_GET['id'] ?? 0)]);
    $name = $x ? basename((string)((json_decode($x['data'], true)['files'] ?? [])[(int)($_GET['n'] ?? -1)] ?? '')) : '';
    $path = $name === '' ? '' : ARCHIVE_DIR . '/' . basename($x['folder']) . '/' . $name;
    $type = $path !== '' && is_file($path) ? sniff_type($path) : null;
    if (!$type) fail('File not found.', 404);
    header('Content-Type: ' . $type[0]);
    header('Content-Length: ' . filesize($path));
    header('Content-Disposition: inline; filename="' . $name . '"');
    header('Cache-Control: private, no-store');
    if ($type[0] === 'application/pdf') header_remove('Content-Security-Policy');
    else header("Content-Security-Policy: sandbox; default-src 'none'; img-src 'self' data:");
    readfile($path);
    exit;
}

/* ---------- Private profile photo (the lifter or an admin) ---------- */
if ($action === 'avatar' && $method === 'GET') {
    $u = require_login();
    $id = (int)($_GET['id'] ?? 0);
    if ($u['role'] !== 'admin' && !($u['role'] === 'lifter' && $id === (int)$u['id'])) fail('File not found.', 404);
    $photo = (string)scalar('SELECT photo FROM users__lifter WHERE id = ?', [$id]);
    $path = AVATAR_DIR . '/' . basename($photo);
    $type = $photo !== '' && is_file($path) ? sniff_type($path) : null;
    if (!$type) fail('File not found.', 404);
    header('Content-Type: ' . $type[0]);
    header('Content-Length: ' . filesize($path));
    header('Cache-Control: private, max-age=600');
    header("Content-Security-Policy: sandbox; default-src 'none'; img-src 'self' data:");
    readfile($path);
    exit;
}


/* ---------- Practice wallet page: what it shows (the link itself is the permission) ---------- */
if ($action === 'wallet_info' && $method === 'GET') {
    respond(wallet_info((string)($_GET['t'] ?? '')));
}

if ($action === 'notifications' && $method === 'GET') {
    respond(['notifications' => notifications_for(require_login())]);
}

if ($action === 'bootstrap' && $method === 'GET') {
    respond(bootstrap());
}

if ($method !== 'POST') fail('Method not allowed.', 405);

/* ---------- CSRF check for every write ---------- */
if (!hash_equals($_SESSION['csrf'], $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '')) {
    fail('Your session expired. Please refresh the page.', 403);
}

$in = $_POST;
if (stripos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== false) {
    $decoded = json_decode((string)file_get_contents('php://input'), true);
    $in = is_array($decoded) ? $decoded : [];
}
$pdo = db();

try {
    switch ($action) {

    /* ---------- Accounts ---------- */
    case 'request_register': { // step 1: only the email; it gets a verification link
        $email = strtolower(text($in, 'email', 120));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) fail('Enter a valid email address.');
        if (find_account($email)) fail('An account with this email already exists. Sign in instead.');
        send_link('register', $email, null);
        respond(['ok' => true, 'saved' => !mail_ready(), 'minutes' => LINK_MINUTES]);
    }

    case 'check_link': { // what an emailed link is for
        $row = link_for(text($in, 'token', 64), ['register', 'password', 'email']);
        // Opened in time: leave time to fill in the form. Counted from when it was sent, so reopening adds nothing.
        run('UPDATE email_links SET expires_at = GREATEST(expires_at, created_at + INTERVAL ' . (LINK_MINUTES + FORM_MINUTES) . ' MINUTE) WHERE id = ?', [$row['id']]);
        respond(['purpose' => $row['purpose'], 'email' => $row['email']]);
    }

    case 'register': { // step 2: opened from the link, so the email is verified; now the password
        $link = link_for(text($in, 'token', 64), ['register']);
        $email = $link['email'];
        $pw = new_password($in);
        if (empty($in['consent'])) fail('Please read and accept the privacy notice.');
        if (find_account($email)) fail('An account with this email already exists. Sign in instead.');
        // No name yet: it is filled in with the rest of the profile after signing in. Not signed in here.
        run("INSERT INTO users__lifter(name,email,password_hash) VALUES('',?,?)", [$email, password_hash($pw, PASSWORD_DEFAULT)]);
        $id = (int)$pdo->lastInsertId();
        run('DELETE FROM email_links WHERE email = ?', [$email]);
        log_activity(['role' => 'lifter', 'id' => $id, 'name' => $email], 'Account created', $email);
        notify_admin('New lifter account', "$email created an account.", 'admin/lifters', "lifter:$id");
        respond(['ok' => true]);
    }

    case 'login': {
        $email = strtolower(text($in, 'email', 120));
        $pw = (string)($in['password'] ?? '');
        if ($email === '' || $pw === '') fail('Enter your email and password.');
        // After 5 wrong passwords for the same email and address, wait 30 seconds, then 5 fresh tries.
        $ident = hash('sha256', $email . '|' . ($_SERVER['REMOTE_ADDR'] ?? ''));
        run('DELETE FROM login_attempts WHERE created_at < NOW() - INTERVAL 1 DAY');
        $wrong = one('SELECT COUNT(*) AS n, TIMESTAMPDIFF(SECOND, MAX(created_at), NOW()) AS ago FROM login_attempts WHERE ident = ? AND created_at > NOW() - INTERVAL 15 MINUTE', [$ident]);
        if ((int)$wrong['n'] >= 5) {
            $left = 30 - (int)$wrong['ago'];
            if ($left > 0) fail("Too many wrong attempts. Please try again in $left seconds.", 429);
            run('DELETE FROM login_attempts WHERE ident = ?', [$ident]); // the wait is over
        }
        $u = find_account($email);
        if (!$u || !password_verify($pw, $u['password_hash'])) {
            run('INSERT INTO login_attempts(ident) VALUES(?)', [$ident]);
            usleep(400000);
            fail('Incorrect email or password.', 401);
        }
        run('DELETE FROM login_attempts WHERE ident = ?', [$ident]);
        if (($u['status'] ?? 'active') === 'removed') fail('This account was removed. Contact the organizer.', 403);
        if ($u['role'] === 'organizer' && $u['status'] !== 'active') fail('This organizer account is turned off. Contact the admin.', 403);
        if (($u['status'] ?? 'active') === 'deletion') { // waiting to be deleted: ask before keeping it
            session_regenerate_id(true);
            unset($_SESSION['uid'], $_SESSION['pw']);
            $_SESSION['restore'] = ['id' => (int)$u['id'], 'pw' => password_fingerprint($u['password_hash'], $u['email'])];
            respond(['restore' => ['status' => $u['status'], 'days' => days_left($u['delete_after']), 'name' => $u['name']]]);
        }
        $reactivated = ($u['status'] ?? 'active') === 'deactivated'; // signing in turns it back on
        if ($reactivated) {
            run("UPDATE users__lifter SET status = 'active', closed_at = NULL, close_reason = '' WHERE id = ?", [$u['id']]);
            log_activity($u, 'Account reactivated', $u['email']);
        }
        sign_in($u['role'], (int)$u['id'], $u['password_hash'], $u['email']);
        if ($u['role'] !== 'lifter') log_activity($u, $u['role'] === 'admin' ? 'Admin signed in' : 'Organizer signed in', $u['email']);
        respond(['ok' => true, 'reactivated' => $reactivated]);
    }

    case 'logout': {
        $_SESSION = [];
        session_regenerate_id(true);
        respond(['ok' => true]);
    }

    case 'restore_account': {
        $want = $_SESSION['restore'] ?? null;
        $l = $want ? one('SELECT * FROM users__lifter WHERE id = ?', [$want['id']]) : null;
        if (!$l || !hash_equals(password_fingerprint($l['password_hash'], $l['email']), (string)$want['pw'])) fail('Please sign in again.', 401);
        run("UPDATE users__lifter SET status = 'active', closed_at = NULL, delete_after = NULL, close_reason = '' WHERE id = ?", [$l['id']]);
        unset($_SESSION['restore']);
        sign_in('lifter', (int)$l['id'], $l['password_hash'], $l['email']);
        log_activity(['role' => 'lifter', 'id' => $l['id'], 'name' => $l['name']], 'Account restored', $l['email']);
        respond(['ok' => true]);
    }

    case 'save_profile': {
        $u = require_role('lifter');
        $first = text($in, 'firstName', 50); $last = text($in, 'lastName', 50);
        $name = trim("$first $last");
        $sex = text($in, 'sex', 6); $birthdate = text($in, 'birthdate', 10); $phone = text($in, 'phone', 13);
        $province = text($in, 'province', 60); $city = text($in, 'city', 100); $barangay = text($in, 'barangay', 100); $team = text($in, 'team', 100);
        $emergencyName = text($in, 'emergencyName', 80); $relation = text($in, 'emergencyRelation', 30); $emergencyPhone = text($in, 'emergencyPhone', 13);
        if (!valid_name($first) || !valid_name($last)) fail('Use your real first and last name: letters only.');
        if (!in_array($sex, ['Male', 'Female'], true)) fail('Choose Male or Female.');
        if (!valid_date($birthdate) || $birthdate < date('Y-m-d', strtotime('-90 years')) || $birthdate > date('Y-m-d', strtotime('-10 years'))) fail('Choose your real birthday (ages 10 to 90).');
        if (!valid_mobile($phone)) fail('Your mobile number must be 11 digits starting with 09.');
        $places = places();
        if (!in_array($province, $places['provinces'], true)) fail('Choose your province.');
        $listed = $places['cities'][$province] ?? null;
        if ($listed !== null ? !in_array($city, $listed, true) : !valid_label($city)) fail('Choose your city or municipality.');
        $zip = text($in, 'zip', 4);
        $codes = zip_codes($places, $province, $city);
        if (!preg_match('/^\d{4}$/', $zip) || ($codes && !in_array($zip, $codes, true))) fail('Check the ZIP code for your city.');
        if ($barangay !== '' && !in_array($barangay, barangays($province, $city), true)) fail('Choose your barangay from the list.');
        if ($team !== '' && !valid_label($team)) fail('Check the team or gym name.');
        if (!valid_name($emergencyName)) fail('Enter your emergency contact’s real name.');
        if (!in_array($relation, RELATIONS, true)) fail('Choose how the emergency contact is related to you.');
        if (!valid_mobile($emergencyPhone)) fail('Their mobile number must be 11 digits starting with 09.');
        if ($emergencyPhone === $phone) fail('The emergency number must be someone else’s.');
        // Competitions from before: how many, then the meet, date and division of each.
        $count = text($in, 'pastCount', 4);
        if (!preg_match('/^(0|[1-9]\d{0,2})\z/', $count)) fail('Tell us if you have competed before (up to 999 times).');
        $past = [];
        for ($i = 0; $i < min((int)$count, PAST_ROWS); $i++) {
            $which = 'Competition ' . ($i + 1) . ': ';
            $meet = text($in, "pastName$i", 100); $day = text($in, "pastDate$i", 10); $division = text($in, "pastDivision$i", 20);
            if (!valid_title($meet)) fail($which . 'enter the meet name.');
            if (!valid_date($day) || $day > date('Y-m-d') || $day < date('Y-m-d', strtotime("$birthdate +10 years"))) fail($which . 'check the date.');
            if (!in_array($division, PAST_DIVISIONS, true)) fail($which . 'choose the division.');
            $past[] = ['name' => $meet, 'date' => $day, 'division' => $division];
        }
        usort($past, fn($a, $b) => $a['date'] <=> $b['date']);
        if (empty($in['declare'])) fail('Please confirm that everything you entered is true.');
        if (in_array($u['id_status'], ['review', 'verified'], true)) {
            if ($name !== $u['name'] || $sex !== $u['sex'] || $birthdate !== $u['birthdate']) {
                fail('Your name, birthday and sex are locked because you sent proof of identity. Ask the organizer to change them.');
            }
            if ($u['history_done'] && ($past != past_meets((int)$u['id']) || (int)$count !== (int)$u['past_total'])) fail('Your competition history is locked. Ask the organizer to change it.');
        }
        $photo = save_avatar($_FILES['photo'] ?? null);
        if ($photo === '') $photo = empty($in['removePhoto']) ? $u['photo'] : '';
        run('UPDATE users__lifter SET name=?, sex=?, birthdate=?, phone=?, province=?, city=?, zip=?, barangay=?, team=?, emergency_name=?, emergency_relation=?, emergency_phone=?, photo=?, profile_done=1, history_done=1, declared_at=NOW(), past_total=? WHERE id=?',
            [$name, $sex, $birthdate, $phone, $province, $city, $zip, $barangay, $team, $emergencyName, $relation, $emergencyPhone, $photo, (int)$count, $u['id']]);
        run('DELETE FROM past_competitions WHERE lifter_id = ?', [$u['id']]);
        foreach ($past as $m) run('INSERT INTO past_competitions(lifter_id,meet_name,meet_date,division) VALUES(?,?,?,?)', [$u['id'], $m['name'], $m['date'], $m['division']]);
        if ($u['photo'] !== '' && $photo !== $u['photo']) @unlink(AVATAR_DIR . '/' . basename($u['photo']));
        log_activity($u, $u['profile_done'] ? 'Profile updated' : 'Profile set up', $u['email']);
        respond(['ok' => true]);
    }

    case 'update_photo': {
        $u = require_role('lifter');
        $photo = save_avatar($_FILES['photo'] ?? null);
        if ($photo === '') fail('Choose a photo first.');
        run('UPDATE users__lifter SET photo = ? WHERE id = ?', [$photo, $u['id']]);
        if ($u['photo'] !== '') @unlink(AVATAR_DIR . '/' . basename($u['photo']));
        log_activity($u, 'Profile photo updated', $u['email']);
        respond(['ok' => true]);
    }

    case 'deactivate_account':
    case 'delete_account': {
        $u = require_role('lifter');
        if (!password_verify((string)($in['password'] ?? ''), $u['password_hash'])) {
            usleep(400000);
            fail('Your password is wrong.');
        }
        $reason = text($in, 'reason', 80);
        if (!in_array($reason, CLOSE_REASONS, true)) fail('Choose a reason.');
        if ($reason === 'Other') {
            $own = (string)preg_replace('/\s+/u', ' ', text($in, 'other', 200));
            if (mb_strlen($own) < 5 || !preg_match('/\p{L}{2}/u', $own) || preg_match('/(.)\1{4,}/u', $own)) fail('Tell us your reason in a few real words.');
            $reason = "Other: $own";
        }
        if ($action === 'delete_account') {
            run("UPDATE users__lifter SET status = 'deletion', closed_at = NOW(), delete_after = NOW() + INTERVAL " . DELETION_DAYS . ' DAY, close_reason = ? WHERE id = ?', [$reason, $u['id']]);
            // Upcoming slots are released right away so other lifters can take them.
            run("UPDATE registrations r JOIN events e ON e.id = r.event_id SET r.status = 'Cancelled'
                 WHERE r.lifter_id = ? AND e.date >= ? AND r.status NOT IN ('Rejected','Cancelled')", [$u['id'], date('Y-m-d')]);
            log_activity($u, 'Account deletion requested', "{$u['email']} · $reason");
            notify_admin('Account deletion requested', "{$u['name']}: $reason", 'admin/lifters', "lifter:{$u['id']}");
        } else {
            run("UPDATE users__lifter SET status = 'deactivated', closed_at = NOW(), delete_after = NULL, close_reason = ? WHERE id = ?", [$reason, $u['id']]);
            log_activity($u, 'Account deactivated', "{$u['email']} · $reason");
            notify_admin('Account deactivated', "{$u['name']}: $reason", 'admin/lifters', "lifter:{$u['id']}");
        }
        $_SESSION = [];
        session_regenerate_id(true);
        respond(['ok' => true]);
    }

    case 'admin_restore_lifter': {
        $a = require_role('admin');
        $l = one("SELECT id, email FROM users__lifter WHERE id = ? AND deleted_at IS NULL", [(int)($in['id'] ?? 0)]);
        if (!$l) fail('Lifter not found.', 404);
        run("UPDATE users__lifter SET status = 'active', closed_at = NULL, delete_after = NULL, close_reason = '' WHERE id = ?", [$l['id']]);
        log_activity($a, 'Account restored by admin', $l['email']);
        notify_lifter((int)$l['id'], 'Account reactivated', 'The organizer turned your account back on.', 'account');
        respond(['ok' => true]);
    }

    case 'request_change': { // lifters: the link goes to the email on the account
        $u = require_role('lifter');
        $what = ($in['what'] ?? '') === 'email' ? 'email' : 'password';
        send_link($what, $u['email'], (int)$u['id'], $u['name']);
        respond(['ok' => true, 'saved' => !mail_ready()]);
    }

    case 'finish_change': { // opened from the emailed link; then everything signs out
        $link = link_for(text($in, 'token', 64), ['password', 'email']);
        $l = one("SELECT * FROM users__lifter WHERE id = ? AND status = 'active'", [$link['lifter_id']]);
        if (!$l || strtolower($l['email']) !== $link['email']) fail('This link is no longer valid. Ask for a new one.', 410);
        if ($link['purpose'] === 'password') {
            run('UPDATE users__lifter SET password_hash = ? WHERE id = ?', [password_hash(new_password($in), PASSWORD_DEFAULT), $l['id']]);
            log_activity(['role' => 'lifter'] + $l, 'Password changed', $l['email']);
        } else {
            $email = strtolower(text($in, 'email', 120));
            if (!filter_var($email, FILTER_VALIDATE_EMAIL)) fail('Enter a valid email address.');
            if ($email !== strtolower(text($in, 'confirm', 120))) fail('The two emails do not match.');
            if ($email === strtolower($l['email'])) fail('That is already your email.');
            if (find_account($email)) fail('Another account already uses that email.');
            run('UPDATE users__lifter SET email = ? WHERE id = ?', [$email, $l['id']]);
            log_activity(['role' => 'lifter'] + $l, 'Email changed', "{$l['email']} to $email");
            notify_admin('Lifter changed their email', "{$l['name']}: $email", 'admin/lifters', "lifter:{$l['id']}");
            try { // tell the old address, so a change nobody asked for is noticed
                send_email($l['email'], 'Your email was changed', "Hello {$l['name']},\n\nThe email of your Powerlift Philippines account is now $email. If you did not do this, contact the organizer.");
            } catch (RuntimeException $e) {
                error_log('Powerlift email error: ' . $e->getMessage());
            }
        }
        run('DELETE FROM email_links WHERE lifter_id = ?', [$l['id']]);
        $_SESSION = [];
        session_regenerate_id(true);
        respond(['ok' => true, 'changed' => $link['purpose']]);
    }

    case 'change_password': {
        $u = require_login();
        if (!is_staff($u)) fail('Use the link sent to your email: Settings, then Change password.');
        if (!password_verify((string)($in['current'] ?? ''), $u['password_hash'])) {
            usleep(400000);
            fail('Your current password is wrong.');
        }
        $hash = password_hash(new_password($in), PASSWORD_DEFAULT);
        run('UPDATE ' . ACCOUNT_TABLES[$u['role']] . ' SET password_hash = ? WHERE id = ?', [$hash, $u['id']]);
        sign_in($u['role'], (int)$u['id'], $hash, $u['email']);
        log_activity($u, 'Password changed');
        respond(['ok' => true]);
    }

    case 'reset_lifter_password': {
        $a = require_role('admin');
        $l = one('SELECT id, email FROM users__lifter WHERE id = ?', [(int)($in['id'] ?? 0)]);
        if (!$l) fail('Lifter not found.', 404);
        // Follows the same rules as a chosen password: every kind of character, in a random order.
        $kinds = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghjkmnpqrstuvwxyz', '23456789', '!@#$%*?'];
        $chars = [];
        for ($i = 0; $i < 12; $i++) $chars[] = $kinds[$i % 4][random_int(0, strlen($kinds[$i % 4]) - 1)];
        for ($i = 11; $i > 0; $i--) { $j = random_int(0, $i); [$chars[$i], $chars[$j]] = [$chars[$j], $chars[$i]]; }
        $temp = implode('', $chars);
        run('UPDATE users__lifter SET password_hash = ? WHERE id = ?', [password_hash($temp, PASSWORD_DEFAULT), $l['id']]);
        log_activity($a, 'Lifter password reset', $l['email']);
        notify_lifter((int)$l['id'], 'Password reset', 'The organizer gave you a temporary password. Change it in Settings.', 'account/settings');
        respond(['ok' => true, 'temporaryPassword' => $temp]);
    }

    case 'delete_lifter': {
        $a = require_role('admin');
        $full = one('SELECT * FROM users__lifter WHERE id = ? AND deleted_at IS NULL', [(int)($in['id'] ?? 0)]);
        if (!$full) fail('Lifter not found.', 404);
        $id = (int)$full['id'];
        $pdo->beginTransaction();
        if ($full['status'] === 'deletion') { // they asked for deletion themselves: it is erased for good
            remove_lifter($pdo, $id);
            log_activity($a, 'Lifter account deleted', $full['email']);
        } else { // hidden, not erased: it can be restored from the Archive page
            run("UPDATE users__lifter SET status = 'removed', deleted_at = NOW(), deleted_by = ? WHERE id = ?", [$a['name'], $id]);
            run("UPDATE registrations r JOIN events e ON e.id = r.event_id SET r.status = 'Cancelled', r.note = 'Account removed'
                 WHERE r.lifter_id = ? AND e.date >= ? AND r.status NOT IN ('Rejected','Cancelled')", [$id, date('Y-m-d')]);
            log_activity($a, 'Lifter account removed', $full['email']);
        }
        $pdo->commit();
        respond(['ok' => true]);
    }

    /* ---------- Entries ---------- */
    case 'create_registration': {
        $u = require_role('lifter');
        if (!$u['profile_done']) fail('Finish setting up your profile first.');
        if (!$u['history_done']) fail('Add your competition history first (My profile, Edit info).');
        if (!in_array($u['id_status'], ['review', 'verified'], true)) fail('Send your birth certificate or valid ID first (My profile).');
        $eventId = (int)($in['eventId'] ?? 0);
        if (empty($in['waiver'])) fail('Please accept the athlete waiver.');

        $pdo->beginTransaction(); // with FOR UPDATE, two lifters cannot take the last slot at once
        $ev = one('SELECT * FROM events WHERE id = ? FOR UPDATE', [$eventId]);
        if (!$ev || $ev['deleted_at'] !== null) fail('That meet no longer exists.');
        if ($ev['cancelled_at'] !== null) fail('This meet was cancelled.');
        if (!medical_data((int)$u['id'])) fail('Fill in the health form first (My profile).');
        if (is_past($ev['date'])) fail('Registration closed. This meet is already over.');
        $today = date('Y-m-d');
        if ($ev['reg_start'] && $today < $ev['reg_start']) fail('Registration opens on ' . date('j F Y', strtotime($ev['reg_start'])) . '.');
        if ($ev['reg_end'] && $today > $ev['reg_end']) fail('Registration for this meet has closed.');
        $f = entry_fields(['sex' => $u['sex'], 'birthdate' => $u['birthdate']] + $in, $ev['date']);
        // The category comes from the records: competition history and verified lifts.
        $meets = meets_competed($pdo, (int)$u['id']) + (int)$u['past_total']; // kept on the entry for the organizer
        $category = lifter_category($pdo, (int)$u['id'], $ev['date']);
        require_fit($ev, $category, $f['division']);
        require_slot($ev, $f['sex']);
        if (one("SELECT 1 FROM registrations WHERE event_id = ? AND lifter_id = ? AND status NOT IN ('Rejected','Cancelled')", [$eventId, $u['id']])) {
            fail('You already have an entry for this meet.');
        }
        run('INSERT INTO registrations(event_id,lifter_id,sex,birthdate,age_division,weight,weight_class,equipment,experience,category,fee,payment_method,pay_code,emergency_name,emergency_phone)
             VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', [
            $eventId, $u['id'], $f['sex'], $f['birthdate'], $f['division'], $f['weight'], weight_class($f['weight'], $f['sex'], $f['division']),
            $f['equipment'], $meets, $category, $ev['fee'], $f['method'], new_pay_code($pdo), $f['emergencyName'], $f['emergencyPhone'],
        ]);
        $newId = (int)$pdo->lastInsertId();
        log_activity($u, 'Entry submitted', $ev['name']);
        notify_staff($eventId, 'New entry', "{$u['name']} registered for {$ev['name']}.", 'admin/registrations', "lifter:{$u['id']}");
        $pdo->commit();
        respond(['ok' => true, 'id' => $newId]);
    }

    case 'update_registration': {
        $u = require_role('lifter');
        $r = own_open_entry($u, (int)($in['id'] ?? 0));
        if (!in_array($r['status'], ['For verification', 'Evidence needed'], true)) fail('This entry can no longer be edited.');
        $f = entry_fields(['sex' => $u['sex'], 'birthdate' => $u['birthdate']] + $in, $r['meet_date']);
        $pdo->beginTransaction();
        $ev = one('SELECT * FROM events WHERE id = ? FOR UPDATE', [$r['event_id']]);
        if ($ev['cancelled_at'] !== null) fail('This meet was cancelled.');
        if ($f['sex'] !== $r['sex']) require_slot($ev, $f['sex'], (int)$r['id']); // moving to the other group needs a free slot
        $category = lifter_category($pdo, (int)$u['id'], $ev['date']);
        require_fit($ev, $category, $f['division']);
        run('UPDATE registrations SET category=?, sex=?, birthdate=?, age_division=?, weight=?, weight_class=?, equipment=?,
             emergency_name=?, emergency_phone=? WHERE id=?', [
            $category, $f['sex'], $f['birthdate'], $f['division'], $f['weight'], weight_class($f['weight'], $f['sex'], $f['division']), $f['equipment'],
            $f['emergencyName'], $f['emergencyPhone'], $r['id'],
        ]);
        log_activity($u, 'Entry edited', $r['meet_name']);
        notify_staff((int)$r['event_id'], 'Entry edited', "{$u['name']} changed their entry for {$r['meet_name']}.", 'admin/registrations', "lifter:{$u['id']}");
        $pdo->commit();
        respond(['ok' => true]);
    }

    case 'cancel_registration': {
        $u = require_role('lifter');
        $r = own_open_entry($u, (int)($in['id'] ?? 0));
        if (in_array($r['status'], ['Rejected', 'Cancelled'], true)) fail('This entry is already closed.');
        if ($r['status'] === 'Approved') { // an approved entry is not changed directly: the organizer approves the cancellation
            $reason = text($in, 'reason', 500);
            if (mb_strlen($reason) < 5) fail('Write why you are cancelling.');
            $pdo->beginTransaction();
            ask_approval($u, 0, 'status', $reason, entry_label((int)$r['id']), null, 'Cancelled');
            $pdo->commit();
            respond(['ok' => true, 'requested' => true]);
        }
        run("UPDATE registrations SET status = 'Cancelled' WHERE id = ?", [$r['id']]);
        log_activity($u, 'Entry cancelled', $r['meet_name']);
        notify_staff((int)$r['event_id'], 'Entry cancelled', "{$u['name']} cancelled their entry for {$r['meet_name']}.", 'admin/registrations', "lifter:{$u['id']}");
        respond(['ok' => true]);
    }

    case 'set_status': {
        $id = (int)($in['id'] ?? 0);
        $status = text($in, 'status', 40);
        $reason = text($in, 'note', 500);
        if (!in_array($status, STATUSES, true)) fail('Invalid status.');
        if ($status === 'Rejected' && $reason === '') fail('Write the reason so the lifter knows why.');

        $eventId = (int)entry_label($id)['event_id'];
        $a = require_event(event_row($eventId));
        $pdo->beginTransaction();
        $ev = one('SELECT * FROM events WHERE id = ? FOR UPDATE', [$eventId]); // lock the meet before reading its entries
        $r = entry_label($id);
        if ($ev['cancelled_at'] !== null) fail('This meet was cancelled.');
        if ($r['status'] === 'Cancelled') fail('The lifter cancelled this entry.');
        if (in_array($r['status'], ['Approved', 'Rejected'], true)) fail('Approved and rejected entries are locked. Use Request change, and another person approves it.');
        if ($status === 'Approved') check_approval($pdo, $r); // only a checked identity can be approved
        $note = $status === 'Rejected' ? $reason : ($status === 'Approved' ? '' : $r['note']);
        run('UPDATE registrations SET status = ?, note = ? WHERE id = ?', [$status, $note, $id]);
        // Approving is about eligibility only; payments are confirmed by the cashier or the checkout.
        log_activity($a, "Entry set to $status", $r['lifter_name'] . ' - ' . $r['meet_name']);
        if ($status === 'Approved') notify_lifter((int)$r['lifter_id'], 'Entry approved', "Your entry for {$r['meet_name']} is approved.", 'account');
        if ($status === 'Rejected') notify_lifter((int)$r['lifter_id'], 'Entry rejected', "{$r['meet_name']}. Reason: $reason", 'account');
        $pdo->commit();
        respond(['ok' => true]);
    }

    case 'request_evidence': {
        $id = (int)($in['id'] ?? 0);
        $r = entry_label($id);
        $a = require_event(event_row((int)$r['event_id']));
        if (in_array($r['status'], ['Approved', 'Rejected', 'Cancelled'], true)) fail('This entry is already decided or closed.');
        $req = array_values(array_unique(array_filter(array_map('intval', (array)($in['requested'] ?? [])), fn($i) => $i >= 0 && $i < count(EVIDENCE_LABELS))));
        if (!$req) fail('Tick at least one item to request.');
        run("UPDATE registrations SET status = 'Evidence needed', requested = ?, note = ? WHERE id = ?", [json_encode($req), text($in, 'note', 500), $id]);
        log_activity($a, 'Evidence requested', $r['lifter_name'] . ' - ' . $r['meet_name']);
        notify_lifter((int)$r['lifter_id'], 'Evidence needed', "Send the requested files for {$r['meet_name']}.", 'account');
        respond(['ok' => true]);
    }

    case 'upload_evidence': {
        $u = require_role('lifter');
        $r = own_open_entry($u, (int)($in['id'] ?? 0));
        if ($r['status'] !== 'Evidence needed') fail('The admin has not requested evidence for this entry.');
        $requested = json_decode($r['requested'], true) ?: [0, 1, 2];
        // Check every requested file first, so nothing is saved when one of them is missing or wrong.
        $files = [];
        foreach ($requested as $i) {
            $label = EVIDENCE_LABELS[$i] ?? null;
            if ($label === null) continue;
            $f = $_FILES['ev' . $i] ?? null;
            if (!$f || $f['error'] === UPLOAD_ERR_NO_FILE) fail("Please attach: $label.");
            if ($f['error'] !== UPLOAD_ERR_OK || $f['size'] > 2 * 1024 * 1024) fail("$label: the file must be a photo or PDF under 2 MB.");
            $type = sniff_type($f['tmp_name']);
            if (!$type) fail("$label: only JPG, PNG, WEBP or PDF files are allowed.");
            $files[] = [$label, $f, $type];
        }
        foreach ($files as [$label, $f, $type]) {
            $stored = bin2hex(random_bytes(16)) . '.' . $type[1];
            if (!move_uploaded_file($f['tmp_name'], EVIDENCE_DIR . '/' . $stored)) fail('Could not save the file. Please try again.', 500);
            foreach (run('SELECT id, stored_name FROM evidence WHERE registration_id = ? AND label = ?', [$r['id'], $label])->fetchAll() as $o) {
                @unlink(EVIDENCE_DIR . '/' . basename($o['stored_name']));
                run('DELETE FROM evidence WHERE id = ?', [$o['id']]);
            }
            run('INSERT INTO evidence(registration_id,label,original_name,stored_name,mime,`size`) VALUES(?,?,?,?,?,?)',
                [$r['id'], $label, mb_substr(basename((string)$f['name']), 0, 120), $stored, $type[0], (int)$f['size']]);
        }
        run("UPDATE registrations SET status = 'For verification' WHERE id = ?", [$r['id']]);
        log_activity($u, 'Evidence uploaded', $r['meet_name']);
        notify_staff((int)$r['event_id'], 'Evidence uploaded', "{$u['name']} sent files for {$r['meet_name']}.", 'admin/verification', "lifter:{$u['id']}");
        respond(['ok' => true]);
    }

    case 'upload_identity': { // birth certificate or valid ID, plus proof of past meets
        $u = require_role('lifter');
        if (!$u['profile_done']) fail('Finish setting up your profile first.');
        if ($u['id_status'] === 'verified') fail('Your identity is already checked.');
        if (!$u['history_done']) fail('Add your competition history first (Edit info).');
        $files = [];
        foreach (ID_LABELS as $i => $label) {
            $f = $_FILES['id' . $i] ?? null;
            if (!$f || $f['error'] === UPLOAD_ERR_NO_FILE) continue;
            if ($f['error'] !== UPLOAD_ERR_OK || $f['size'] > 5 * 1024 * 1024) fail("$label: the file must be a photo or PDF under 5 MB.");
            $type = sniff_type($f['tmp_name']);
            if (!$type) fail("$label: only JPG, PNG, WEBP or PDF files are allowed.");
            $files[] = [$label, $f, $type];
        }
        if (!$files) fail('Attach at least one file.');
        // A birth certificate or ID is a must; one already waiting to be checked counts.
        if ($u['id_status'] !== 'review' && !array_intersect(array_column($files, 0), [ID_LABELS[0], ID_LABELS[1]])) {
            fail('Attach your birth certificate or a valid government ID.');
        }
        // Proof of past competitions is optional: the history in the profile already sets the category.
        if ($u['id_status'] === 'rejected') remove_identity_files($pdo, (int)$u['id']);
        foreach ($files as [$label, $f, $type]) {
            $stored = bin2hex(random_bytes(16)) . '.' . $type[1];
            if (!move_uploaded_file($f['tmp_name'], EVIDENCE_DIR . '/' . $stored)) fail('Could not save the file. Please try again.', 500);
            remove_identity_files($pdo, (int)$u['id'], $label);
            run('INSERT INTO identity_files(lifter_id,label,original_name,stored_name,mime,`size`) VALUES(?,?,?,?,?,?)',
                [$u['id'], $label, mb_substr(basename((string)$f['name']), 0, 120), $stored, $type[0], (int)$f['size']]);
        }
        run("UPDATE users__lifter SET id_status = 'review', id_note = '' WHERE id = ?", [$u['id']]);
        ocr_lifter($pdo, (int)$u['id']); // the text is read from the files for the admin to compare
        log_activity($u, 'Identity proof sent', $u['email']);
        notify_admin('ID to check', "{$u['name']} sent proof of identity.", 'admin/verification', "lifter:{$u['id']}");
        respond(['ok' => true]);
    }

    case 'check_identity': { // the organizer accepts the proof or sends it back
        $a = require_role('admin');
        $l = one('SELECT id, email, id_status FROM users__lifter WHERE id = ?', [(int)($in['id'] ?? 0)]);
        if (!$l) fail('Lifter not found.', 404);
        $ok = !empty($in['ok']);
        $reason = text($in, 'reason', 200);
        if ($ok && $l['id_status'] !== 'review') fail('There is no proof waiting for this lifter.');
        if (!$ok && $l['id_status'] === 'verified') fail('A verified ID is locked. Use Request re-check, and another person approves it.');
        if (!$ok && $l['id_status'] !== 'review') fail('There is nothing to send back.');
        if (!$ok && $reason === '') fail('Write the reason so the lifter knows why.');
        run('UPDATE users__lifter SET id_status = ?, id_note = ? WHERE id = ?', [$ok ? 'verified' : 'rejected', $ok ? '' : $reason, $l['id']]);
        log_activity($a, $ok ? 'Identity verified' : 'Identity not accepted', $l['email']);
        notify_lifter((int)$l['id'], $ok ? 'ID verified' : 'ID not accepted', $ok ? 'The organizer checked your proof of identity.' : "$reason Please send your proof again.", 'account/profile');
        respond(['ok' => true]);
    }

    case 'read_notifications': { // one notice, or all of your own
        $u = require_login();
        $mine = $u['role'] === 'admin' ? ["role = 'admin' AND user_id IS NULL", []] : ['role = ? AND user_id = ?', [$u['role'], $u['id']]];
        $one = empty($in['all']) ? (int)($in['id'] ?? 0) : 0;
        run("UPDATE notifications SET read_at = NOW() WHERE read_at IS NULL AND {$mine[0]}" . (empty($in['all']) ? ' AND id = ?' : ''),
            empty($in['all']) ? [...$mine[1], $one] : $mine[1]);
        respond(['ok' => true]);
    }

    case 'add_record': { // an outside meet result the organizer has checked against the lifter's proof
        $a = require_role('admin');
        $l = one('SELECT id, email, profile_done FROM users__lifter WHERE id = ?', [(int)($in['lifterId'] ?? 0)]);
        if (!$l) fail('Lifter not found.', 404);
        if (!$l['profile_done']) fail('This lifter has not filled in their profile yet.');
        $meet = text($in, 'meet', 100);
        $day = text($in, 'date', 10);
        if (!valid_title($meet)) fail('Enter the meet name.');
        if (!valid_date($day) || $day < '2000-01-01' || $day > date('Y-m-d')) fail('Check the date of the meet.');
        $equipment = text($in, 'equipment', 20);
        if (!in_array($equipment, ['Raw', 'Equipped'], true)) fail('Choose Raw or Equipped.');
        $bw = round((float)($in['bodyweight'] ?? 0), 2);
        if ($bw < 25 || $bw > 350) fail('Bodyweight at that meet must be between 25 and 350 kg.');
        $lifts = [];
        foreach (['squat', 'bench', 'deadlift'] as $k) {
            $v = round((float)($in[$k] ?? 0), 1);
            if ($v < 15 || $v > 600) fail('Enter the squat, bench press and deadlift (15 to 600 kg each).');
            $lifts[] = $v;
        }
        $pdo->beginTransaction();
        if (one('SELECT 1 FROM lifter_records WHERE lifter_id = ? AND meet_name = ? AND meet_date = ? AND deleted_at IS NULL', [$l['id'], $meet, $day])) fail('That meet is already on this lifter’s record.');
        $before = lifter_category($pdo, (int)$l['id']);
        run('INSERT INTO lifter_records(lifter_id,meet_name,meet_date,equipment,bodyweight,squat,bench,deadlift) VALUES(?,?,?,?,?,?,?,?)', [$l['id'], $meet, $day, $equipment, $bw, ...$lifts]);
        log_activity($a, 'Verified result added', "{$l['email']} - $meet");
        apply_category($pdo, (int)$l['id'], $before);
        $pdo->commit();
        respond(['ok' => true]);
    }

    case 'delete_record': {
        $a = require_role('admin');
        $row = one('SELECT * FROM lifter_records WHERE id = ? AND deleted_at IS NULL', [(int)($in['id'] ?? 0)]);
        if (!$row) fail('Result not found.', 404);
        $l = one('SELECT name, email FROM users__lifter WHERE id = ?', [$row['lifter_id']]);
        $pdo->beginTransaction();
        $before = lifter_category($pdo, (int)$row['lifter_id']);
        run('UPDATE lifter_records SET deleted_at = NOW(), deleted_by = ? WHERE id = ?', [$a['name'], $row['id']]);
        log_activity($a, 'Verified result removed', "{$l['email']} - {$row['meet_name']}");
        apply_category($pdo, (int)$row['lifter_id'], $before);
        $pdo->commit();
        respond(['ok' => true]);
    }

    case 'confirm_venue_payment': { // the cashier typed or scanned the lifter's code
        $a = require_staff();
        $code = strtoupper(text($in, 'code', 12));
        $r = $code === '' ? null : one("SELECT r.id, r.lifter_id, r.status, r.payment_verified, u.name AS lifter_name, e.name AS meet_name, e.organizer_id, e.cancelled_at FROM registrations r
            JOIN users__lifter u ON u.id = r.lifter_id JOIN events e ON e.id = r.event_id WHERE r.pay_code = ? AND r.payment_method = 'Pay at venue'", [$code]);
        if (!$r || !manages_event($a, $r['organizer_id'])) fail('No entry has that code.', 404);
        if (in_array($r['status'], ['Rejected', 'Cancelled'], true) || $r['cancelled_at'] !== null) fail('This entry is closed, so do not take payment.');
        $pdo->beginTransaction();
        if ($r['payment_verified'] || !mark_paid($pdo, (int)$r['id'], $code, 'venue')) fail('This code is already paid.');
        record_payment($pdo, (int)$r['id'], 'payment', $code, $a['name']);
        log_activity($a, 'Payment received at venue', "{$r['lifter_name']} - {$r['meet_name']} ($code)");
        notify_lifter((int)$r['lifter_id'], 'Payment confirmed', "Your payment for {$r['meet_name']} was received at the venue.", 'account');
        $pdo->commit();
        respond(['ok' => true]);
    }

    case 'set_payment': { // records a payment; undoing one needs a reversal or refund request
        $id = (int)($in['id'] ?? 0);
        $r = entry_label($id);
        $a = require_event(event_row((int)$r['event_id']));
        if (empty($in['verified'])) fail('A recorded payment is not undone directly. Ask for a reversal or a refund.');
        if (event_row((int)$r['event_id'])['cancelled_at'] !== null) fail('This event was cancelled, so do not take payment.');
        $pdo->beginTransaction();
        if (!mark_paid($pdo, $id, $r['payment_reference'] ?: $r['pay_code'], 'admin')) fail('This entry is already paid or closed.');
        record_payment($pdo, $id, 'payment', $r['payment_reference'] ?: $r['pay_code'], $a['name']);
        log_activity($a, 'Payment verified', $r['lifter_name'] . ' - ' . $r['meet_name']);
        notify_lifter((int)$r['lifter_id'], 'Payment confirmed', "The organizer confirmed your payment for {$r['meet_name']}.", 'account');
        $pdo->commit();
        respond(['ok' => true]);
    }

    /* ---------- Meets ---------- */
    case 'create_event': {
        $a = require_staff(2);
        $e = event_fields($in);
        if (is_past($e['date'])) fail('The date is in the past. Choose today or a later date.');
        $owner = event_owner($a, $in);
        $photo = save_photo($_FILES['photo'] ?? null, 'events');
        // The news post gets its own copy of the photo.
        $newsPhoto = $photo === '' ? '' : copy_photo($photo, 'news');
        $pdo->beginTransaction();
        run('INSERT INTO events(name,place,`date`,capacity,fee,photo,reg_start,reg_end,male_slots,female_slots,only_category,only_division,organizer_id,province,city) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
            [$e['name'], $e['place'], $e['date'], $e['capacity'], $e['fee'], $photo, $e['regStart'], $e['regEnd'], $e['maleSlots'], $e['femaleSlots'], $e['category'], $e['division'], $owner, $e['province'], $e['city']]);
        // Every new event automatically gets a news post, which later edits keep up to date.
        $eventId = (int)$pdo->lastInsertId();
        [$title, $story] = event_post($e, date('Y-m-d'));
        run('INSERT INTO news(tag,title,body,`date`,photo,event_id) VALUES(?,?,?,?,?,?)', ['Event', $title, $story, date('Y-m-d'), $newsPhoto, $eventId]);
        log_activity($a, 'Event created', $e['name']);
        notify_qualified($pdo, $eventId, 'New meet', "{$e['name']} on " . date('j F Y', strtotime($e['date'])) . '.');
        $pdo->commit();
        respond(['ok' => true]);
    }

    case 'update_event': {
        $id = (int)($in['id'] ?? 0);
        $a = require_event(event_row($id), 2);
        $e = event_fields($in);
        $pdo->beginTransaction();
        $old = one('SELECT * FROM events WHERE id = ? FOR UPDATE', [$id]);
        if (!$old || $old['deleted_at'] !== null) fail('Event not found.', 404);
        if ($old['cancelled_at'] !== null) fail('A cancelled event cannot be edited.');
        $owner = $a['role'] === 'admin' ? event_owner($a, $in) : (int)$a['id'];
        $taken = active_count($id);
        if ($e['capacity'] < $taken) fail("There are already $taken active entries, so slots cannot be lower than that.");
        if ($e['maleSlots'] !== null) {
            foreach (['Male' => $e['maleSlots'], 'Female' => $e['femaleSlots']] as $sex => $slots) {
                $n = active_count($id, $sex);
                if ($slots < $n) fail("There are already $n active " . strtolower($sex) . ' entries, so those slots cannot be lower.');
            }
        }
        $photo = next_photo($in, 'events', $old['photo']);
        run('UPDATE events SET name=?, place=?, `date`=?, capacity=?, fee=?, photo=?, reg_start=?, reg_end=?, male_slots=?, female_slots=?, only_category=?, only_division=?, organizer_id=?, province=?, city=? WHERE id=?',
            [$e['name'], $e['place'], $e['date'], $e['capacity'], $e['fee'], $photo, $e['regStart'], $e['regEnd'], $e['maleSlots'], $e['femaleSlots'], $e['category'], $e['division'], $owner, $e['province'], $e['city'], $id]);
        $news = sync_event_posts($pdo, $id, event_shape($old), $e, $old['photo'], $photo);
        log_activity($a, 'Event updated', $e['name']);
        if ($old['date'] !== $e['date'] || $old['place'] !== $e['place']) {
            foreach (run("SELECT DISTINCT lifter_id FROM registrations WHERE event_id = ? AND status NOT IN ('Rejected','Cancelled')", [$id])->fetchAll(PDO::FETCH_COLUMN) as $lifterId) {
                notify_lifter((int)$lifterId, 'Meet details changed', "{$e['name']}: " . date('j F Y', strtotime($e['date'])) . " at {$e['place']}.", 'events');
            }
        }
        $pdo->commit();
        if ($photo !== $old['photo']) delete_photo($old['photo']);
        foreach ($news['unused'] as $path) delete_photo($path);
        respond(['ok' => true, 'news' => $news['kept'] ? 'kept' : ($news['updated'] ? 'updated' : 'none')]);
    }

    case 'delete_event': { // hidden with its news post, not erased; the Archive page can restore it
        $id = (int)($in['id'] ?? 0);
        $a = require_event(event_row($id), 2);
        $reason = text($in, 'reason', 300);
        if (mb_strlen($reason) < 5) fail('Write why the event is being removed.');
        $pdo->beginTransaction();
        $ev = one('SELECT * FROM events WHERE id = ? FOR UPDATE', [$id]);
        if ((int)scalar('SELECT COUNT(*) FROM registrations WHERE event_id = ?', [$id]) > 0) {
            fail('This event has entries, so cancel it instead of removing it.');
        }
        run('UPDATE events SET deleted_at = NOW(), deleted_by = ?, delete_reason = ? WHERE id = ?', [$a['name'], $reason, $id]);
        run('UPDATE news SET deleted_at = NOW(), deleted_by = ? WHERE event_id = ? AND deleted_at IS NULL', [$a['name'], $id]);
        run('DELETE FROM notifications WHERE about = ?', ["event:$id"]);
        log_activity($a, 'Event removed', "{$ev['name']}. Reason: $reason");
        $pdo->commit();
        respond(['ok' => true]);
    }

    case 'cancel_event': { // entries and payments stay on record; the lifters are told why
        $id = (int)($in['id'] ?? 0);
        $a = require_event(event_row($id), 2);
        $reason = text($in, 'reason', 300);
        if (mb_strlen($reason) < 5) fail('Write why the event is cancelled.');
        $pdo->beginTransaction();
        $ev = one('SELECT * FROM events WHERE id = ? FOR UPDATE', [$id]);
        if ($ev['cancelled_at'] !== null) fail('This event is already cancelled.');
        if (is_past($ev['date'])) fail('This event is already over.');
        run('UPDATE events SET cancelled_at = NOW(), cancel_reason = ? WHERE id = ?', [$reason, $id]);
        $message = mb_substr("{$ev['name']} on " . date('j F Y', strtotime($ev['date'])) . " was cancelled. Reason: $reason", 0, 1000);
        run('INSERT INTO announcements(event_id,title,body,author_role,author_id,author_name) VALUES(?,?,?,?,?,?)', [$id, 'Event cancelled', $message, $a['role'], $a['id'], $a['name']]);
        foreach (run("SELECT DISTINCT lifter_id FROM registrations WHERE event_id = ? AND status NOT IN ('Rejected','Cancelled')", [$id])->fetchAll(PDO::FETCH_COLUMN) as $lifterId) {
            notify_lifter((int)$lifterId, 'Event cancelled', mb_substr($message, 0, 255), 'account');
        }
        log_activity($a, 'Event cancelled', "{$ev['name']}. Reason: $reason");
        $pdo->commit();
        respond(['ok' => true]);
    }

    /* ---------- Results ---------- */
    case 'save_results': {
        $ev = event_row((int)($in['eventId'] ?? 0));
        $publish = !empty($in['publish']);
        $a = require_event($ev, $publish ? 2 : 1); // staff may keep a draft; a manager or the admin publishes
        if ($ev['cancelled_at'] !== null) fail('This event was cancelled.');
        $wasPublished = (bool)one('SELECT 1 FROM results s JOIN registrations r ON r.id = s.registration_id WHERE r.event_id = ? AND s.published = 1', [$ev['id']]);
        if (!$publish && $wasPublished && access_level($a) < 2) fail('Published results are changed by a manager or the admin.');
        if ($ev['date'] > date('Y-m-d') && !($ev['reg_end'] && date('Y-m-d') > $ev['reg_end'])) fail('Registration is not finished yet, so results cannot be added.');
        if ($publish && $ev['date'] > date('Y-m-d')) fail('This meet has not happened yet, so results cannot be published.');
        $published = 'SELECT DISTINCT r.lifter_id FROM results s JOIN registrations r ON r.id = s.registration_id WHERE r.event_id = ? AND s.published = 1';
        $pdo->beginTransaction();
        $hadResults = run($published, [$ev['id']])->fetchAll(PDO::FETCH_COLUMN);
        // Publishing (or unpublishing) changes verified lifts, so note each lifter's category first.
        $before = [];
        foreach (run('SELECT DISTINCT lifter_id FROM registrations WHERE event_id = ?', [$ev['id']])->fetchAll(PDO::FETCH_COLUMN) as $lifterId) {
            $before[(int)$lifterId] = lifter_category($pdo, (int)$lifterId);
        }
        $complete = 0;
        foreach ((array)($in['rows'] ?? []) as $row) {
            if (!is_array($row)) continue;
            $r = one("SELECT id, sex, age_division, weight FROM registrations WHERE id = ? AND event_id = ? AND status = 'Approved'", [(int)($row['regId'] ?? 0), $ev['id']]);
            if (!$r) fail('One of the entries is no longer approved. Refresh the page.');
            $bw = round((float)($row['bodyweight'] ?? 0) ?: (float)$r['weight'], 2);
            if ($bw < 25 || $bw > 350) fail('Weigh-in bodyweight must be between 25 and 350 kg.');
            $lifts = [];
            foreach (['squat', 'bench', 'deadlift'] as $k) {
                $v = round((float)($row[$k] ?? 0), 1);
                if ($v < 0 || $v > 600) fail('Lifts must be between 0 and 600 kg.');
                $lifts[$k] = $v;
            }
            if (min($lifts) > 0) $complete++;
            $class = weight_class($bw, $r['sex'] ?: 'Male', $r['age_division'] ?: 'Open');
            run('INSERT INTO results(registration_id,bodyweight,weight_class,squat,bench,deadlift,published) VALUES(?,?,?,?,?,?,?)
                 ON DUPLICATE KEY UPDATE bodyweight=VALUES(bodyweight), weight_class=VALUES(weight_class), squat=VALUES(squat), bench=VALUES(bench), deadlift=VALUES(deadlift), published=VALUES(published)',
                [$r['id'], $bw, $class, $lifts['squat'], $lifts['bench'], $lifts['deadlift'], (int)$publish]);
        }
        if ($publish && $complete === 0) fail('Enter squat, bench and deadlift for at least one lifter before publishing.');
        foreach ($before as $lifterId => $level) apply_category($pdo, $lifterId, $level);
        log_activity($a, $publish ? 'Results published' : 'Results saved as draft', $ev['name']);
        if ($publish) { // only the lifters whose results were not out yet
            foreach (array_diff(run($published, [$ev['id']])->fetchAll(PDO::FETCH_COLUMN), $hadResults) as $lifterId) {
                notify_lifter((int)$lifterId, 'Results are out', "See your results for {$ev['name']}.", 'results');
            }
        }
        $pdo->commit();
        respond(['ok' => true]);
    }

    /* ---------- News ---------- */
    case 'save_news': {
        $a = require_role('admin');
        $id = (int)($in['id'] ?? 0);
        $tag = text($in, 'tag', 40); $title = text($in, 'title', 200); $body = text($in, 'body', 5000); $date = text($in, 'date', 10);
        if ($tag === '' || $title === '' || $body === '' || !valid_date($date)) fail('Fill in the tag, title, date and story.');
        if ($id) {
            $old = one('SELECT photo FROM news WHERE id = ? AND deleted_at IS NULL', [$id]);
            if (!$old) fail('Post not found.', 404);
            $photo = next_photo($in, 'news', $old['photo']);
            run('UPDATE news SET tag=?, title=?, body=?, `date`=?, photo=? WHERE id=?', [$tag, $title, $body, $date, $photo, $id]);
            if ($photo !== $old['photo']) delete_photo($old['photo']);
        } else {
            run('INSERT INTO news(tag,title,body,`date`,photo) VALUES(?,?,?,?,?)', [$tag, $title, $body, $date, save_photo($_FILES['photo'] ?? null, 'news')]);
        }
        log_activity($a, $id ? 'News updated' : 'News published', $title);
        respond(['ok' => true]);
    }

    case 'delete_news': {
        $a = require_role('admin');
        $n = one('SELECT * FROM news WHERE id = ? AND deleted_at IS NULL', [(int)($in['id'] ?? 0)]);
        if ($n) {
            run('UPDATE news SET deleted_at = NOW(), deleted_by = ? WHERE id = ?', [$a['name'], $n['id']]);
            log_activity($a, 'News removed', $n['title']);
        }
        respond(['ok' => true]);
    }

    /* ---------- Champions ---------- */
    case 'save_champion': {
        $a = require_role('admin');
        $id = (int)($in['id'] ?? 0);
        $name = text($in, 'name', 100); $meet = text($in, 'meet', 150); $year = text($in, 'year', 4);
        if ($name === '' || $meet === '' || !preg_match('/^\d{4}$/', $year)) fail('Enter the champion’s name, meet and a 4-digit year.');
        $old = $id ? one('SELECT photo FROM champions WHERE id = ? AND deleted_at IS NULL', [$id]) : null;
        if ($id && !$old) fail('Champion not found.', 404);
        if ((int)$year < 1950 || (int)$year > (int)date('Y') + 1) fail('Check the year.');
        $total = text($in, 'total', 10);
        if ($total !== '' && (!is_numeric($total) || (float)$total < 50 || (float)$total > 1800)) fail('The total must be between 50 and 1800 kg.');
        if ($total !== '') $total = (string)(round((float)$total * 2) / 2);
        $values = [$name, $meet, $year, text($in, 'category', 80) ?: 'Open', $total, text($in, 'note', 150)];
        if ($id) {
            $photo = next_photo($in, 'champions', $old['photo']);
            run('UPDATE champions SET name=?, meet=?, `year`=?, category=?, total=?, note=?, photo=? WHERE id=?', [...$values, $photo, $id]);
            if ($photo !== $old['photo']) delete_photo($old['photo']);
        } else {
            run('INSERT INTO champions(name,meet,`year`,category,total,note,photo) VALUES(?,?,?,?,?,?,?)', [...$values, save_photo($_FILES['photo'] ?? null, 'champions')]);
        }
        log_activity($a, $id ? 'Champion updated' : 'Champion added', $name);
        respond(['ok' => true]);
    }

    case 'delete_champion': {
        $a = require_role('admin');
        $row = one('SELECT * FROM champions WHERE id = ? AND deleted_at IS NULL', [(int)($in['id'] ?? 0)]);
        if ($row) {
            run('UPDATE champions SET deleted_at = NOW(), deleted_by = ? WHERE id = ?', [$a['name'], $row['id']]);
            log_activity($a, 'Champion removed', $row['name']);
        }
        respond(['ok' => true]);
    }

    /* ---------- Settings ---------- */
    case 'save_settings': {
        $a = require_role('admin');
        $changed = [];
        foreach (PUBLIC_SETTINGS as $key) {
            if (!array_key_exists($key, $in)) continue;
            $value = text($in, $key, 200);
            if (in_array($key, ['facebook', 'instagram', 'youtube'], true) && $value !== '' && !preg_match('#^https://[^\s"<>]+$#i', $value)) {
                fail('Social links must start with https://');
            }
            if ($key === 'contact_email' && $value !== '' && !filter_var($value, FILTER_VALIDATE_EMAIL)) fail('Enter a valid contact email.');
            run('REPLACE INTO settings(k,v) VALUES(?,?)', [$key, $value]);
            $changed[] = $key;
        }
        log_activity($a, 'Settings updated', implode(', ', $changed));
        respond(['ok' => true]);
    }

    case 'save_past_result': {
        $a = require_role('admin');
        $meet = text($in, 'meet', 150); $place = text($in, 'place', 160); $date = text($in, 'date', 10);
        $lifter = text($in, 'lifter', 100);
        if ($meet === '' || $lifter === '' || !valid_date($date) || $date > date('Y-m-d')) fail('Enter the meet, its date (not in the future) and the lifter.');
        $lift = function (string $key, float $max) use ($in): ?float {
            $raw = text($in, $key, 10);
            if ($raw === '') return null;
            $v = is_numeric($raw) ? round((float)$raw, 1) : 0.0;
            if ($v < ($max > 600 ? 50 : 15) || $v > $max) fail('Check the lifts: each lift is 15 to 600 kg, a total 50 to 1800 kg.');
            return $v;
        };
        $squat = $lift('squat', 600); $bench = $lift('bench', 600); $deadlift = $lift('deadlift', 600); $total = $lift('total', 1800);
        if ($squat && $bench && $deadlift) $total = $squat + $bench + $deadlift; // never trust a typed total over the lifts
        run('INSERT INTO past_results(meet,place,`date`,lifter,division,squat,bench,deadlift,total,note,photo) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
            [$meet, $place, $date, $lifter, text($in, 'division', 80), $squat, $bench, $deadlift, $total, text($in, 'note', 150), save_photo($_FILES['photo'] ?? null, 'results')]);
        log_activity($a, 'Outside result added', "$lifter - $meet");
        respond(['ok' => true]);
    }

    case 'delete_past_result': {
        $a = require_role('admin');
        $row = one('SELECT * FROM past_results WHERE id = ? AND deleted_at IS NULL', [(int)($in['id'] ?? 0)]);
        if ($row) {
            run('UPDATE past_results SET deleted_at = NOW(), deleted_by = ? WHERE id = ?', [$a['name'], $row['id']]);
            log_activity($a, 'Outside result removed', "{$row['lifter']} - {$row['meet']}");
        }
        respond(['ok' => true]);
    }

    case 'save_champions_photo': {
        $a = require_role('admin');
        $old = (string)(all_settings()['champions_photo'] ?? '');
        $photo = next_photo($in, 'champions', $old); // also archives the one being replaced or removed
        run("REPLACE INTO settings(k,v) VALUES('champions_photo', ?)", [$photo]);
        if ($photo !== $old) delete_photo($old);
        log_activity($a, 'Champions team photo updated');
        respond(['ok' => true]);
    }

    case 'backup': {
        $a = require_role('admin');
        log_activity($a, 'Database backup downloaded');
        header('Content-Type: application/sql; charset=utf-8');
        header('Content-Disposition: attachment; filename="powerlift-backup-' . date('Y-m-d') . '.sql"');
        header('Cache-Control: no-store');
        echo sql_dump($pdo);
        exit;
    }

    default:
        feature_action($action, $in, $pdo); // answers and exits when it knows the action
        fail('Unknown action.', 404);
    }
} catch (PDOException $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    error_log('Powerlift DB error: ' . $e->getMessage());
    fail('Something went wrong on the server. Please try again.', 500);
}
