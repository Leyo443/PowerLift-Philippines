# Powerlift Philippines – PHP version

## Files
| File | Purpose |
|---|---|
| `index.php` | Page shell. Loads the current data from the database. |
| `api.php` | The backend: accounts, entries, evidence, events, results, news, champions, settings, backup. |
| `lib.php` | Database connection and upgrades, security headers, rules (classes, divisions, categories, DOTS and GL points). |
| `features.php`, `api_features.php` | Organizers, approvals, payment records, health forms, announcements, restoring, document reading (OCR), PayMongo. |
| `tools/read-document.ps1` | Reads the text in ID documents with the OCR built into Windows. Blocked from the web. |
| `assets/js/features.js` | Screens for the features above, including the practice payment and wallet page. |
| `assets/js/qr.js` | Draws QR codes without internet (from the group's Juviru project). |
| `config.php` | MySQL settings, time zone and the first admin sign-in. |
| `database/database.sql` | Tables + the website content (no accounts), used only for a brand new database. For a full copy use Settings > Download backup. |
| `uploads/` | Public photos: event posters, news, champions and outside results. |
| `assets/app.css` | Stylesheet. |
| `assets/ph-places.json` | Provinces, cities / municipalities and ZIP codes for the address fields. |
| `assets/barangays/` | Barangays, one file per province, loaded only when needed. |
| `assets/js/core.js` | Shared helpers, dialogs, routing. |
| `assets/js/public.js` | Public pages, sign in, lifter dashboard, entry form. |
| `assets/js/admin.js` | Admin console. |
| `.htaccess` | Blocks downloads of private files. |
| `data/` | Private files: ID documents, evidence, profile photos. Never public. |

## Run it
**XAMPP:** put this folder in `C:\xampp\htdocs\powerlift`, start **Apache and MySQL**, open `http://localhost/powerlift/`.

Needs PHP 8.1+ with `pdo_mysql` and `mbstring`.

## Database
The site creates the `powerlift` database on first load, or upgrades an older one without deleting data.
Different MySQL user, password or database name? Edit `config.php`.

## Accounts
- Accounts are in `users__admin`, `users__organizer` and `users__lifter`. phpMyAdmin shows them under one `users` group.
- Admin: the email and password in `config.php` are applied **once** (new or upgraded database). Change the password in Admin console > Settings.
- Lifters use **Register** on the sign-in page.
- Organizers (`users__organizer`) are created by the admin: Admin console > Organizers. A temporary password is shown once. Levels: Staff and Manager. Assign events to them in the event form.
- Forgotten lifter password: Admin console > Lifters > View profile > Reset password.

## After installing
1. Admin console > Settings: change the password and add contact details.
2. Admin console > Events: create the upcoming meets (or edit the dates of existing ones).
3. Review the draft Privacy, Terms and Athlete safeguarding pages (text is in `assets/js/public.js`).

## What the server enforces
- Registration closes when a meet is full or its date has passed; a rejected entry cannot be re-approved into a full meet.
- Competition division (sex, age, bodyweight) and category are separate, and both are decided on the server.
- A meet can be limited to one choice from its Category list: a performance level (Novice, Intermediate, Advanced) or an age group (Sub-Junior, Junior, Open, Masters).
- Novice is for first-time competitors only: once a lifter has competed (listed in their profile or a result on file) their category is their age group, unless their verified total makes them Intermediate or Advanced. A Novice can join only Novice meets and meets open to all categories.
- Intermediate and Advanced come from the GL points of the lifter's best verified total (Raw or Equipped formula as lifted; the site is not affiliated with the IPF and uses its formula as a reference only): results published here, plus outside meet results the admin typed in after checking proof (Lifters > View profile). Cut-offs are `LEVEL_GL` in `lib.php` (60 and 80). They are the organizer's own; the IPF publishes no level standard. DOTS is shown beside it for reference.
- Places are ranked within sex, equipment, age division, weight class and category.
- Admin-only actions are checked on the server; every write needs a CSRF token.
- Evidence files are private: only the owner lifter, the admin and that event's organizer can open them. ID documents: only the owner and the admin.
- Five wrong passwords block that email and address for 30 seconds.
- Organizers reach only their own events. Identity checks, news, champions, settings and restoring stay with the admin.
- **Who verifies eligibility:** the system works out category and age division; the admin checks identity and outside results; the event's organizer (or the admin) approves entries.
- Approved and rejected entries, verified IDs and recorded payments are locked. A change needs another person's approval (`approval_requests`, `approval_steps`). Refunds and reversals go up the access levels (staff 1, manager 2, admin 3); nobody approves their own request.
- Every payment, refund and reversal is a new row in `payment_transactions`.
- Cancelling or removing an event needs a reason. Removing hides records (`deleted_at`) instead of erasing them; Archive > Restore brings them back. An account the lifter asked to delete is still erased after 30 days.
- Lifters see every event; Register says "You are not qualified" for a meet outside their category. They must fill in the health form before registering (an organizer can ask for a medical clearance under Request evidence; it is ticked by default when the form lists a condition), and get suggestions (only meets they qualify for) ordered by how near the venue is.

## Online payment (PayMongo)
Off until a secret key is added. Create a PayMongo account, copy the **test** secret key, and add this line to `config.php` (never share that file):

    define('PAYMONGO_SECRET_KEY', 'sk_test_...');

Unpaid entries then show **Pay online**. The payment is confirmed by asking PayMongo when the lifter returns (or with **Check payment**). Refunds are recorded here; send the money back from the PayMongo dashboard.

## Reading ID documents (OCR)
Uses the OCR built into Windows 10 / 11, on this computer; nothing is sent to another service. Each ID file gets automatic checks: name and birthday found, document type, readable text, blurry or small picture, an editing program named in the file (Photoshop, Canva...), an expired ID, and the same file or ID number on another account. The admin sees one result ("Looks fine" or "Check carefully") with the reasons. It is a help for checking, not a forgery detector.

## Before going online
- Use HTTPS.
- Create a MySQL user with its own password (not `root` with an empty password).
- Use a strong admin password.
- Check the IPF weight classes and GL coefficients (`lib.php`) against the current rule book, and have the organizer confirm the category cut-offs.
- Back up regularly: Settings > Download backup, plus copies of `data/` and `uploads/`.

## Data credits
- Provinces, cities, municipalities and barangays: Philippine Standard Geographic Code, via https://psgc.gitlab.io/api (barangay list last updated 2022)
- ZIP codes: GeoNames (https://www.geonames.org), licensed CC BY 4.0. Please check any ZIP a lifter reports as wrong.

## Payments
- **Pay at venue:** the lifter gets a code and barcode. In Admin > Payments, the cashier types or scans it to confirm.
- **Online:** PayMongo (see above), once a key is set.
- **Practice mode (no key yet):** lifters can try **E-wallet** (GCash or Maya: a QR code for a phone, or "Can't scan the QR code?" to pay in a new tab) and **Card** (with a "Use sample card" button). No real money moves: the wallet page is a stand-in, card details stay in the browser and only the last 4 digits are kept. Payments show as "(practice)". Adding the PayMongo key turns practice mode off.
- To scan the QR with a phone, open the site with the computer's network address (for example `http://192.168.1.5/powerlift/`), not `localhost`, on the same Wi-Fi.

## Email
Sign-up and change email / password links are sent through Gmail (`MAIL_ADDRESS` and `MAIL_APP_PASSWORD` in `config.php`). While those are empty, the messages are saved in `data/outbox`. Other notices show under the bell, not by email.
