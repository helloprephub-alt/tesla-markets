import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const db = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
});

const allowedOrigins = new Set([
  "https://teslamarketsofficial.com",
  "https://www.teslamarketsofficial.com",
  "https://tesla-markets.vercel.app",
]);

function isAllowedOrigin(origin: string): boolean {
  if (!origin) return true;
  if (allowedOrigins.has(origin)) return true;
  try {
    const url = new URL(origin);
    return url.protocol === "https:" &&
      /^tesla-markets-[a-z0-9-]+-tesla-5c9c\.vercel\.app$/i.test(url.hostname);
  } catch {
    return false;
  }
}

const corsHeaders = (origin: string) => ({
  ...(origin ? { "Access-Control-Allow-Origin": origin } : {}),
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin",
  "Cache-Control": "no-store",
  "Content-Type": "application/json",
});

const json = (status: number, body: unknown, origin: string) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders(origin) });

const clean = (value: unknown, max = 4000) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function newBearerToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function getSession(sessionToken: string) {
  if (!/^[0-9a-f]{64}$/.test(sessionToken)) return null;
  const tokenHash = await sha256(sessionToken);
  const now = new Date().toISOString();
  const { data, error } = await db
    .from("support_email_chat_sessions")
    .select("id,conversation_id,customer_id,expires_at")
    .eq("token_hash", tokenHash)
    .is("revoked_at", null)
    .gt("expires_at", now)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function loadMessages(conversationId: string) {
  const { data, error } = await db
    .from("support_messages")
    .select("id,sender_role,body,attachment_path,attachment_name,attachment_mime,created_at,message_type,structured_data")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true })
    .limit(1000);
  if (error) throw error;

  return await Promise.all((data || []).map(async (row: any) => {
    let attachmentUrl: string | null = null;
    if (row.attachment_path) {
      const { data: signed, error: signedError } = await db.storage
        .from("support-attachments")
        .createSignedUrl(row.attachment_path, 600);
      if (signedError) {
        console.error("Support attachment signing failed:", signedError.message);
      } else {
        attachmentUrl = signed?.signedUrl || null;
      }
    }
    return {
      id: row.id,
      sender_role: row.sender_role,
      body: row.body || "",
      attachment_url: attachmentUrl,
      attachment_name: row.attachment_name || null,
      attachment_mime: row.attachment_mime || null,
      created_at: row.created_at,
      message_type: row.message_type || "text",
      structured_data: row.structured_data || null,
    };
  }));
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") || "";
  if (!isAllowedOrigin(origin)) return json(403, { error: "Origin not allowed." }, "");
  if (req.method === "OPTIONS") return new Response("ok", { status: 200, headers: corsHeaders(origin) });
  if (req.method !== "POST") return json(405, { error: "POST required." }, origin);
  if (!supabaseUrl || !serviceRoleKey) {
    return json(503, { error: "Secure support access is temporarily unavailable." }, origin);
  }

  let input: any;
  try {
    input = await req.json();
  } catch {
    return json(400, { error: "Invalid request." }, origin);
  }

  const action = clean(input?.action, 40);
  try {
    if (action === "exchange") {
      const token = clean(input?.token, 128);
      if (!/^[0-9a-f]{64}$/.test(token)) {
        return json(401, { error: "This conversation link is invalid or has expired. Open the latest support email." }, origin);
      }

      const tokenHash = await sha256(token);
      const now = new Date().toISOString();

      // Atomic one-time claim: concurrent exchanges cannot both consume the same email link.
      const { data: claimed, error: claimError } = await db
        .from("support_email_access_tokens")
        .update({ consumed_at: now })
        .eq("token_hash", tokenHash)
        .is("consumed_at", null)
        .gt("expires_at", now)
        .select("conversation_id,customer_id")
        .maybeSingle();
      if (claimError) throw claimError;
      if (!claimed) {
        return json(401, { error: "This conversation link has already been used or has expired. Open the latest support email." }, origin);
      }

      const { data: conversation, error: conversationError } = await db
        .from("support_conversations")
        .select("id,customer_id")
        .eq("id", claimed.conversation_id)
        .eq("customer_id", claimed.customer_id)
        .maybeSingle();
      if (conversationError) throw conversationError;
      if (!conversation) return json(404, { error: "The support conversation could not be found." }, origin);

      const sessionToken = newBearerToken();
      const sessionHash = await sha256(sessionToken);
      const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();
      const { error: sessionError } = await db.from("support_email_chat_sessions").insert({
        token_hash: sessionHash,
        conversation_id: conversation.id,
        customer_id: conversation.customer_id,
        expires_at: expiresAt,
      });
      if (sessionError) {
        // Restore the one-time link if session creation did not complete.
        await db.from("support_email_access_tokens")
          .update({ consumed_at: null })
          .eq("token_hash", tokenHash)
          .eq("consumed_at", now);
        throw sessionError;
      }

      return json(200, {
        ok: true,
        session_token: sessionToken,
        conversation_id: conversation.id,
        customer_id: conversation.customer_id,
        expires_at: expiresAt,
      }, origin);
    }

    const sessionToken = clean(input?.session_token, 128);
    const session = await getSession(sessionToken);
    if (!session) return json(401, { error: "Your secure conversation session has expired. Open the latest support email." }, origin);

    const { data: conversation, error: conversationError } = await db
      .from("support_conversations")
      .select("id,customer_id,status")
      .eq("id", session.conversation_id)
      .eq("customer_id", session.customer_id)
      .maybeSingle();
    if (conversationError) throw conversationError;
    if (!conversation) return json(404, { error: "The support conversation could not be found." }, origin);

    if (action === "get_messages") {
      const messages = await loadMessages(conversation.id);
      await db.from("support_email_chat_sessions")
        .update({ last_used_at: new Date().toISOString() })
        .eq("id", session.id);
      return json(200, { ok: true, messages }, origin);
    }

    if (action === "send_message") {
      const rawMessage = typeof input?.message === "string" ? input.message.trim() : "";
      if (rawMessage.length > 4000) return json(400, { error: "Messages must be 4,000 characters or fewer." }, origin);
      const message = clean(rawMessage, 4000);
      if (!message) return json(400, { error: "Enter a message before sending." }, origin);
      if (conversation.status === "closed") {
        return json(409, { error: "This conversation is closed. Open the latest support email to continue with an active enquiry." }, origin);
      }

      const { count, error: countError } = await db
        .from("support_messages")
        .select("id", { count: "exact", head: true })
        .eq("conversation_id", conversation.id)
        .eq("sender_id", conversation.customer_id)
        .eq("sender_role", "customer")
        .gt("created_at", new Date(Date.now() - 60 * 60 * 1000).toISOString());
      if (countError) throw countError;
      if ((count || 0) >= 30) return json(429, { error: "Please wait before sending more messages." }, origin);

      // This insert intentionally targets the existing thread. Existing database triggers
      // create admin notifications, queue the customer email, and run the configured responder.
      const { data: inserted, error: insertError } = await db
        .from("support_messages")
        .insert({
          conversation_id: conversation.id,
          sender_id: conversation.customer_id,
          sender_role: "customer",
          body: message,
          message_type: "text",
        })
        .select("id")
        .single();
      if (insertError) throw insertError;

      await db.from("support_email_chat_sessions")
        .update({ last_used_at: new Date().toISOString() })
        .eq("id", session.id);

      return json(200, { ok: true, message_id: inserted.id }, origin);
    }

    return json(400, { error: "Unknown support-access action." }, origin);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected support-access error";
    console.error("Tesla support email access error:", message);
    return json(500, { error: "The conversation could not be processed. Please try again." }, origin);
  }
});
