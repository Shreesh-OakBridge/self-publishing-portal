// Uploads every Supabase Auth email template (supabase/email-templates/*.html)
// to the live project in one go via the Supabase Management API, and sets the
// email code length/expiry used by the sign-up code flow.
//
// Usage (PowerShell), with a personal access token from
// https://supabase.com/dashboard/account/tokens :
//   $env:SUPABASE_ACCESS_TOKEN = "sbp_..."     # type it yourself; never commit it
//   node scripts/push-email-templates.mjs           # upload
//   node scripts/push-email-templates.mjs --dry-run # just show what would change
//
// Each template file starts with a comment holding its subject:
//   <!-- Supabase → … → "Reset password"
//        Subject: Reset your Cursive password -->

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'supabase', 'email-templates');
const DRY = process.argv.includes('--dry-run');

// Project ref: env override, else read from VITE_SUPABASE_URL in .env files.
function projectRef() {
  if (process.env.SUPABASE_PROJECT_REF) return process.env.SUPABASE_PROJECT_REF;
  for (const f of ['.env.production', '.env.local', '.env']) {
    const p = path.join(ROOT, f);
    if (!fs.existsSync(p)) continue;
    const m = fs.readFileSync(p, 'utf8').match(/VITE_SUPABASE_URL\s*=\s*["']?https:\/\/([a-z0-9]+)\.supabase\.co/);
    if (m) return m[1];
  }
  return 'hvbzdhcsgczlzbfsiuid';
}

// file → Management API key suffix
const MAP = {
  'confirm-signup.html': 'confirmation',
  'reset-password.html': 'recovery',
  'magic-link.html': 'magic_link',
  'invite-user.html': 'invite',
  'change-email.html': 'email_change',
  'reauthentication.html': 'reauthentication',
};

const body = {
  // Sign-up / magic-link codes: 6 digits, valid 15 minutes.
  mailer_otp_length: 6,
  mailer_otp_exp: 900,
};

for (const [file, key] of Object.entries(MAP)) {
  const raw = fs.readFileSync(path.join(DIR, file), 'utf8');
  const subject = raw.match(/Subject:\s*(.+?)\s*-->/)?.[1];
  if (!subject) throw new Error(`${file}: no "Subject:" line in the top comment`);
  const content = raw.replace(/^\s*<!--[\s\S]*?-->\s*/, '').trim();
  if (key !== 'recovery' && key !== 'invite' && key !== 'email_change' && !content.includes('{{ .Token }}')) {
    throw new Error(`${file}: expected {{ .Token }} in the body`);
  }
  body[`mailer_subjects_${key}`] = subject;
  body[`mailer_templates_${key}_content`] = content;
  console.log(`✓ ${file.padEnd(24)} → ${key.padEnd(17)} "${subject}" (${content.length} chars)`);
}

const ref = projectRef();
if (DRY) {
  console.log(`\nDry run — would update project ${ref} with ${Object.keys(body).length} settings.`);
  process.exit(0);
}

const token = process.env.SUPABASE_ACCESS_TOKEN;
if (!token) {
  console.error('\nSUPABASE_ACCESS_TOKEN is not set. Create one at https://supabase.com/dashboard/account/tokens, then:');
  console.error('  $env:SUPABASE_ACCESS_TOKEN = "sbp_..."   (PowerShell)');
  process.exit(1);
}

const url = `https://api.supabase.com/v1/projects/${ref}/config/auth`;
const res = await fetch(url, {
  method: 'PATCH',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});
if (!res.ok) {
  console.error(`\n✗ Supabase returned ${res.status}: ${(await res.text()).slice(0, 500)}`);
  process.exit(1);
}

// Read back to confirm what's live.
const check = await (await fetch(url, { headers: { Authorization: `Bearer ${token}` } })).json();
console.log(`\nDone — project ${ref} updated:`);
for (const key of Object.values(MAP)) {
  const live = check[`mailer_templates_${key}_content`] === body[`mailer_templates_${key}_content`];
  console.log(`  ${live ? '✓' : '✗'} ${key.padEnd(17)} subject: ${check[`mailer_subjects_${key}`]}`);
}
console.log(`  code length: ${check.mailer_otp_length}, code expiry: ${check.mailer_otp_exp}s`);
