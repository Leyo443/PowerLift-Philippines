<?php
// Database settings. These defaults match a fresh XAMPP install (user "root", empty password).
// Before going online, create a separate MySQL user with its own password and put it here.
const DB_HOST = '127.0.0.1';
const DB_PORT = '3306';
const DB_NAME = 'powerlift';
const DB_USER = 'root';
const DB_PASS = '';

const APP_TIMEZONE = 'Asia/Manila';

// First admin account. Used only once, when the database is created or upgraded.
// After that, change the password in Admin console > Settings.

// Email links, used for new accounts and for changing the email or password.
// MAIL_ADDRESS: the Gmail that sends them. MAIL_APP_PASSWORD: a Google "App password" for that Gmail
// (needs 2-Step Verification). While blank, nothing is sent: each email is saved in data/outbox.
const MAIL_ADDRESS = 'midelvince@gmail.com';
const MAIL_APP_PASSWORD = 'uxfv sptc kyzi pnzf';
// The address people open this site with. Links in the emails start with it.
const APP_URL = 'http://localhost/powerlift/';

const ADMIN_EMAIL = 'powerlift@admin.ph';
const ADMIN_PASSWORD = '12345678';
