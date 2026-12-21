// Fonction "today" de Nous deux : la liste des tâches du jour, pour le widget Scriptable.
// Lecture seule. Elle demande le code du couple (comme nd-join) et ne renvoie que titre, personne, état et moment.
import { createClient } from "npm:@supabase/supabase-js@2";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

async function sha(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("nous-deux:" + s));
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

const TZ = "Europe/Paris";
const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const dayOf = (ms: number) => fmt.format(new Date(ms));
const wd = (ds: string) => new Date(ds + "T12:00:00Z").getUTCDay();
const dnum = (ds: string) => Math.round(Date.parse(ds + "T00:00:00Z") / 86400000);

// deno-lint-ignore no-explicit-any
function falls(r: any, ds: string) {
  const c = dayOf(Number(r.createdAt) || 0);
  if (ds < c) return false;
  const day = Number(r.day);
  switch (r.freq) {
    case "daily": return true;
    case "weekly": return wd(ds) === day;
    case "biweekly": {
      if (wd(ds) !== day) return false;
      const first = dnum(c) + ((day - wd(c) + 7) % 7);
      return ((dnum(ds) - first) / 7) % 2 === 0;
    }
    case "monthly": {
      const [y, m, d] = ds.split("-").map(Number);
      const dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
      return d === Math.min(day, dim);
    }
    default: return false;
  }
}
const MOMENT: Record<string, string> = { matin: "Matin", midi: "Midi", soir: "Soir" };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Méthode non permise" }, 405);
  const { code } = await req.json().catch(() => ({}));
  const { data: cfg } = await admin.from("couple_config").select("code_hash").eq("id", 1).maybeSingle();
  if (!cfg?.code_hash || cfg.code_hash !== (await sha(String(code ?? "").trim()))) {
    await new Promise((r) => setTimeout(r, 1200)); // freine les essais au hasard
    return json({ error: "Code du couple incorrect" }, 403);
  }
  const { data: rows, error } = await admin.from("items").select("col,id,data").in("col", ["members", "tasks", "recurring"]);
  if (error) return json({ error: error.message }, 500);

  const today = dayOf(Date.now());
  const names: Record<string, string> = {};
  for (const r of rows ?? []) if (r.col === "members") names[r.id] = r.data?.name ?? "";
  const who = (id: string) => names[id] || "Tous les deux";
  const late = [], now = [], done = [];
  for (const { col, data: t } of rows ?? []) {
    if (!t) continue;
    if (col === "tasks") {
      const item = { title: t.title ?? "", who: who(t.who), moment: "" };
      if (t.done) { if (t.doneAt && dayOf(t.doneAt) === today) done.push({ ...item, state: "done" }); }
      else if (t.due && t.due < today) late.push({ ...item, state: "late" });
      else if (t.due === today) now.push({ ...item, state: "today" });
    } else if (col === "recurring" && falls(t, today)) {
      const item = { title: t.title ?? "", who: who(t.who), moment: MOMENT[t.moment] ?? "" };
      if (t.doneFor === today) done.push({ ...item, state: "done" }); else now.push({ ...item, state: "today" });
    }
  }
  return json({ day: today, items: [...late, ...now, ...done].slice(0, 30) });
});
