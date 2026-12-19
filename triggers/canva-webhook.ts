import { createPublicKey, timingSafeEqual, verify } from "node:crypto";
import { agents, events, secrets, trigger } from "@adi/sdk";

if (!trigger.hasPayload()) {
  console.log("[canva-webhook] empty payload (manual test fire) — nothing to process");
  process.exit(0);
}

const rawText = await trigger.text();
const headers = await trigger.headers();

function decodeBase64Url(input: string): Buffer {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + "=".repeat(padLen), "base64");
}

function isCompactJwt(value: string): boolean {
  const parts = value.trim().split(".");
  return parts.length === 3 && parts.every((p) => p.length > 0);
}

async function verifyCanvaJwt(token: string, jwksUrl: string): Promise<Record<string, any>> {
  const [headerB64, payloadB64, sigB64] = token.trim().split(".");
  const jwtHeader = JSON.parse(decodeBase64Url(headerB64).toString("utf8")) as {
    kid?: string;
    alg?: string;
  };
  const res = await fetch(jwksUrl, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) {
    throw new Error(`failed to fetch Canva JWKS (${res.status})`);
  }
  const jwks = (await res.json()) as { keys?: Array<Record<string, any>> };
  const keys = Array.isArray(jwks.keys) ? jwks.keys : [];
  const matching = jwtHeader.kid ? keys.filter((k) => k.kid === jwtHeader.kid) : keys;
  if (matching.length === 0) {
    throw new Error(`no matching JWK found for kid=${jwtHeader.kid ?? "(none)"}`);
  }

  const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, "utf8");
  const sigBytes = decodeBase64Url(sigB64);

  let verified = false;
  for (const jwk of matching) {
    try {
      const publicKey = createPublicKey({ key: jwk as any, format: "jwk" });
      if (verify(null, signingInput, publicKey, sigBytes)) {
        verified = true;
        break;
      }
    } catch {
      // try next candidate key
    }
  }
  if (!verified) {
    throw new Error("Ed25519 JWT signature verification failed");
  }

  const jwtPayload = JSON.parse(decodeBase64Url(payloadB64).toString("utf8")) as Record<
    string,
    any
  >;
  if (typeof jwtPayload.exp === "number" && Math.floor(Date.now() / 1000) > jwtPayload.exp) {
    throw new Error("JWT signature has expired");
  }
  return jwtPayload;
}

const secretVar = trigger.extra("webhook_secret_env", "CANVA_WEBHOOK_SECRET")!;
const webhookSecret = await secrets.get(secretVar);
const verifyJwks = trigger.extraBool("verify_jwks", true);
const jwksUrl = trigger.extra("jwks_url", "https://api.canva.com/rest/v1/connect/keys")!;

if (webhookSecret) {
  const provided = headers["x-canva-webhook-secret"] ?? headers["authorization"]?.replace(/^bearer\s+/i, "") ?? "";
  const a = Buffer.from(provided.trim(), "utf8");
  const b = Buffer.from(webhookSecret, "utf8");
  if (!provided || a.length !== b.length || !timingSafeEqual(a, b)) {
    console.error("[canva-webhook] invalid or missing shared webhook secret header");
    process.exit(1);
  }
}

let payload: Record<string, any>;
const headerJwt = headers["x-canva-signatures"] ?? headers["x-canva-signature"];

if (headerJwt && isCompactJwt(headerJwt)) {
  if (verifyJwks) {
    try {
      await verifyCanvaJwt(headerJwt, jwksUrl);
    } catch (err) {
      console.error(`[canva-webhook] ${err}`);
      process.exit(1);
    }
  }
  try {
    payload = JSON.parse(rawText);
  } catch (err) {
    console.error(`[canva-webhook] payload is not valid JSON: ${err}`);
    process.exit(1);
  }
} else if (isCompactJwt(rawText)) {
  if (verifyJwks) {
    try {
      payload = await verifyCanvaJwt(rawText, jwksUrl);
    } catch (err) {
      console.error(`[canva-webhook] ${err}`);
      process.exit(1);
    }
  } else {
    const [, payloadB64] = rawText.trim().split(".");
    payload = JSON.parse(decodeBase64Url(payloadB64).toString("utf8"));
  }
} else {
  if (verifyJwks && !webhookSecret) {
    console.warn(
      "[canva-webhook] no Canva JWT signature found — proceeding because payload is plain JSON; set CANVA_WEBHOOK_SECRET if using a custom proxy",
    );
  }
  try {
    payload = JSON.parse(rawText);
  } catch (err) {
    console.error(`[canva-webhook] payload is not valid JSON: ${err}`);
    process.exit(1);
  }
}

const content = payload.content ?? payload;
const rawType = typeof content.type === "string" ? content.type.toLowerCase() : "notification";
const eventType = rawType.replace(/[^a-z0-9._-]+/g, "_") || "notification";
const design = content.design ?? content.data?.design ?? {};
const designId: string = design.id ?? content.design_id ?? "";
const designTitle: string = design.title ?? content.title ?? "";
const designUrl: string = design.url ?? content.url ?? "";
const triggeringUser: string =
  content.triggering_user?.display_name ??
  content.triggering_user?.id ??
  payload.user_id ??
  "";
const messageText: string =
  content.comment?.message ?? content.suggestion?.message ?? content.message ?? "";

console.log(
  `[canva-webhook] ${eventType}${designTitle ? ` "${designTitle}"` : designId ? ` (${designId})` : ""}`,
);

const summary = {
  ...(payload.id ? { id: String(payload.id) } : {}),
  type: eventType,
  ...(designId ? { design_id: designId } : {}),
  ...(designTitle ? { design_title: designTitle } : {}),
  ...(designUrl ? { url: designUrl } : {}),
  ...(triggeringUser ? { actor: triggeringUser } : {}),
  ...(messageText ? { message: messageText.slice(0, 500) } : {}),
  ...(payload.created_at ? { created_at: payload.created_at } : {}),
};

if (trigger.extraBool("emit_events", true)) {
  const eventName = `canva.${eventType}`;
  try {
    await events.emit(eventName, summary);
  } catch (err) {
    console.error(`[canva-webhook] failed to emit ${eventName}: ${err}`);
  }
}

const agent = trigger.extra("agent");
const eventsRaw = trigger.extra("events", "comment,design_access_requested,share_design")!;
const allowedEvents =
  eventsRaw === "*"
    ? null
    : new Set(
        eventsRaw
          .split(",")
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean),
      );

if (agent && (!allowedEvents || allowedEvents.has(eventType))) {
  const lines = [
    `Canva ${eventType}${designTitle ? `: ${designTitle}` : ""}`,
    designId ? `Design ID: ${designId}` : "",
    triggeringUser ? `Actor: ${triggeringUser}` : "",
    messageText ? `Message: ${messageText.slice(0, 500)}` : "",
    designUrl ? `URL: ${designUrl}` : "",
    "",
    "Use the canva MCP server to inspect the design or template details and summarize any requested edits or next steps.",
  ].filter((line, idx, arr) => line !== "" || (idx > 0 && idx < arr.length - 1));

  try {
    await agents.run(agent, { message: lines.join("\n") });
  } catch (err) {
    console.error(`[canva-webhook] failed to launch agent ${agent}: ${err}`);
    process.exit(1);
  }
}
