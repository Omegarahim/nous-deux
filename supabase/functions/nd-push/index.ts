// Fonction "push" de Nous deux : notifications sur l'iPhone, même appli fermée, avec la pastille de l'icône.
// - GET ?key : clé publique VAPID (créée au premier appel, gardée dans push_config).
// - POST {id} avec l'en-tête x-hook-secret (déclencheur de la base) : envoie la notification aux destinataires.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

type Cfg = { hook_secret: string; vapid_public: string | null; vapid_private: string | null };
async function config(): Promise<Cfg> {
  const { data, error } = await admin.from("push_config").select("*").eq("id", 1).single();
  if (error) throw error;
  if (!data.vapid_public) {
    const k = webpush.generateVAPIDKeys();
    await admin.from("push_config").update({ vapid_public: k.publicKey, vapid_private: k.privateKey }).eq("id", 1).is("vapid_public", null);
    const { data: d2 } = await admin.from("push_config").select("*").eq("id", 1).single();
    return d2 as Cfg;
  }
  return data as Cfg;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    const cfg = await config();
    if (req.method === "GET" || body.action === "key") return json({ key: cfg.vapid_public });
    if (req.headers.get("x-hook-secret") !== cfg.hook_secret) return json({ error: "Accès refusé" }, 403);

    const { data: item } = await admin.from("items").select("data").eq("col", "activity").eq("id", String(body.id)).single();
    if (!item) return json({ ok: 0 });
    const a = item.data as { kind: string; task: string; by: string; to: string[]; who?: string };
    const { data: m } = await admin.from("items").select("data").eq("col", "members").eq("id", a.by).single();
    const who = (m?.data as { name?: string })?.name || "Votre moitié";
    const task = a.task.length > 120 ? a.task.slice(0, 119) + "…" : a.task;
    const both = a.who === "both";
    const noteFor = (u: string) => a.kind === "reminder"
      ? { title: "Rappel de tâche", body: both ? `« ${task} » pour vous deux` : `« ${task} » pour vous`, url: "#accueil" }
      : a.kind === "done"
      ? { title: "Tâche terminée ✓", body: `${who} a terminé « ${task} »`, url: "#accueil" }
      : u === a.by
        ? { title: both ? "Tâche commune ajoutée" : "Tâche ajoutée", body: both ? `Vous avez ajouté « ${task} » pour vous deux` : `Vous avez ajouté « ${task} » pour vous`, url: "#accueil" }
        : both
          ? { title: "Nouvelle tâche commune", body: `${who} a ajouté « ${task} » pour vous deux`, url: "#accueil" }
          : { title: "Nouvelle tâche pour vous", body: `${who} vous a donné « ${task} »`, url: "#accueil" };

    webpush.setVapidDetails("mailto:notifications@nous-deux.app", cfg.vapid_public!, cfg.vapid_private!);
    let ok = 0;
    const { data: subs } = await admin.from("push_subscriptions").select("*").in("user_id", a.to ?? []);
    for (const s of subs ?? []) {
      const { data: badge } = await admin.rpc("badge_count", { u: s.user_id });
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify({ ...noteFor(s.user_id), tag: String(body.id), badge: Number(badge) || 0 }), { TTL: 86400, urgency: "high" });
        ok++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await admin.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
        else console.error("push", code, (e as Error).message);
      }
    }
    return json({ ok });
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message }, 500);
  }
});
