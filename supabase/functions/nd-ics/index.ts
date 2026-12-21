// Fonction "ics" de Nous deux : télécharge un calendrier iCloud public (lien webcal://…icloud.com/…)
// pour l'appli, qui ne peut pas le lire directement (CORS). Réservé aux personnes connectées, et aux liens iCloud.
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const { url } = await req.json().catch(() => ({}));
  let u: URL;
  try { u = new URL(String(url ?? "").trim().replace(/^webcals?:\/\//i, "https://")); } catch { return json({ error: "Lien invalide" }, 400); }
  if (u.protocol !== "https:" || !(u.hostname === "icloud.com" || u.hostname.endsWith(".icloud.com"))) return json({ error: "Collez un lien de calendrier iCloud (webcal://…icloud.com/…)" }, 400);
  const r = await fetch(u.href, { headers: { "User-Agent": "Mozilla/5.0 NousDeux" }, redirect: "follow" }).catch(() => null);
  if (!r || !r.ok) return json({ error: "Calendrier introuvable : vérifiez que le partage public est activé" }, 502);
  const text = await r.text();
  if (text.length > 8_000_000 || !text.includes("BEGIN:VCALENDAR")) return json({ error: "Ce lien ne renvoie pas un calendrier" }, 422);
  return json({ ics: text });
});
