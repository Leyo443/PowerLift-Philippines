<?php
declare(strict_types=1);

/*
 * Actions for approvals, organizers, restoring, health forms, announcements, document reading and online
 * payment. Included by api.php, which has already checked the CSRF token.
 */

/** Admin and the managers who can see this event are told that something waits for them. */
function notify_approvers(?int $eventId, string $title, string $body): void
{
    notify_admin($title, $body, 'admin/approvals');
    $organizer = event_organizer($eventId);
    foreach (run("SELECT id FROM users__organizer WHERE level >= 2 AND status = 'active'")->fetchAll(PDO::FETCH_COLUMN) as $id) {
        if (manager_covers((int)$id, $organizer)) notify('organizer', (int)$id, $title, $body, 'admin/approvals');
    }
}
/** Records a request that another person has to approve. */
function ask_approval(array $who, int $level, string $kind, string $reason, ?array $entry, ?int $lifterId, string $newStatus = ''): void
{
    $regId = $entry ? (int)$entry['id'] : null;
    $waiting = $regId ? one("SELECT 1 FROM approval_requests WHERE registration_id = ? AND state = 'Pending'", [$regId])
        : one("SELECT 1 FROM approval_requests WHERE lifter_id = ? AND kind = 'id' AND state = 'Pending'", [$lifterId]);
    if ($waiting) fail('A request for this is already waiting for approval.');
    run('INSERT INTO approval_requests(kind,registration_id,lifter_id,event_id,new_status,amount,reason,requester_role,requester_id,requester_name,requester_level) VALUES(?,?,?,?,?,?,?,?,?,?,?)', [
        $kind, $regId, $entry ? $entry['lifter_id'] : $lifterId, $entry ? $entry['event_id'] : null, $newStatus,
        in_array($kind, ['refund', 'reversal'], true) ? (int)$entry['fee'] : 0, $reason, $who['role'], $who['id'], $who['name'], $level,
    ]);
    $about = $entry ? "{$entry['lifter_name']} - {$entry['meet_name']}" : 'ID check';
    log_activity($who, 'Approval requested', ucfirst($kind) . ": $about. $reason");
    notify_approvers($entry ? (int)$entry['event_id'] : null, 'Waiting for approval', "{$who['name']} asked for a " . ($kind === 'status' ? 'status change' : ($kind === 'id' ? 'ID re-check' : $kind)) . ": $about.");
}
/** Carries out a request once every needed level has approved it. Call inside a transaction. */
function apply_request(PDO $pdo, array $q, string $by): void
{
    if ($q['kind'] === 'id') {
        run("UPDATE users__lifter SET id_status = 'rejected', id_note = ? WHERE id = ?", [mb_substr($q['reason'], 0, 255), $q['lifter_id']]);
        notify_lifter((int)$q['lifter_id'], 'ID check reopened', mb_substr("{$q['reason']} Please send your proof again.", 0, 255), 'account/profile');
        return;
    }
    $r = entry_label((int)$q['registration_id']);
    if ($q['kind'] === 'status') {
        $new = $q['new_status'];
        if ($r['status'] === 'Cancelled') fail('This entry is already cancelled.');
        $ev = one('SELECT * FROM events WHERE id = ? FOR UPDATE', [$r['event_id']]);
        if ($r['status'] === 'Rejected' && !in_array($new, ['Rejected', 'Cancelled'], true)) { // it takes a slot again
            require_slot($ev, $r['sex']);
            if (one("SELECT 1 FROM registrations WHERE event_id = ? AND lifter_id = ? AND id != ? AND status NOT IN ('Rejected','Cancelled')", [$r['event_id'], $r['lifter_id'], $r['id']])) {
                fail('This lifter already has another active entry for the meet.');
            }
        }
        if ($new === 'Approved') check_approval($pdo, $r);
        run('UPDATE registrations SET status = ?, note = ? WHERE id = ?', [$new, $new === 'Rejected' ? $q['reason'] : '', $r['id']]);
        notify_lifter((int)$r['lifter_id'], 'Entry updated', "Your entry for {$r['meet_name']} is now $new.", 'account');
        return;
    }
    if (!$r['payment_verified']) fail('This entry has no recorded payment any more.');
    record_payment($pdo, (int)$r['id'], $q['kind'], $r['payment_reference'], $by, (int)$q['id']);
    run("UPDATE registrations SET payment_verified = 0, payment_verified_at = NULL, paid_via = '', payment_reference = '', pay_token = '' WHERE id = ?", [$r['id']]);
    notify_lifter((int)$r['lifter_id'], $q['kind'] === 'refund' ? 'Refund approved' : 'Payment reversed',
        $q['kind'] === 'refund' ? "Your refund of PHP {$r['fee']} for {$r['meet_name']} was approved." : "A payment recorded for {$r['meet_name']} was reversed.", 'account');
}
/* ---------- Practice online payment (no real money) ---------- */
/** The signed-in lifter's entry, while it can still be paid online. */
function practice_entry(array $u, int $id): array
{
    if (!practice_payments()) fail('This site takes real payments through PayMongo. Use Pay online.');
    $r = own_open_entry($u, $id);
    if (in_array($r['status'], ['Rejected', 'Cancelled'], true)) fail('This entry is closed, so it cannot be paid.');
    if ($r['payment_verified']) fail('This entry is already paid.');
    if (event_row((int)$r['event_id'])['cancelled_at'] !== null) fail('This event was cancelled.');
    if ((int)$r['fee'] < 1) fail('There is nothing to pay for this event.');
    return $r;
}
/** Records a practice payment once. Safe to call again: a paid entry is left as it is. */
function practice_pay(PDO $pdo, int $regId, string $via, string $reference): void
{
    if (!practice_payments()) fail('This site takes real payments through PayMongo.');
    $pdo->beginTransaction();
    $r = one('SELECT r.*, u.name AS lifter_name, e.name AS meet_name, e.date AS meet_date, e.cancelled_at FROM registrations r
        JOIN users__lifter u ON u.id = r.lifter_id JOIN events e ON e.id = r.event_id WHERE r.id = ? FOR UPDATE', [$regId]);
    if (!$r) fail('Registration not found.', 404);
    if (!$r['payment_verified']) {
        if (in_array($r['status'], ['Rejected', 'Cancelled'], true) || $r['cancelled_at'] !== null || is_past($r['meet_date'])) fail('This entry is closed, so it cannot be paid.');
        if ((int)$r['fee'] < 1) fail('There is nothing to pay for this event.');
        mark_paid($pdo, $regId, $reference, $via);
        record_payment($pdo, $regId, 'payment', $reference, $r['lifter_name']);
        log_activity(['role' => 'lifter', 'id' => $r['lifter_id'], 'name' => $r['lifter_name']], 'Online payment (practice)', "{$r['meet_name']} · " . PAID_VIA[$via]);
        notify_lifter((int)$r['lifter_id'], 'Payment confirmed', "Your payment for {$r['meet_name']} was received.", 'account');
        notify_staff((int)$r['event_id'], 'Online payment received', "{$r['lifter_name']} paid for {$r['meet_name']} (" . PAID_VIA[$via] . ').', 'admin/payments');
    }
    $pdo->commit();
}
/** The entry a practice wallet link belongs to. The link itself is the permission, as in a real wallet app. */
function wallet_entry(string $token): array
{
    $r = preg_match('/^[a-f0-9]{24}\z/', $token) ? one('SELECT r.*, e.name AS meet_name, e.date AS meet_date, e.cancelled_at FROM registrations r
        JOIN events e ON e.id = r.event_id WHERE r.pay_token IN (?, ?)', ["demo:gcash:$token", "demo:maya:$token"]) : null;
    if (!$r) fail('This payment link does not work. Go back to Powerlift Philippines and start the payment again.', 404);
    return $r + ['app' => explode(':', $r['pay_token'])[1]];
}
/** What the practice wallet page shows. */
function wallet_info(string $token): array
{
    $r = wallet_entry($token);
    $closed = in_array($r['status'], ['Rejected', 'Cancelled'], true) || $r['cancelled_at'] !== null || is_past($r['meet_date']) || !practice_payments();
    return ['ok' => true, 'state' => $r['payment_verified'] ? 'paid' : ($closed ? 'closed' : 'ready'), 'app' => $r['app'], 'appName' => PRACTICE_APPS[$r['app']],
        'amount' => (int)$r['fee'], 'code' => $r['pay_code'], 'event' => $r['meet_name']];
}

function temporary_password(): string
{
    // Follows the same rules as a chosen password: every kind of character, in a random order.
    $kinds = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghjkmnpqrstuvwxyz', '23456789', '!@#$%*?'];
    $chars = [];
    for ($i = 0; $i < 12; $i++) $chars[] = $kinds[$i % 4][random_int(0, strlen($kinds[$i % 4]) - 1)];
    for ($i = 11; $i > 0; $i--) { $j = random_int(0, $i); [$chars[$i], $chars[$j]] = [$chars[$j], $chars[$i]]; }
    return implode('', $chars);
}

function feature_action(string $action, array $in, PDO $pdo): void
{
    switch ($action) {

    /* ---------- Approvals ---------- */
    case 'request_approval': {
        $u = require_staff();
        $kind = text($in, 'kind', 10);
        $reason = text($in, 'reason', 500);
        if (!in_array($kind, ['status', 'refund', 'reversal', 'id'], true)) fail('Unknown request.');
        if (mb_strlen($reason) < 5) fail('Write the reason so the approver understands.');
        $pdo->beginTransaction();
        if ($kind === 'id') {
            if ($u['role'] !== 'admin') fail('Only the admin handles identity checks.', 403);
            $l = one('SELECT id, id_status FROM users__lifter WHERE id = ?', [(int)($in['lifterId'] ?? 0)]);
            if (!$l || $l['id_status'] !== 'verified') fail('Only a verified ID check can be reopened.');
            ask_approval($u, access_level($u), $kind, $reason, null, (int)$l['id']);
        } else {
            $r = entry_label((int)($in['regId'] ?? 0));
            require_event(event_row((int)$r['event_id']));
            $new = '';
            if ($kind === 'status') {
                $new = text($in, 'newStatus', 30);
                if (!in_array($r['status'], ['Approved', 'Rejected'], true)) fail('Only an approved or rejected entry needs a change request.');
                if (!in_array($new, ['Approved', 'Rejected', 'For verification', 'Cancelled'], true) || $new === $r['status']) fail('Choose the new status.');
            } elseif (!$r['payment_verified']) {
                fail('There is no recorded payment on this entry.');
            }
            ask_approval($u, access_level($u), $kind, $reason, $r, null, $new);
        }
        $pdo->commit();
        respond(['ok' => true]);
    }

    case 'decide_request': {
        $u = require_staff();
        $approve = !empty($in['approve']);
        $note = text($in, 'note', 300);
        if (!$approve && $note === '') fail('Write why the request is not approved.');
        $pdo->beginTransaction();
        $q = one('SELECT * FROM approval_requests WHERE id = ? FOR UPDATE', [(int)($in['id'] ?? 0)]);
        if (!$q) fail('Request not found.', 404);
        if ($q['state'] !== 'Pending') fail('This request was already decided.');
        $steps = run('SELECT * FROM approval_steps WHERE request_id = ? ORDER BY id', [$q['id']])->fetchAll();
        $chain = approval_chain($q['kind'], (int)$q['requester_level']);
        $need = $chain[count($steps)];
        if (!can_approve($u, $q, $need, event_organizer($q['event_id'] ? (int)$q['event_id'] : null), $steps)) {
            fail('This step is for the ' . LEVEL_NAMES[$need] . ', and nobody can approve their own request.', 403);
        }
        run('INSERT INTO approval_steps(request_id,approver_role,approver_id,approver_name,level,decision,note) VALUES(?,?,?,?,?,?,?)',
            [$q['id'], $u['role'], $u['id'], $u['name'], access_level($u), $approve ? 'Approved' : 'Rejected', $note]);
        $final = !$approve || count($steps) + 1 >= count($chain);
        if ($approve && $final) apply_request($pdo, $q, $u['name']);
        if ($final) {
            run('UPDATE approval_requests SET state = ?, decided_at = NOW() WHERE id = ?', [$approve ? 'Approved' : 'Rejected', $q['id']]);
            if ($q['requester_role'] === 'lifter' && !$approve) notify_lifter((int)$q['requester_id'], 'Request not approved', mb_substr($note, 0, 255), 'account');
            if ($q['requester_role'] !== 'lifter') {
                notify($q['requester_role'], $q['requester_role'] === 'admin' ? null : (int)$q['requester_id'], 'Request ' . ($approve ? 'approved' : 'not approved'), mb_substr("{$q['reason']} " . $note, 0, 255), 'admin/approvals');
            }
        } else {
            notify_approvers($q['event_id'] ? (int)$q['event_id'] : null, 'Waiting for approval', 'A ' . $q['kind'] . ' request needs the ' . LEVEL_NAMES[$chain[count($steps) + 1]] . '.');
        }
        log_activity($u, ($approve ? 'Request approved' : 'Request rejected') . ($final ? '' : ' (step 1)'), ucfirst($q['kind']) . " #{$q['id']}. " . $q['reason']);
        $pdo->commit();
        respond(['ok' => true, 'done' => $final]);
    }

    /* ---------- Restoring removed records ---------- */
    case 'restore_removed': {
        $a = require_role('admin');
        $table = text($in, 'table', 20);
        $id = (int)($in['id'] ?? 0);
        if (!isset(RESTORABLE[$table])) fail('That cannot be restored.');
        $pdo->beginTransaction();
        $row = one("SELECT * FROM $table WHERE id = ? AND deleted_at IS NOT NULL FOR UPDATE", [$id]); // $table is from the list above
        if (!$row) fail('Nothing to restore.', 404);
        $before = $table === 'lifter_records' ? lifter_category($pdo, (int)$row['lifter_id']) : '';
        run("UPDATE $table SET deleted_at = NULL, deleted_by = ''" . ($table === 'events' ? ", delete_reason = ''" : '') . ($table === 'users__lifter' ? ", status = 'active'" : '') . ' WHERE id = ?', [$id]);
        if ($table === 'events') run("UPDATE news SET deleted_at = NULL, deleted_by = '' WHERE event_id = ?", [$id]);
        if ($table === 'lifter_records') apply_category($pdo, (int)$row['lifter_id'], $before);
        log_activity($a, 'Record restored', RESTORABLE[$table] . ': ' . ($row['name'] ?? $row['title'] ?? $row['meet_name'] ?? $row['lifter'] ?? "#$id"));
        $pdo->commit();
        respond(['ok' => true]);
    }

    /* ---------- Organizer accounts (admin) ---------- */
    case 'save_organizer': {
        $a = require_role('admin');
        $id = (int)($in['id'] ?? 0);
        $name = text($in, 'name', 80);
        $email = strtolower(text($in, 'email', 120));
        $level = (int)($in['level'] ?? 0);
        if (!valid_label($name)) fail('Enter the organizer’s name.');
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) fail('Enter a valid email address.');
        if (!isset(ORGANIZER_LEVELS[$level])) fail('Choose Staff or Manager.');
        $taken = find_account($email);
        if ($taken && !($taken['role'] === 'organizer' && (int)$taken['id'] === $id)) fail('Another account already uses that email.');
        $temp = null;
        if ($id) {
            if (!one('SELECT 1 FROM users__organizer WHERE id = ?', [$id])) fail('Organizer not found.', 404);
            run('UPDATE users__organizer SET name = ?, email = ?, level = ? WHERE id = ?', [$name, $email, $level, $id]);
        } else {
            $temp = temporary_password();
            run('INSERT INTO users__organizer(name,email,password_hash,level) VALUES(?,?,?,?)', [$name, $email, password_hash($temp, PASSWORD_DEFAULT), $level]);
        }
        log_activity($a, $id ? 'Organizer updated' : 'Organizer created', "$email · " . ORGANIZER_LEVELS[$level]);
        respond(['ok' => true, 'temporaryPassword' => $temp]);
    }

    case 'organizer_status':
    case 'reset_organizer_password': {
        $a = require_role('admin');
        $o = one('SELECT id, email FROM users__organizer WHERE id = ?', [(int)($in['id'] ?? 0)]);
        if (!$o) fail('Organizer not found.', 404);
        if ($action === 'organizer_status') {
            $active = !empty($in['active']);
            run('UPDATE users__organizer SET status = ? WHERE id = ?', [$active ? 'active' : 'deactivated', $o['id']]);
            log_activity($a, $active ? 'Organizer turned on' : 'Organizer turned off', $o['email']);
            respond(['ok' => true]);
        }
        $temp = temporary_password();
        run('UPDATE users__organizer SET password_hash = ? WHERE id = ?', [password_hash($temp, PASSWORD_DEFAULT), $o['id']]);
        log_activity($a, 'Organizer password reset', $o['email']);
        respond(['ok' => true, 'temporaryPassword' => $temp]);
    }

    /* ---------- Health form ---------- */
    case 'save_medical': {
        $u = require_role('lifter');
        if (!$u['profile_done']) fail('Finish setting up your profile first.');
        $answers = array_values(array_intersect(array_keys(HEALTH_QUESTIONS), array_map('strval', (array)($in['answers'] ?? []))));
        if (empty($in['confirm'])) fail('Please confirm that your health answers are true.');
        run('REPLACE INTO medical_surveys(lifter_id,answers,medications,allergies,details,updated_at) VALUES(?,?,?,?,?,NOW())',
            [$u['id'], json_encode($answers), text($in, 'medications', 300), text($in, 'allergies', 300), text($in, 'details', 600)]);
        log_activity($u, 'Health form saved', $u['email']);
        respond(['ok' => true]);
    }

    /* ---------- Announcements ---------- */
    case 'send_announcement': {
        $u = require_staff(2);
        $eventId = (int)($in['eventId'] ?? 0);
        $title = text($in, 'title', 120);
        $body = text($in, 'body', 1000);
        if (mb_strlen($title) < 3 || mb_strlen($body) < 5) fail('Write a title and a message.');
        if ($eventId) require_event(event_row($eventId), 2);
        elseif ($u['role'] !== 'admin') fail('Choose one of your events.');
        $pdo->beginTransaction();
        run('INSERT INTO announcements(event_id,title,body,author_role,author_id,author_name) VALUES(?,?,?,?,?,?)', [$eventId ?: null, $title, $body, $u['role'], $u['id'], $u['name']]);
        $to = $eventId
            ? run("SELECT DISTINCT lifter_id FROM registrations WHERE event_id = ? AND status NOT IN ('Rejected','Cancelled')", [$eventId])->fetchAll(PDO::FETCH_COLUMN)
            : run("SELECT id FROM users__lifter WHERE status = 'active'")->fetchAll(PDO::FETCH_COLUMN);
        foreach ($to as $lifterId) notify_lifter((int)$lifterId, $title, mb_substr($body, 0, 255), 'account');
        log_activity($u, 'Announcement sent', "$title · " . count($to) . ' lifter(s)');
        $pdo->commit();
        respond(['ok' => true, 'sent' => count($to)]);
    }

    /* ---------- Reading ID documents ---------- */
    case 'read_documents': {
        require_role('admin');
        if (!ocr_available()) fail('Text reading is only available when the site runs on Windows.');
        $l = one('SELECT id FROM users__lifter WHERE id = ?', [(int)($in['id'] ?? 0)]);
        if (!$l) fail('Lifter not found.', 404);
        ocr_lifter($pdo, (int)$l['id'], true);
        respond(['ok' => true]);
    }

    /* ---------- Online payment (PayMongo) ---------- */
    case 'paymongo_checkout': {
        $u = require_role('lifter');
        if (!paymongo_ready()) fail('Online payment is not set up yet. Pay at the venue.');
        $r = own_open_entry($u, (int)($in['id'] ?? 0));
        if (!in_array($r['status'], ['For verification', 'Approved', 'Evidence needed'], true)) fail('This entry is closed.');
        if ($r['payment_verified']) fail('This entry is already paid.');
        if (event_row((int)$r['event_id'])['cancelled_at'] !== null) fail('This event was cancelled.');
        if ((int)$r['fee'] < 1) fail('There is nothing to pay for this event.');
        $back = rtrim(APP_URL, '/') . '/#/account';
        try {
            $reply = paymongo('POST', '/checkout_sessions', ['data' => ['attributes' => [
                'line_items' => [['currency' => 'PHP', 'amount' => (int)$r['fee'] * 100, 'name' => mb_substr("Entry fee: {$r['meet_name']}", 0, 120), 'quantity' => 1]],
                'payment_method_types' => ['gcash', 'paymaya', 'card', 'grab_pay'],
                'description' => mb_substr("Entry {$r['pay_code']} for {$r['meet_name']}", 0, 200),
                'reference_number' => $r['pay_code'], 'success_url' => $back, 'cancel_url' => $back,
            ]]]);
        } catch (RuntimeException $e) {
            error_log('Powerlift PayMongo error: ' . $e->getMessage());
            fail('Online payment could not be started: ' . $e->getMessage(), 502);
        }
        $url = (string)($reply['data']['attributes']['checkout_url'] ?? '');
        if (!str_starts_with($url, 'https://')) fail('PayMongo did not return a payment page.', 502);
        run('UPDATE registrations SET pay_token = ? WHERE id = ?', [mb_substr((string)$reply['data']['id'], 0, 80), $r['id']]);
        log_activity($u, 'Online payment started', $r['meet_name']);
        respond(['ok' => true, 'url' => $url]);
    }

    /* ---------- Practice online payment (no real money) ---------- */
    case 'practice_wallet_start': { // GCash or Maya: a wallet link, shown as a QR for a phone
        $u = require_role('lifter');
        $r = practice_entry($u, (int)($in['id'] ?? 0));
        $app = text($in, 'app', 10);
        if (!isset(PRACTICE_APPS[$app])) fail('Choose GCash or Maya.');
        $token = bin2hex(random_bytes(12)); // a new link replaces the earlier one
        run('UPDATE registrations SET pay_token = ? WHERE id = ?', ["demo:$app:$token", $r['id']]);
        $base = site_base();
        respond(['ok' => true, 'token' => $token, 'qr' => $base . '#/wallet/' . $token, 'reachable' => base_reachable($base)]);
    }

    case 'practice_card_pay': { // only the last 4 digits are sent; the card details stay in the browser
        $u = require_role('lifter');
        $r = practice_entry($u, (int)($in['id'] ?? 0));
        $last4 = text($in, 'last4', 4);
        if (!preg_match('/^\d{4}\z/', $last4)) fail('Enter the card details.');
        practice_pay($pdo, (int)$r['id'], 'card', "Card ending $last4");
        respond(['ok' => true, 'paid' => true]);
    }

    case 'practice_status': { // the lifter's page asks "paid yet?" every few seconds
        $u = require_role('lifter');
        $paid = scalar('SELECT payment_verified FROM registrations WHERE id = ? AND lifter_id = ?', [(int)($in['id'] ?? 0), $u['id']]);
        if ($paid === false) fail('Registration not found.', 404);
        respond(['ok' => true, 'paid' => (bool)$paid]);
    }

    case 'wallet_pay': { // the practice wallet page (it may be open on a phone that is not signed in)
        $token = text($in, 'token', 24);
        $r = wallet_entry($token);
        practice_pay($pdo, (int)$r['id'], $r['app'], strtoupper($r['app']) . '-' . strtoupper(substr($token, 0, 8)));
        respond(['ok' => true, 'paid' => true]);
    }

    case 'paymongo_check': { // asks PayMongo whether the checkout was really paid
        $u = require_login();
        $r = entry_label((int)($in['id'] ?? 0));
        $own = $u['role'] === 'lifter' && (int)$r['lifter_id'] === (int)$u['id'];
        if (!$own) require_event(event_row((int)$r['event_id']));
        if ($r['payment_verified']) respond(['ok' => true, 'paid' => true]);
        if (!paymongo_ready() || $r['pay_token'] === '' || str_starts_with($r['pay_token'], 'demo:')) fail('No online payment was started for this entry.');
        try {
            $reply = paymongo('GET', '/checkout_sessions/' . rawurlencode($r['pay_token']));
        } catch (RuntimeException $e) {
            fail('Could not check the payment: ' . $e->getMessage(), 502);
        }
        foreach ($reply['data']['attributes']['payments'] ?? [] as $p) {
            if (($p['attributes']['status'] ?? '') !== 'paid' || (int)($p['attributes']['amount'] ?? 0) !== (int)$r['fee'] * 100) continue;
            $pdo->beginTransaction();
            if (mark_paid($pdo, (int)$r['id'], (string)$p['id'], 'paymongo')) {
                record_payment($pdo, (int)$r['id'], 'payment', (string)$p['id'], 'PayMongo');
                log_activity($u, 'Online payment confirmed', "{$r['lifter_name']} - {$r['meet_name']}");
                notify_lifter((int)$r['lifter_id'], 'Payment confirmed', "Your online payment for {$r['meet_name']} was received.", 'account');
                notify_staff((int)$r['event_id'], 'Online payment received', "{$r['lifter_name']} paid for {$r['meet_name']}.", 'admin/payments');
            }
            $pdo->commit();
            respond(['ok' => true, 'paid' => true]);
        }
        respond(['ok' => true, 'paid' => false]);
    }
    }
}
