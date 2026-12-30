// POST /api/waitlist — TabView Pro waitlist signup.
// Accepts JSON or application/x-www-form-urlencoded. Stores one row per
// email in the WAITLIST_DB D1 database (upsert on duplicate email).
// Rate limited per hashed IP (SHA-256, no raw IPs stored): max 5 requests
// per 60-second window, tracked in the rate_limits table.

const CONSENT_VERSION = "v1-2026-12-30";
const CONSENT_TEXT =
  "I agree to receive email updates about TabView Pro. If I provide a phone number, I also agree to receive text messages about TabView Pro. Msg & data rates may apply. Reply STOP to opt out.";
const MAX_PER_WINDOW = 5;
const WINDOW_MS = 60_000;

function json(body, status) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function isValidEmail(email) {
  if (!email || email.length > 254) return false;
  // One @, non-empty local part and domain, a dot in the domain, no spaces.
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function isValidPhone(phone) {
  if (phone.length < 7 || phone.length > 20) return false;
  return /^[0-9+()\- ]+$/.test(phone);
}

export async function onRequest(context) {
  const { request, env } = context;

  if (request.method !== "POST") {
    return json({ error: "Use POST to join the waitlist." }, 405);
  }
  if (!env.WAITLIST_DB) {
    return json({ error: "Waitlist storage is not configured yet." }, 500);
  }

  let fields;
  const contentType = request.headers.get("content-type") || "";
  try {
    if (contentType.includes("application/json")) {
      fields = await request.json();
    } else if (contentType.includes("application/x-www-form-urlencoded")) {
      const form = await request.formData();
      fields = Object.fromEntries(form.entries());
    } else {
      return json({ error: "Send JSON or form data." }, 415);
    }
  } catch {
    return json({ error: "Could not read the signup form." }, 400);
  }

  // Honeypot: filled by bots only. Fake success, store nothing.
  if (fields.company && String(fields.company).trim() !== "") {
    return json({ ok: true }, 200);
  }

  const email = String(fields.email || "").trim().toLowerCase();
  const phoneRaw = fields.phone ? String(fields.phone).trim() : "";
  const phone = phoneRaw || null;
  const consent = fields.consent === true || fields.consent === "true" || fields.consent === "on";

  if (!isValidEmail(email)) {
    return json({ error: "Please enter a valid email address." }, 400);
  }
  if (phone && !isValidPhone(phone)) {
    return json({ error: "Please enter a valid phone number, or leave it blank." }, 400);
  }
  if (!consent) {
    return json({ error: "Please agree to receive email updates about TabView Pro." }, 400);
  }

  // Rate limit: hash the IP, count hits in the current 60s window.
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const ipHash = await sha256Hex(ip);
  const now = Date.now();
  const since = now - WINDOW_MS;
  const countRow = await env.WAITLIST_DB
    .prepare("SELECT COUNT(*) AS n FROM rate_limits WHERE ip_hash = ? AND created_at > ?")
    .bind(ipHash, since)
    .first();
  if (countRow && countRow.n >= MAX_PER_WINDOW) {
    return json({ error: "Too many signups from this connection. Please try again in a minute." }, 429);
  }
  await env.WAITLIST_DB
    .prepare("INSERT INTO rate_limits (ip_hash, created_at) VALUES (?, ?)")
    .bind(ipHash, now)
    .run();
  // Opportunistic cleanup of old counters.
  await env.WAITLIST_DB
    .prepare("DELETE FROM rate_limits WHERE created_at <= ?")
    .bind(since)
    .run();

  const source = String(fields.source || "upgrade").slice(0, 64);
  await env.WAITLIST_DB
    .prepare(
      `INSERT INTO waitlist (email, phone, consent_email, consent_sms, consent_text, source, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(email) DO UPDATE SET
         phone = COALESCE(excluded.phone, waitlist.phone),
         consent_email = 1,
         consent_sms = CASE WHEN excluded.phone IS NOT NULL THEN excluded.consent_sms ELSE waitlist.consent_sms END,
         consent_text = excluded.consent_text,
         updated_at = excluded.updated_at`
    )
    .bind(email, phone, 1, phone ? 1 : 0, CONSENT_TEXT + " [" + CONSENT_VERSION + "]", source, now, now)
    .run();

  return json({ ok: true }, 200);
}
