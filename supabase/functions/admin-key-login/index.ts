import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const ADMIN_EMAIL = "oyejideoluwatobi7@gmail.com";

const cors = (origin: string | null) => {
  const allowed = origin === "https://teslamarketsofficial.com" || origin === "https://www.teslamarketsofficial.com" || origin === "https://tesla-markets.vercel.app" || origin === "https://tesla-markets-admin.vercel.app" ||
    !!origin && /^https:\/\/tesla-markets-[a-z0-9-]+-tesla-5c9c\.vercel\.app$/.test(origin);
  return {
    "Access-Control-Allow-Origin": allowed && origin ? origin : "https://tesla-markets.vercel.app",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
    "Content-Type": "application/json",
  };
};
async function sha256(value: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, "0")).join("");
}
function equal(a: string, b: string) {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return result === 0;
}
function hex(bytes: Uint8Array) {
  return [...bytes].map(b => b.toString(16).padStart(2, "0")).join("");
}
async function derive(password: string, saltHex: string) {
  const salt = new Uint8Array(saltHex.match(/.{2}/g)!.map(v => parseInt(v, 16)));
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 310000, hash: "SHA-256" }, material, 256);
  return hex(new Uint8Array(bits));
}
Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") || "";
  const headers = cors(origin || null);
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers });
  try {
    const body = await req.json();
    const action = typeof body?.action === "string" ? body.action : "";
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? (() => {
      const raw = Deno.env.get("SUPABASE_SECRET_KEYS");
      return raw ? JSON.parse(raw).default : "";
    })();
    if (!url || !serviceKey) throw new Error("Server credentials unavailable.");
    const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const recordLoginEvent = async (eventType: "login_success" | "login_failure") => {
      try {
        const { data: profile } = await admin.from("customer_profiles").select("id").eq("email", ADMIN_EMAIL).maybeSingle();
        const ua = req.headers.get("user-agent") || "";
        const browser = /edg\\//i.test(ua) ? "Edge" : /firefox\\//i.test(ua) ? "Firefox" : /chrome\\//i.test(ua) ? "Chrome" : /safari\\//i.test(ua) ? "Safari" : "Other";
        await admin.from("admin_login_events").insert({
          user_id: profile?.id ?? null,
          email: ADMIN_EMAIL,
          event_type: eventType,
          ip_country: req.headers.get("cf-ipcountry") || req.headers.get("x-vercel-ip-country") || null,
          user_agent_family: browser,
          details: { method: "administrator_password" }
        });
      } catch (auditError) {
        console.error("admin login audit event could not be recorded:", auditError);
      }
    };
    if (action === "login" || action === "setup") {
      const forwarded = req.headers.get("cf-connecting-ip") ||
        req.headers.get("x-real-ip") ||
        req.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
        "";
      const fingerprint = forwarded || [origin, req.headers.get("user-agent") || "unknown"].join("|");
      const ipHash = await sha256(fingerprint);
      const { data: rateLimitRows, error: rateLimitError } = await admin.rpc("consume_admin_login_attempt", {
        p_ip_hash: ipHash,
        p_limit: 5,
        p_window_seconds: 900,
      });
      if (rateLimitError) {
        console.error("Administrator rate-limit check failed:", rateLimitError.message);
        throw new Error("Administrator sign-in is temporarily unavailable.");
      }
      const rateLimit = Array.isArray(rateLimitRows) ? rateLimitRows[0] : null;
      if (rateLimit?.allowed !== true) {
        const waitMinutes = Math.max(1, Math.ceil(Number(rateLimit?.retry_after_seconds || 900) / 60));
        return new Response(JSON.stringify({ error: "Too many administrator sign-in attempts. Please wait " + waitMinutes + " minute(s) and try again." }), { status: 429, headers });
      }
    }
    if (action === "status") {
      const { data: existing, error: readError } = await admin.from("admin_access_credentials").select("setup_complete,setup_token_hash").eq("id", true).maybeSingle();
      if (readError) throw readError;
      return new Response(JSON.stringify({ setupComplete: !!existing?.setup_complete }), { status: 200, headers });
    }
    if (action === "setup") {
      const setupToken = typeof body.setupToken === "string" ? body.setupToken : "";
      const password = typeof body.password === "string" ? body.password : "";
      const { data: existing, error: readError } = await admin.from("admin_access_credentials").select("setup_complete,setup_token_hash").eq("id", true).maybeSingle();
      if (readError) throw readError;
      if (!existing?.setup_token_hash || !equal(await sha256(setupToken), existing.setup_token_hash)) {
        return new Response(JSON.stringify({ error: "Invalid first-time setup code." }), { status: 401, headers });
      }
      if (password.length < 14 || password.length > 128) {
        return new Response(JSON.stringify({ error: "Choose a password between 14 and 128 characters." }), { status: 400, headers });
      }
      if (existing?.setup_complete) return new Response(JSON.stringify({ error: "Initial setup has already been completed. Use administrator sign-in." }), { status: 409, headers });
      const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
      const passwordHash = await derive(password, salt);
      const { data: claimed, error: saveError } = await admin.from("admin_access_credentials")
        .update({ password_salt: salt, password_hash: passwordHash, setup_complete: true, setup_token_hash: null, updated_at: new Date().toISOString() })
        .eq("id", true).eq("setup_complete", false).eq("setup_token_hash", existing.setup_token_hash)
        .select("id").maybeSingle();
      if (saveError) throw saveError;
      if (!claimed) return new Response(JSON.stringify({ error: "Initial setup was already claimed. Refresh and sign in." }), { status: 409, headers });
    } else if (action === "login") {
      const password = typeof body.password === "string" ? body.password : "";
      if (!password || password.length > 128) return new Response(JSON.stringify({ error: "Enter your administrator password." }), { status: 400, headers });
      const { data: credential, error: readError } = await admin.from("admin_access_credentials").select("password_salt,password_hash,setup_complete").eq("id", true).maybeSingle();
      if (readError) throw readError;
      if (!credential?.setup_complete) return new Response(JSON.stringify({ error: "First-time setup is required." }), { status: 409, headers });
      const candidate = await derive(password, credential.password_salt);
      if (!equal(candidate, credential.password_hash)) {
        await recordLoginEvent("login_failure");
        return new Response(JSON.stringify({ error: "Incorrect administrator password." }), { status: 401, headers });
      }
      await recordLoginEvent("login_success");
    } else {
      return new Response(JSON.stringify({ error: "Unsupported action." }), { status: 400, headers });
    }
    const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email: ADMIN_EMAIL });
    if (error) throw error;
    const tokenHash = data?.properties?.hashed_token;
    if (!tokenHash) throw new Error("Could not create administrator session.");
    return new Response(JSON.stringify({ token_hash: tokenHash, type: "magiclink" }), { status: 200, headers });
  } catch (error) {
    console.error("admin-key-login:", error);
    return new Response(JSON.stringify({ error: "Unable to complete administrator sign-in." }), { status: 500, headers });
  }
});