<?php
declare(strict_types=1);

/*
 * Competition organizers, approvals, payment records, health forms, announcements,
 * restoring removed records, reading ID documents (OCR) and PayMongo.
 * Included by lib.php.
 */

const ORGANIZER_LEVELS = [1 => 'Staff', 2 => 'Manager'];
const ADMIN_LEVEL = 3;
const LEVEL_NAMES = [1 => 'organizer', 2 => 'organizer manager', 3 => 'admin']; // who a request is waiting for
const HEALTH_QUESTIONS = [
    'heart'     => 'A heart condition, or a doctor told you to limit physical activity',
    'pressure'  => 'High blood pressure',
    'chest'     => 'Chest pain during exercise',
    'faint'     => 'Fainting, dizziness or seizures',
    'breathing' => 'Asthma or another breathing problem',
    'diabetes'  => 'Diabetes',
    'injury'    => 'An injury or surgery in the last 12 months',
    'joint'     => 'A back, bone or joint problem that lifting could make worse',
    'pregnant'  => 'Pregnancy',
];
/* Records that are hidden instead of erased, with what the Archive page calls them. */
const RESTORABLE = [
    'events' => 'Event', 'news' => 'News post', 'champions' => 'Champion', 'past_results' => 'Outside result',
    'lifter_records' => 'Verified result', 'users__lifter' => 'Lifter account',
];
const OCR_SCRIPT = __DIR__ . '/tools/read-document.ps1';

/* ---------- Access ---------- */
function access_level(array $u): int
{
    return $u['role'] === 'admin' ? ADMIN_LEVEL : ($u['role'] === 'organizer' ? (int)$u['level'] : 0);
}
function is_staff(?array $u): bool
{
    return $u !== null && in_array($u['role'], ['admin', 'organizer'], true);
}
/** The admin reaches every event; an organizer only the events assigned to them. */
function manages_event(array $u, mixed $organizerId): bool
{
    return $u['role'] === 'admin' || ($u['role'] === 'organizer' && $organizerId !== null && (int)$u['id'] === (int)$organizerId);
}
function event_organizer(?int $eventId): ?int
{
    if (!$eventId) return null;
    $st = db()->prepare('SELECT organizer_id FROM events WHERE id = ?');
    $st->execute([$eventId]);
    $id = $st->fetchColumn();
    return $id ? (int)$id : null;
}
/** A notice for the admin and for the organizer of that event. */
function notify_staff(?int $eventId, string $title, string $body, string $link, string $about = ''): void
{
    notify_admin($title, $body, $link, $about);
    if ($organizer = event_organizer($eventId)) notify('organizer', $organizer, $title, $body, $link, $about);
}

/* ---------- Payment records: rows are only added ---------- */
function record_payment(PDO $pdo, int $registrationId, string $kind, string $reference, string $by, ?int $requestId = null): void
{
    $st = $pdo->prepare('SELECT r.event_id, r.fee, r.payment_method, r.paid_via, u.name FROM registrations r JOIN users__lifter u ON u.id = r.lifter_id WHERE r.id = ?');
    $st->execute([$registrationId]);
    if (!($r = $st->fetch())) return;
    $method = PAID_VIA[$r['paid_via']] ?? $r['payment_method'];
    $pdo->prepare('INSERT INTO payment_transactions(registration_id,event_id,request_id,kind,amount,method,reference,lifter_name,recorded_by) VALUES(?,?,?,?,?,?,?,?,?)')
        ->execute([$registrationId, $r['event_id'], $requestId, $kind, $r['fee'], $method, mb_substr($reference, 0, 100), $r['name'], mb_substr($by, 0, 80)]);
}

/* ---------- Approvals ---------- */
/**
 * The access levels that must approve, in order. 1 organizer, 2 organizer manager, 3 admin.
 * Status and ID changes take one more person. Money takes the levels above whoever asked.
 */
function approval_chain(string $kind, int $requesterLevel): array
{
    if ($kind === 'status' || $kind === 'id') return [$requesterLevel === 0 ? 1 : 2]; // 0: a lifter asked
    return match ($requesterLevel) { 1 => [2, 3], 2 => [3], default => [2] };
}
/** Whether this person may decide the next step. Nobody approves their own request, or the same one twice. */
function can_approve(array $u, array $request, int $need, mixed $organizerId, array $steps): bool
{
    if ($u['role'] === $request['requester_role'] && (int)$u['id'] === (int)$request['requester_id']) return false;
    foreach ($steps as $s) {
        if ($s['approver_role'] === $u['role'] && (int)$s['approver_id'] === (int)$u['id']) return false;
    }
    $level = access_level($u);
    $money = $request['kind'] === 'refund' || $request['kind'] === 'reversal';
    if ($money ? $level !== $need : $level < $need) return false;
    if ($u['role'] === 'admin' || $request['kind'] === 'id') return true;
    if ($level >= 2) return manager_covers((int)$u['id'], $organizerId === null ? null : (int)$organizerId);
    return $organizerId !== null && (int)$organizerId === (int)$u['id'];
}
/** The events a manager may approve for: their own, those without an organizer, and those run by Staff. */
const MANAGER_EVENTS = '(e.organizer_id = ? OR e.organizer_id IS NULL OR e.organizer_id IN (SELECT id FROM users__organizer WHERE level < 2))';
function manager_covers(int $managerId, ?int $organizerId): bool
{
    if ($organizerId === null || $organizerId === $managerId) return true;
    $st = db()->prepare('SELECT level FROM users__organizer WHERE id = ?');
    $st->execute([$organizerId]);
    return (int)$st->fetchColumn() < 2;
}
/** Requests this person can see, newest first, each with its decisions and what it is waiting for. */
function requests_for(PDO $pdo, ?array $user): array
{
    if (!$user) return [];
    $where = '';
    $params = [];
    if ($user['role'] === 'lifter') {
        $where = 'WHERE q.lifter_id = ?';
        $params = [$user['id']];
    } elseif ($user['role'] === 'organizer') {
        $where = 'WHERE ' . ((int)$user['level'] >= 2 ? MANAGER_EVENTS : 'e.organizer_id = ?');
        $params = [$user['id']];
    }
    $st = $pdo->prepare("SELECT q.*, e.name AS event_name, e.organizer_id, u.name AS lifter_name FROM approval_requests q
        LEFT JOIN events e ON e.id = q.event_id LEFT JOIN users__lifter u ON u.id = q.lifter_id $where ORDER BY q.id DESC LIMIT 100");
    $st->execute($params);
    $steps = $pdo->prepare('SELECT * FROM approval_steps WHERE request_id = ? ORDER BY id');
    $list = [];
    foreach ($st->fetchAll() as $q) {
        $steps->execute([$q['id']]);
        $done = $steps->fetchAll();
        $chain = approval_chain($q['kind'], (int)$q['requester_level']);
        $need = $q['state'] === 'Pending' ? ($chain[count($done)] ?? null) : null;
        $list[] = [
            'id' => (string)$q['id'], 'kind' => $q['kind'], 'regId' => (string)($q['registration_id'] ?? ''), 'lifter' => (string)$q['lifter_name'],
            'event' => (string)$q['event_name'], 'newStatus' => $q['new_status'], 'amount' => (int)$q['amount'], 'reason' => $q['reason'],
            'state' => $q['state'], 'by' => $q['requester_name'], 'at' => $q['created_at'], 'needed' => count($chain),
            'waitingFor' => $need === null ? '' : LEVEL_NAMES[$need],
            'canApprove' => $need !== null && is_staff($user) && can_approve($user, $q, $need, $q['organizer_id'], $done),
            'steps' => $user['role'] === 'lifter' ? [] : array_map(fn($s) => ['by' => $s['approver_name'], 'level' => LEVEL_NAMES[(int)$s['level']] ?? '', 'decision' => $s['decision'], 'note' => $s['note'], 'at' => $s['created_at']], $done),
        ];
    }
    return $list;
}

/* ---------- Health form ---------- */
function medical_data(int $lifterId): ?array
{
    $st = db()->prepare('SELECT * FROM medical_surveys WHERE lifter_id = ?');
    $st->execute([$lifterId]);
    if (!($m = $st->fetch())) return null;
    return ['answers' => json_decode($m['answers'], true) ?: [], 'medications' => $m['medications'], 'allergies' => $m['allergies'], 'details' => $m['details'], 'updatedAt' => $m['updated_at']];
}

/* ---------- Announcements ---------- */
function announcements_for(PDO $pdo, ?array $user): array
{
    if (!$user) return [];
    $where = '';
    $params = [];
    if ($user['role'] === 'lifter') {
        $where = "WHERE a.event_id IS NULL OR a.event_id IN (SELECT event_id FROM registrations WHERE lifter_id = ? AND status NOT IN ('Rejected','Cancelled'))";
        $params = [$user['id']];
    } elseif ($user['role'] === 'organizer') {
        $where = 'WHERE e.organizer_id = ?';
        $params = [$user['id']];
    }
    $st = $pdo->prepare("SELECT a.*, e.name AS event_name FROM announcements a LEFT JOIN events e ON e.id = a.event_id $where ORDER BY a.id DESC LIMIT 30");
    $st->execute($params);
    return array_map(fn($a) => ['id' => (string)$a['id'], 'eventId' => (string)($a['event_id'] ?? ''), 'event' => (string)$a['event_name'], 'title' => $a['title'], 'body' => $a['body'], 'by' => $a['author_name'], 'at' => $a['created_at']], $st->fetchAll());
}

/* ---------- Removed records (hidden, not erased) ---------- */
function removed_records(PDO $pdo): array
{
    $sql = "SELECT 'events' AS t, id, name AS label, deleted_by, deleted_at, delete_reason AS reason FROM events WHERE deleted_at IS NOT NULL
        UNION ALL SELECT 'news', id, title, deleted_by, deleted_at, '' FROM news WHERE deleted_at IS NOT NULL
        UNION ALL SELECT 'champions', id, name, deleted_by, deleted_at, '' FROM champions WHERE deleted_at IS NOT NULL
        UNION ALL SELECT 'past_results', id, CONCAT(lifter, ' - ', meet), deleted_by, deleted_at, '' FROM past_results WHERE deleted_at IS NOT NULL
        UNION ALL SELECT 'lifter_records', x.id, CONCAT(u.name, ' - ', x.meet_name), x.deleted_by, x.deleted_at, '' FROM lifter_records x JOIN users__lifter u ON u.id = x.lifter_id WHERE x.deleted_at IS NOT NULL
        UNION ALL SELECT 'users__lifter', id, CONCAT(name, ' (', email, ')'), deleted_by, deleted_at, '' FROM users__lifter WHERE deleted_at IS NOT NULL
        ORDER BY deleted_at DESC";
    return array_map(fn($r) => ['table' => $r['t'], 'id' => (string)$r['id'], 'kind' => RESTORABLE[$r['t']], 'name' => $r['label'], 'by' => $r['deleted_by'], 'at' => $r['deleted_at'], 'reason' => $r['reason']], $pdo->query($sql)->fetchAll());
}

/* ---------- Checking ID documents: the OCR built into Windows plus automatic checks. Nothing leaves this computer ---------- */
// The checks only point the admin to what to look at; the admin still decides. They cannot prove that a document is genuine.
const EDITING_APPS = ['Adobe Photoshop', 'Photoshop', 'GIMP', 'Canva', 'PicsArt', 'Picsart', 'Snapseed', 'Photopea', 'Lightroom',
    'Paint.NET', 'Pixlr', 'Fotor', 'Affinity Photo', 'Meitu', 'Remini', 'PhotoDirector'];
const BLURRY_BELOW = 50;   // sharpness of the picture scaled to 1000 px: clear text measures in the hundreds or more
const SMALL_PHOTO = 700;   // pixels on the longer side
const FEW_WORDS = 8;       // fewer words read than this: hard to read, or not a document

function ocr_available(): bool
{
    return PHP_OS_FAMILY === 'Windows' && is_file(OCR_SCRIPT) && function_exists('shell_exec');
}
/** What the reader found in a stored ID file: text, words, size and sharpness. Null when it could not be read. */
function ocr_read(string $storedName): ?array
{
    $name = basename($storedName);
    $path = EVIDENCE_DIR . '/' . $name;
    if (!ocr_available() || !preg_match('/^[a-f0-9]+\.(jpg|png|webp|pdf)\z/', $name) || !is_file($path)) return null;
    $out = (string)shell_exec('powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -File ' . escapeshellarg(str_replace('/', '\\', OCR_SCRIPT))
        . ' -Path ' . escapeshellarg(str_replace('/', '\\', $path)) . ' 2>NUL');
    $data = json_decode(trim((string)preg_replace('/^\xEF\xBB\xBF/', '', $out)), true);
    if (!is_array($data) || !isset($data['text'])) return null;
    $small = fn($v) => max(0, min(65535, (int)$v));
    return ['text' => mb_substr((string)$data['text'], 0, 4000), 'words' => $small($data['words'] ?? 0), 'width' => $small($data['width'] ?? 0),
        'height' => $small($data['height'] ?? 0), 'sharpness' => round((float)($data['sharpness'] ?? 0), 1)];
}
/** A stored file's fingerprint (the same file twice has the same one) and the editing program named inside it ('' when none). */
function file_marks(string $path): array
{
    if (!is_file($path)) return ['', ''];
    $size = (int)filesize($path);
    // Programs write their name in the file's details: near the start of a photo, near the end of a PDF.
    $data = (string)file_get_contents($path, false, null, 0, 65536);
    if ($size > 65536) $data .= (string)file_get_contents($path, false, null, max(65536, $size - 65536));
    $app = '';
    foreach (EDITING_APPS as $name) {
        if (str_contains($data, $name)) { $app = $name; break; }
    }
    return [hash_file('sha256', $path), $app];
}
/** Reads and checks the lifter's ID files that have not been read yet (or all of them again). */
function ocr_lifter(PDO $pdo, int $lifterId, bool $again = false): void
{
    $st = $pdo->prepare('SELECT id, stored_name FROM identity_files WHERE lifter_id = ?' . ($again ? '' : ' AND ocr_at IS NULL'));
    $st->execute([$lifterId]);
    foreach ($st->fetchAll() as $f) {
        [$hash, $app] = file_marks(EVIDENCE_DIR . '/' . basename($f['stored_name']));
        $pdo->prepare('UPDATE identity_files SET file_hash = ?, edited_with = ? WHERE id = ?')->execute([$hash, $app, $f['id']]);
        $read = ocr_read($f['stored_name']);
        if ($read === null) continue;
        $pdo->prepare('UPDATE identity_files SET ocr_text = ?, word_count = ?, img_width = ?, img_height = ?, sharpness = ?, ocr_at = NOW() WHERE id = ?')
            ->execute([$read['text'], $read['words'], $read['width'], $read['height'], $read['sharpness'], $f['id']]);
    }
}
function plain_words(string $s): string
{
    $ascii = function_exists('iconv') ? (string)@iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $s) : $s;
    return ' ' . trim((string)preg_replace('/[^A-Z0-9]+/', ' ', strtoupper($ascii))) . ' ';
}
/** A date written on a document (2027/01/05, 01/05/2027, 05 JAN 2027, January 5, 2027) as Y-m-d, or null. */
function document_date(string $s): ?string
{
    $s = strtoupper($s);
    $months = ['JAN' => 1, 'FEB' => 2, 'MAR' => 3, 'APR' => 4, 'MAY' => 5, 'JUN' => 6, 'JUL' => 7, 'AUG' => 8, 'SEP' => 9, 'OCT' => 10, 'NOV' => 11, 'DEC' => 12];
    $make = fn($y, $m, $d) => checkdate((int)$m, (int)$d, (int)$y) ? sprintf('%04d-%02d-%02d', $y, $m, $d) : null;
    if (preg_match('/\b(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})\b/', $s, $m)) return $make($m[1], $m[2], $m[3]);
    if (preg_match('/\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})\b/', $s, $m)) return (int)$m[1] > 12 ? $make($m[3], $m[2], $m[1]) : $make($m[3], $m[1], $m[2]);
    if (preg_match('/\b(\d{1,2})\s*([A-Z]{3})[A-Z]*\.?,?\s*(\d{4})\b/', $s, $m) && isset($months[$m[2]])) return $make($m[3], $months[$m[2]], $m[1]);
    if (preg_match('/\b([A-Z]{3})[A-Z]*\.?\s*(\d{1,2}),?\s*(\d{4})\b/', $s, $m) && isset($months[$m[1]])) return $make($m[3], $months[$m[1]], $m[2]);
    return null;
}
/** The expiry date written on an ID ("Expiration Date", "Valid until"...), or null when none was found. */
function document_expiry(string $text): ?string
{
    if (!preg_match_all('/(?:EXPIR\w*|VALID\s+(?:UNTIL|THRU|THROUGH))(?:\s*DATE)?\s*[:.]?\s*([^\n]{0,30}(?:\n[^\n]{0,30})?)/i', $text, $m)) return null;
    foreach ($m[1] as $chunk) {
        if ($date = document_date($chunk)) return $date;
    }
    return null;
}
/** Numbers that identify a document (ID or registry numbers). Dates and mobile numbers are left out. */
function document_numbers(string $text): array
{
    preg_match_all('/[A-Z0-9][A-Z0-9\-]{6,}[A-Z0-9]/', strtoupper($text), $m);
    $numbers = [];
    foreach ($m[0] as $token) {
        $plain = str_replace('-', '', $token);
        if (preg_match_all('/\d/', $plain) < 8) continue;
        if (preg_match('/^(\d{4})-?(\d{2})-?(\d{2})$/', $token, $d) && checkdate((int)$d[2], (int)$d[3], (int)$d[1])) continue;
        if (preg_match('/^(\d{2})-?(\d{2})-?(\d{4})$/', $token, $d) && (checkdate((int)$d[1], (int)$d[2], (int)$d[3]) || checkdate((int)$d[2], (int)$d[1], (int)$d[3]))) continue;
        if (preg_match('/^(?:09|639)\d{9}$/', $plain)) continue;
        $numbers[$plain] = true;
    }
    return array_keys($numbers);
}
/**
 * The automatic checks on one ID file: does it name this lifter and their birthday, is it the right kind of document,
 * is it readable, clear and big enough, was it saved by an editing program, has the ID expired, and is the same file
 * or ID number on another account. Each is ['label', 'ok', 'note'].
 */
function document_checks(array $lifter, array $f, array $others): array
{
    $text = (string)$f['ocr_text'];
    $words = plain_words($text);
    $isProof = $f['label'] === 'Past competition proof';
    $checks = [];
    $add = function (string $label, bool $ok, string $good, string $bad) use (&$checks): void {
        $checks[] = ['label' => $label, 'ok' => $ok, 'note' => $ok ? $good : $bad];
    };
    $parts = array_filter(explode(' ', trim(plain_words($lifter['name']))), fn($p) => strlen($p) > 1);
    $found = array_filter($parts, fn($p) => str_contains($words, " $p "));
    $add('Name', $parts !== [] && count($found) === count($parts), 'Name found', 'Name not found');
    if (!$isProof && !empty($lifter['birthdate'])) {
        $time = strtotime($lifter['birthdate']);
        $forms = array_map(fn($form) => plain_words(date($form, $time)), ['F j Y', 'F d Y', 'M j Y', 'M d Y', 'j F Y', 'd F Y', 'j M Y', 'd M Y', 'm d Y', 'd m Y', 'Y m d']);
        $add('Birthday', (bool)array_filter($forms, fn($form) => str_contains($words, $form)), 'Birthday found', 'Birthday not found');
    }
    $keywords = match ($f['label']) {
        'Birth certificate (PSA)' => ['LIVE BIRTH', 'BIRTH CERTIFICATE', 'STATISTICS AUTHORITY', 'CIVIL REGISTR'], // not just "BIRTH": every ID says "Date of Birth"
        'Valid government ID' => ['REPUBLIC OF THE PHILIPPINES', 'PAMBANSANG', 'PHILIPPINE IDENTIFICATION', 'LICENSE', 'PASSPORT', 'UMID', 'IDENTIFICATION', 'VOTER', 'STUDENT'],
        default => ['POWERLIFT', 'SQUAT', 'DEADLIFT', 'BENCH', 'CHAMPIONSHIP', 'CERTIFICATE'],
    };
    $add('Document type', (bool)array_filter($keywords, fn($k) => str_contains($words, $k)), 'Document type matches', 'Document type not recognised');
    $add('Readable', (int)$f['word_count'] >= FEW_WORDS, 'Text is readable', 'Little text could be read');
    if ($f['sharpness'] !== null) $add('Sharpness', (float)$f['sharpness'] >= BLURRY_BELOW, 'Picture is clear', 'Picture looks blurry');
    if ((int)$f['img_width'] > 0) {
        $add('Size', max((int)$f['img_width'], (int)$f['img_height']) >= SMALL_PHOTO, 'Picture size is fine', "Picture is small ({$f['img_width']} × {$f['img_height']})");
    }
    $add('Editing', $f['edited_with'] === '', 'No editing program found', "Saved by {$f['edited_with']}");
    if ($f['label'] === 'Valid government ID' && ($expiry = document_expiry($text)) !== null) {
        $on = date('j M Y', strtotime($expiry));
        $add('Expiry', $expiry >= date('Y-m-d'), "Valid until $on", "Expired on $on");
    }
    if (!$isProof) { // a result sheet may rightly list several lifters
        $numbers = document_numbers($text);
        $same = [];
        foreach ($others as $o) {
            if ($o['label'] === 'Past competition proof') continue;
            $sameFile = $f['file_hash'] !== '' && $o['file_hash'] === $f['file_hash'];
            if ($sameFile || ($numbers && array_intersect($numbers, document_numbers((string)$o['ocr_text'])))) $same[$o['lifter_name'] ?: $o['lifter_email']] = true;
        }
        $add('Other accounts', !$same, 'Not used by another account', 'Same file or ID number on ' . implode(', ', array_keys($same)) . '’s account');
    }
    return $checks;
}
/** Every ID file of a lifter with its read text and checks, for the admin. */
function document_reports(PDO $pdo, array $lifter): array
{
    $all = $pdo->query('SELECT f.*, u.name AS lifter_name, u.email AS lifter_email FROM identity_files f JOIN users__lifter u ON u.id = f.lifter_id ORDER BY f.id')->fetchAll();
    $others = array_filter($all, fn($f) => (int)$f['lifter_id'] !== (int)$lifter['id']);
    $mine = array_filter($all, fn($f) => (int)$f['lifter_id'] === (int)$lifter['id']);
    return array_values(array_map(fn($f) => ['id' => (string)$f['id'], 'label' => $f['label'], 'readAt' => $f['ocr_at'] ?? '', 'text' => (string)$f['ocr_text'],
        'checks' => $f['ocr_at'] ? document_checks($lifter, $f, $others) : null], $mine));
}
/* ---------- Practice online payment: GCash, Maya and card are simulated while PayMongo has no key. No real money moves ---------- */
const PRACTICE_APPS = ['gcash' => 'GCash', 'maya' => 'Maya'];
const PAID_VIA = ['paymongo' => 'PayMongo (online)', 'venue' => 'Cash at venue',
    'gcash' => 'GCash (practice)', 'maya' => 'Maya (practice)', 'card' => 'Card (practice)'];

function practice_payments(): bool
{
    return !paymongo_ready();
}
/** This computer's address on the network, so a phone can open the practice wallet. '' when it cannot be found. */
function lan_ip(): string
{
    $socket = @stream_socket_client('udp://192.0.2.1:9', $errorNumber, $errorText, 1); // no packet is sent for a UDP "connect"
    if ($socket) {
        $name = (string)@stream_socket_get_name($socket, false);
        fclose($socket);
        if (preg_match('/^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/', $name, $m) && !str_starts_with($m[1], '127.') && $m[1] !== '0.0.0.0') return $m[1];
    }
    $ip = (string)@gethostbyname((string)@gethostname());
    return filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4) && !str_starts_with($ip, '127.') ? $ip : '';
}
/** This site's address as a phone on the same network can open it, ending with a slash. */
function site_base(): string
{
    $host = (string)($_SERVER['HTTP_HOST'] ?? 'localhost');
    if (!preg_match('/^[A-Za-z0-9.\-]+(:\d{1,5})?$/', $host)) $host = 'localhost';
    $name = strtolower((string)preg_replace('/:\d+$/', '', $host));
    $port = preg_match('/:(\d+)$/', $host, $m) ? ':' . $m[1] : '';
    if (($name === 'localhost' || str_starts_with($name, '127.')) && ($ip = lan_ip()) !== '') $host = $ip . $port;
    $folder = rtrim(str_replace('\\', '/', dirname((string)($_SERVER['SCRIPT_NAME'] ?? '/api.php'))), '/');
    return (is_https() ? 'https' : 'http') . '://' . $host . $folder . '/';
}
/** False when a phone could not open the address (it still says localhost). */
function base_reachable(string $base): bool
{
    $host = strtolower((string)parse_url($base, PHP_URL_HOST));
    return $host !== '' && $host !== 'localhost' && !str_starts_with($host, '127.') && $host !== '[::1]';
}

/* ---------- PayMongo (online payment). The secret key is a line the organizer adds to config.php ---------- */
function paymongo_key(): string
{
    return defined('PAYMONGO_SECRET_KEY') ? trim((string)constant('PAYMONGO_SECRET_KEY')) : '';
}
function paymongo_ready(): bool
{
    return str_starts_with(paymongo_key(), 'sk_') && function_exists('curl_init');
}
/** One call to the PayMongo API. Throws RuntimeException with PayMongo's own message when it refuses. */
function paymongo(string $method, string $path, ?array $body = null): array
{
    $curl = curl_init('https://api.paymongo.com/v1' . $path);
    curl_setopt_array($curl, [
        CURLOPT_RETURNTRANSFER => true, CURLOPT_CUSTOMREQUEST => $method, CURLOPT_TIMEOUT => 20,
        CURLOPT_USERPWD => paymongo_key() . ':', CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Accept: application/json'],
    ] + ($body === null ? [] : [CURLOPT_POSTFIELDS => json_encode($body)]));
    $reply = curl_exec($curl);
    $code = (int)curl_getinfo($curl, CURLINFO_HTTP_CODE);
    $error = curl_error($curl);
    curl_close($curl);
    if ($reply === false) throw new RuntimeException("Cannot reach PayMongo: $error");
    $data = json_decode((string)$reply, true) ?: [];
    if ($code >= 300) throw new RuntimeException((string)($data['errors'][0]['detail'] ?? "PayMongo answered with error $code."));
    return $data;
}
