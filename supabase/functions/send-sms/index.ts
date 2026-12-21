// XAMLE AGRI — relais « Send SMS Hook » : Supabase Auth -> API SMS Orange Sénégal
// Secrets à créer dans Supabase (Edge Functions > Secrets) :
//   ORANGE_AUTH_HEADER   = la valeur « Authorization header » de MyApps Orange (commence par « Basic »)
//   SEND_SMS_HOOK_SECRET = le secret généré par Supabase (Authentication > Hooks), commence par « v1,whsec_ »
//   ORANGE_SENDER_NAME   = (facultatif) nom d'expéditeur validé par Orange, ex. XAMLEAGRI
import { Webhook } from "https://esm.sh/standardwebhooks@1.0.0";

const SENDER = "tel:+2210000"; // numéro d'envoi Orange pour le Sénégal
let token = "";
let tokenEnd = 0;

function reply(status: number, body: unknown = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

async function orangeToken(force = false): Promise<string> {
  if (!force && token && Date.now() < tokenEnd) return token;
  const r = await fetch("https://api.orange.com/oauth/v3/token", {
    method: "POST",
    headers: {
      Authorization: Deno.env.get("ORANGE_AUTH_HEADER") ?? "",
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: "grant_type=client_credentials",
  });
  if (!r.ok) throw new Error("Jeton Orange refusé (" + r.status + ")");
  const j = await r.json();
  token = j.access_token;
  tokenEnd = Date.now() + (Number(j.expires_in || 3600) - 120) * 1000;
  return token;
}

async function sendOrange(to: string, text: string, retry = true): Promise<void> {
  const req: Record<string, unknown> = {
    address: "tel:+" + to,
    senderAddress: SENDER,
    outboundSMSTextMessage: { message: text },
  };
  const name = Deno.env.get("ORANGE_SENDER_NAME");
  if (name) req.senderName = name;
  const r = await fetch(
    "https://api.orange.com/smsmessaging/v1/outbound/" + encodeURIComponent(SENDER) + "/requests",
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + (await orangeToken(!retry)),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ outboundSMSMessageRequest: req }),
    },
  );
  if (r.status === 401 && retry) return sendOrange(to, text, false); // jeton expiré : on en reprend un
  if (!r.ok) throw new Error("Orange a refusé l'envoi (" + r.status + ") " + (await r.text()).slice(0, 200));
}

Deno.serve(async (req) => {
  const payload = await req.text();
  const secret = (Deno.env.get("SEND_SMS_HOOK_SECRET") ?? "").replace("v1,whsec_", "");
  let data: { user: { phone: string }; sms: { otp: string } };
  try {
    data = new Webhook(secret).verify(payload, Object.fromEntries(req.headers)) as typeof data;
  } catch (_e) {
    return reply(401, { error: { http_code: 401, message: "Signature invalide" } });
  }
  const to = String(data.user?.phone ?? "").replace(/\D/g, "");
  if (!/^2217[05678]\d{7}$/.test(to)) {
    return reply(400, { error: { http_code: 400, message: "Numéro sénégalais attendu" } });
  }
  const text = "XAMLE AGRI : votre code est " + data.sms.otp + ". Ne le donnez a personne.";
  try {
    await sendOrange(to, text);
    return reply(200, {});
  } catch (e) {
    console.error(String(e));
    return reply(500, { error: { http_code: 500, message: "Envoi SMS impossible" } });
  }
});
