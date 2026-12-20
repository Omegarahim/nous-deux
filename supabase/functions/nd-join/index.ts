// Fonction "join" de Nous deux : accès sans compte personnel.
// La première personne choisit le code du couple ; ensuite, chacun entre ce code et son prénom.
// En coulisses, un compte technique par prénom (deux au maximum) est créé ou réutilisé, avec un mot de passe
// aléatoire renvoyé au téléphone, qui garde ensuite sa session.
import { createClient } from "npm:@supabase/supabase-js@2";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
const MAX = 2;

async function sha(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("nous-deux:" + s));
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
const slug = (n: string) => n.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "x";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Méthode non permise" }, 405);
  const { code, name } = await req.json().catch(() => ({}));
  const c = String(code ?? "").trim(), n = String(name ?? "").trim().slice(0, 40);
  if (c.length < 6) return json({ error: "Le code doit faire au moins 6 caractères" }, 400);
  if (!n) return json({ error: "Entrez votre prénom" }, 400);

  const { data: cfg } = await admin.from("couple_config").select("*").eq("id", 1).maybeSingle();
  const h = await sha(c);
  if (!cfg?.code_hash) {
    await admin.from("couple_config").upsert({ id: 1, code_hash: h });
  } else if (cfg.code_hash !== h) {
    await new Promise((r) => setTimeout(r, 1200)); // freine les essais au hasard
    return json({ error: "Code du couple incorrect" }, 403);
  }

  const email = `${slug(n)}@nous-deux.app`;
  const password = crypto.randomUUID() + crypto.randomUUID();
  const { data: list, error: le } = await admin.auth.admin.listUsers({ page: 1, perPage: 10 });
  if (le) return json({ error: le.message }, 500);
  const couple = new Set(((await admin.from("couple_members").select("user_id")).data ?? []).map((r) => r.user_id));
  const existing = list.users.find((u) => u.email === email && couple.has(u.id));
  if (existing) {
    // Même prénom : on garde le compte (et ses données), avec un nouveau mot de passe pour ce téléphone.
    // Les autres téléphones de la même personne restent connectés grâce à leur session.
    const { error } = await admin.auth.admin.updateUserById(existing.id, { password });
    if (error) return json({ error: error.message }, 500);
  } else {
    if (couple.size >= MAX) {
      const names = list.users.filter((u) => couple.has(u.id)).map((u) => (u.user_metadata as { name?: string })?.name).filter(Boolean).join(" et ");
      return json({ error: `Le couple est déjà complet (${names}). Entrez l’un de ces prénoms.` }, 403);
    }
    const old = list.users.find((u) => u.email === email);
    if (old) await admin.auth.admin.deleteUser(old.id); // reste d'un essai précédent, hors couple
    const { data: made, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name: n } });
    if (error) return json({ error: error.message }, 500);
    await admin.from("couple_members").insert({ user_id: made.user.id });
  }
  return json({ email, password });
});
