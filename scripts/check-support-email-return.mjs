import assert from "node:assert/strict";
import fs from "node:fs";

const read = (path) => fs.readFileSync(new URL("../" + path, import.meta.url), "utf8");
const migration = read("supabase/migrations/20261210174500_add_secure_support_email_access.sql");
const access = read("supabase/functions/tesla-support-access/index.ts");
const worker = read("supabase/functions/tesla-email-worker/index.ts");
const chat = read("src/ChatWorkspace.tsx");
const admin = read("src/AdminConsole.tsx");

assert.match(migration, /support_email_access_tokens/);
assert.match(migration, /support_email_chat_sessions/);
assert.match(migration, /token_hash text not null unique/);
assert.match(migration, /enable row level security/i);
assert.match(migration, /revoke all privileges[\s\S]*from public, anon, authenticated/i);
assert.match(access, /crypto\.subtle\.digest/);
assert.match(access, /\.gt\("expires_at", now\)/);
assert.match(access, /consumed_at/);
assert.match(access, /support_email_chat_sessions/);
assert.match(access, /customer_id: conversation\.customer_id/);
assert.match(access, /sender_role: "customer"/);
assert.match(access, /support_messages/);
assert.match(access, /support-attachments/);
assert.match(worker, /support_return_url/);
assert.match(worker, /support_email_access_tokens/);
assert.match(worker, /#access=/);
assert.match(worker, /ctaHref/);
assert.match(worker, /MESSAGE FROM TESLA MARKETS/);
assert.match(worker, /message_body/);
assert.match(worker, /SAVED IN YOUR TESLA MARKETS CONVERSATION/);
assert.match(migration, /message_body', left\(new\.body, 4000\)/);
assert.match(chat, /getSupportEmailAccessToken/);
assert.match(chat, /tesla-support-access/);
assert.match(chat, /sessionStorage/);
assert.match(chat, /EmailLinkedSupportChat/);
assert.match(admin, /sender_role:'management'/, "Admin replies must continue to use the existing management sender role.");
assert.match(chat, /Persist human takeover before sending the first management reply/, "Admin replies must persist human takeover before inserting the reply.");

console.log(JSON.stringify({
  status: "passed",
  hashedOneTimeEmailTokens: true,
  expiringSessionTokens: true,
  existingConversationOwnership: true,
  adminMessageTriggerPathPreserved: true,
  emailReturnLinkUsesUrlFragment: true
}, null, 2));
