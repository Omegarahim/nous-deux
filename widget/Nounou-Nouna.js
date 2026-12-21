// Nounou&Nouna : widget "Aujourd'hui" pour l'app Scriptable (iPhone).
// 1. Ouvrir ce script une fois dans Scriptable (bouton ▶) et entrer le code du couple.
// 2. Écran d'accueil : appui long, Modifier, Ajouter un widget, Scriptable, puis
//    appui long sur le widget, Modifier le widget, Script : Nounou-Nouna.

const FN = "https://msqkeuaylczcpekrdmvk.supabase.co/functions/v1/nd-today";
const KEY = "sb_publishable_8LzmII6WVn9lUSro-PcNiQ_fmu1Oe6M"; // clé publique de l'app
const APP = "https://omegarahim.github.io/nous-deux/";
const KC = "nounou-nouna-code"; // le code reste dans le trousseau de l'iPhone

const C = {
  top: new Color("#f8e0e7"), bottom: new Color("#b7d1ea"),
  ink: new Color("#3b3049"), soft: new Color("#3b3049", 0.6),
  accent: new Color("#c2557a"), late: new Color("#b3261e"), done: new Color("#3b7a57"),
};

const fm = FileManager.local();
const cachePath = fm.joinPath(fm.documentsDirectory(), "nounou-nouna-today.json");

async function askCode() {
  const a = new Alert();
  a.title = "Code du couple";
  a.message = "Le même code que dans l'app Nounou&Nouna.";
  a.addSecureTextField("Code", "");
  a.addAction("OK");
  a.addCancelAction("Annuler");
  if ((await a.presentAlert()) === -1) return false;
  Keychain.set(KC, a.textFieldValue(0).trim());
  return true;
}

async function load() {
  if (!Keychain.contains(KC)) throw new Error("Ouvrez le script dans Scriptable pour entrer le code.");
  const r = new Request(FN);
  r.method = "POST";
  r.headers = { "Content-Type": "application/json", apikey: KEY };
  r.body = JSON.stringify({ code: Keychain.get(KC) });
  r.timeoutInterval = 15;
  const j = await r.loadJSON();
  if (r.response.statusCode !== 200) throw new Error(j.error || "Erreur " + r.response.statusCode);
  j.at = Date.now();
  fm.writeString(cachePath, JSON.stringify(j));
  return j;
}

function cached() {
  try { return fm.fileExists(cachePath) ? JSON.parse(fm.readString(cachePath)) : null; } catch { return null; }
}

function build(data, err) {
  const fam = config.widgetFamily || "medium";
  const max = fam === "large" ? 9 : fam === "small" ? 3 : 4;
  const w = new ListWidget();
  const g = new LinearGradient();
  g.colors = [C.top, C.bottom];
  g.locations = [0, 1];
  w.backgroundGradient = g;
  w.setPadding(14, 16, 14, 16);
  w.url = APP;
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);

  const items = data?.items ?? [];
  const left = items.filter((i) => i.state !== "done").length;

  const head = w.addStack();
  head.centerAlignContent();
  const t = head.addText(fam === "small" ? "Aujourd'hui" : "Aujourd'hui à la maison");
  t.font = Font.boldRoundedSystemFont(15);
  t.textColor = C.ink;
  t.lineLimit = 1;
  head.addSpacer();
  if (data && fam !== "small") {
    const n = head.addText(left ? `${left} à faire` : "Tout est fait");
    n.font = Font.semiboldRoundedSystemFont(13);
    n.textColor = C.accent;
  }
  w.addSpacer(8);

  if (!data) {
    const e = w.addText(err || "Pas encore de données.");
    e.font = Font.systemFont(13);
    e.textColor = C.soft;
    w.addSpacer();
    return w;
  }
  if (!items.length) {
    const e = w.addText("Rien de prévu aujourd'hui 🌸");
    e.font = Font.mediumRoundedSystemFont(14);
    e.textColor = C.soft;
  }

  for (const it of items.slice(0, max)) {
    const row = w.addStack();
    row.centerAlignContent();
    row.spacing = 6;
    const sym = it.state === "done" ? "checkmark.circle.fill" : it.state === "late" ? "exclamationmark.circle.fill" : "circle";
    const ic = row.addImage(SFSymbol.named(sym).image);
    ic.imageSize = new Size(15, 15);
    ic.tintColor = it.state === "done" ? C.done : it.state === "late" ? C.late : C.accent;
    const col = row.addStack();
    col.layoutVertically();
    const title = col.addText(it.title);
    title.font = Font.semiboldRoundedSystemFont(fam === "small" ? 13 : 14);
    title.textColor = it.state === "done" ? C.soft : C.ink;
    title.lineLimit = 1;
    if (fam !== "small") {
      const meta = [it.who, it.moment, it.state === "late" ? "en retard" : ""].filter(Boolean).join(" · ");
      const m = col.addText(meta);
      m.font = Font.systemFont(11);
      m.textColor = it.state === "late" ? C.late : C.soft;
      m.lineLimit = 1;
    }
    row.addSpacer();
    w.addSpacer(fam === "small" ? 4 : 5);
  }
  if (items.length > max) {
    const more = w.addText(`+ ${items.length - max} autre${items.length - max > 1 ? "s" : ""}`);
    more.font = Font.systemFont(11);
    more.textColor = C.soft;
  }
  w.addSpacer();
  if (err) {
    const e = w.addText("Hors ligne, liste d'avant");
    e.font = Font.systemFont(10);
    e.textColor = C.soft;
  }
  return w;
}

if (config.runsInApp && Keychain.contains(KC)) {
  const a = new Alert();
  a.title = "Nounou&Nouna";
  a.addAction("Voir le widget");
  a.addAction("Changer le code");
  if ((await a.presentSheet()) === 1) Keychain.remove(KC);
}
if (config.runsInApp && !Keychain.contains(KC)) await askCode();

let data = null, err = null;
try {
  data = await load();
} catch (e) {
  err = e.message;
  if (/incorrect/i.test(err) && config.runsInApp) {
    Keychain.remove(KC);
    const a = new Alert();
    a.title = "Code incorrect";
    a.message = "Relancez le script pour entrer le bon code.";
    a.addAction("OK");
    await a.presentAlert();
  }
  if (!/incorrect|Ouvrez/i.test(err)) data = cached();
}

const widget = build(data, err);
if (config.runsInWidget) Script.setWidget(widget);
else await widget.presentMedium();
Script.complete();
