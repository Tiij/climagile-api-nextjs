/**
 * Lead-notification email body — mirrors the legacy PHP `Mailer::buildLeadBody`.
 *
 * Sections:
 *  - Header
 *  - Mode / Date / Source / Platform
 *  - Particulier opt-in flag
 *  - Contact block
 *  - Result summary
 *  - Input details (mode-specific)
 *  - Segment + storage notice
 */
export interface LeadInputPiece {
  nom?: string;
  surface?: number | string;
  isolation?: string;
  exposition?: string;
  vitrage?: string;
}

export interface LeadInput {
  typeInstallation?: string;
  surface?: number | string;
  volume?: number | string;
  usage?: string;
  isolation?: string;
  exposition?: string;
  vitrage?: string;
  zone?: string;
  pieces?: LeadInputPiece[];
}

export interface LeadResultSimple {
  puissanceMin?: number | string;
  puissanceRecommandee?: number | string;
  puissanceMax?: number | string;
}

export interface LeadResultPieces {
  puissanceFroid?: number | string;
  puissanceChaud?: number | string;
}

export interface LeadData {
  mode?: "simple" | "pieces" | string;
  timestamp?: string;
  source?: string;
  platform?: "web" | "ios" | "android" | string;
  app_version?: string;
  particulierDevis?: boolean | 0 | 1 | "0" | "1";
  nom?: string;
  societe?: string;
  resultat?: LeadResultSimple & LeadResultPieces;
  input?: LeadInput;
}

function isB2C(data: LeadData): boolean {
  return Boolean(data.particulierDevis);
}

function formatResultSummary(mode: string, resultat: LeadData["resultat"]): string {
  const r = resultat ?? {};
  if (mode === "simple" && r.puissanceRecommandee !== undefined) {
    return `min=${r.puissanceMin ?? "?"} / rec=${r.puissanceRecommandee} / max=${
      r.puissanceMax ?? "?"
    } kW`;
  }
  if (mode === "pieces" && r.puissanceFroid !== undefined) {
    return `froid=${r.puissanceFroid ?? "?"} kW / chaud=${r.puissanceChaud ?? "?"} kW`;
  }
  return "(non disponible)";
}

function defaultTimestamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(
    d.getUTCDate()
  )} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

export function buildLeadBody(data: LeadData): string {
  const b2c = isB2C(data);
  const mode = data.mode ?? "";
  const platform = data.platform ?? "web";
  const platformStr = data.app_version
    ? `${platform} (v${data.app_version})`
    : platform;

  const lines: string[] = [
    "Nouveau lead capturé sur climagile.fr",
    "",
    "Mode : " + (mode ? mode.toUpperCase() : "?"),
    "Date : " + (data.timestamp ?? defaultTimestamp()),
    "Source : " + (data.source ?? "site-climagile.fr"),
    "Platform : " + platformStr,
    "Particulier (opt-in transmission artisans RGE) : " + (b2c ? "OUI" : "non"),
    "",
    "--- Contact ---",
    "Nom : " + (data.nom ?? "?"),
    "Société : " + (data.societe ? data.societe : "(vide)"),
    "Email : (voir MySQL, table leads)",
    "Téléphone : (voir MySQL, table leads)",
    "",
    "--- Résultat ---",
    formatResultSummary(mode, data.resultat),
    "",
    "--- Paramètres d'entrée (rappel) ---",
  ];

  const input = data.input ?? {};
  if (mode === "simple") {
    lines.push("Type : " + (input.typeInstallation ?? "-"));
    lines.push("Surface : " + (input.surface ?? "-") + " m²");
    lines.push("Volume : " + (input.volume ?? "-") + " m³");
    lines.push("Usage : " + (input.usage ?? "-"));
    lines.push("Isolation : " + (input.isolation ?? "-"));
    lines.push("Exposition : " + (input.exposition ?? "-"));
    lines.push("Vitrage : " + (input.vitrage ?? "-"));
    lines.push("Zone : " + (input.zone ?? "-"));
  } else if (mode === "pieces" && Array.isArray(input.pieces)) {
    lines.push("Type : " + (input.typeInstallation ?? "-"));
    lines.push("Usage : " + (input.usage ?? "-"));
    lines.push("Zone : " + (input.zone ?? "-"));
    lines.push("Nb pièces : " + input.pieces.length);
    for (let i = 0; i < input.pieces.length; i++) {
      const p = input.pieces[i]!;
      const idx = i + 1;
      const name = p.nom ?? "-";
      const surface = p.surface ?? "-";
      const iso = p.isolation ?? "-";
      const exp = p.exposition ?? "-";
      const vit = p.vitrage ?? "-";
      lines.push(`  Pièce ${idx} : ${name} · ${surface} m² · ${iso} · ${exp} · ${vit}`);
    }
  }

  lines.push("");
  lines.push("---");
  lines.push(
    "Segment : " +
      (b2c
        ? "B2C (particulier, opt-in transmission artisans RGE)"
        : "B2B (professionnel)")
  );
  lines.push(
    "Le lead est stocké dans la table `leads` de MySQL (colonne payload_json contient input + resultat complet)."
  );
  lines.push(
    "Pour rééditer le PDF, lire la ligne et rejouer le calcul avec les inputs stockés."
  );

  return lines.join("\n");
}
