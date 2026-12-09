import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const allowedOrigin = (origin: string) =>
  origin === "https://teslamarketsofficial.com" ||
  origin === "https://www.teslamarketsofficial.com" ||
  origin === "https://tesla-markets.vercel.app" ||
  /^https:\/\/tesla-markets-[a-z0-9-]+-tesla-5c9c\.vercel\.app$/.test(origin);

const headersFor = (origin: string) => ({
  "Access-Control-Allow-Origin": allowedOrigin(origin) ? origin : "https://teslamarketsofficial.com",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
  "Content-Type": "application/json",
});

const text = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) || null : null;

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") || "";
  const headers = headersFor(origin);
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers });
  if (!allowedOrigin(origin)) return new Response(JSON.stringify({ error: "Origin not allowed" }), { status: 403, headers });

  try {
    const raw = await req.text();
    if (raw.length > 8000) return new Response(JSON.stringify({ error: "Payload too large" }), { status: 413, headers });
    const body = JSON.parse(raw);
    const visitorId = text(body?.visitor_id, 100);
    if (!visitorId || !/^visitor_[a-f0-9-]{20,80}$/i.test(visitorId)) {
      return new Response(JSON.stringify({ error: "Invalid visitor identifier" }), { status: 400, headers });
    }

    const page = text(body?.page, 300);
    const referrerHost = text(body?.referrer_host, 180);
    const source = text(body?.source, 120);
    const medium = text(body?.medium, 120);
    const campaign = text(body?.campaign, 180);
    const device = ["mobile", "tablet", "desktop", "unknown"].includes(body?.device_type) ? body.device_type : "unknown";
    const browser = text(body?.browser, 80);
    const countryCode = text(req.headers.get("x-vercel-ip-country") || req.headers.get("cf-ipcountry"), 2)?.toUpperCase() || null;
    const countryName = text(req.headers.get("x-vercel-ip-country-name"), 100);
    const region = text(req.headers.get("x-vercel-ip-country-region") || req.headers.get("x-vercel-ip-region"), 120);
    const city = text(req.headers.get("x-vercel-ip-city"), 120);
    const now = new Date().toISOString();

    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? (() => {
      const rawKeys = Deno.env.get("SUPABASE_SECRET_KEYS");
      return rawKeys ? JSON.parse(rawKeys).default : "";
    })();
    if (!url || !serviceKey) throw new Error("Server configuration unavailable.");

    const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: previous, error: lookupError } = await admin.from("visitor_intelligence")
      .select("first_seen_at,first_page").eq("visitor_id", visitorId).maybeSingle();
    if (lookupError) throw lookupError;
    const { error } = await admin.from("visitor_intelligence").upsert({
      visitor_id: visitorId,
      first_seen_at: previous?.first_seen_at || now,
      last_seen_at: now,
      first_page: previous?.first_page || page,
      last_page: page,
      referrer_host: referrerHost,
      source,
      medium,
      campaign,
      device_type: device,
      browser,
      country_code: countryCode,
      country_name: countryName,
      region,
      city,
      updated_at: now,
    }, { onConflict: "visitor_id", ignoreDuplicates: false });
    if (error) throw error;
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
  } catch (error) {
    console.error("record-visitor-intelligence:", error);
    return new Response(JSON.stringify({ error: "Unable to record visitor activity." }), { status: 500, headers });
  }
});
