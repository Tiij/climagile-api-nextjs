/**
 * Email subject builders — mirror the legacy PHP `Mailer::buildLeadSubject` /
 * beta subject logic.
 */

export type LeadSegment = "B2B" | "B2C";

/**
 * Build the subject line of a lead notification email.
 *
 * Format: `[Climagile] ${segment} · Nouveau lead ${mode.toUpperCase()} — ${societeOrNom || nom} (${nom})`
 */
export function buildLeadSubject(
  segment: LeadSegment,
  mode: string,
  societeOrNom: string,
  nom: string
): string {
  const seg = segment;
  const m = (mode || "").toUpperCase();
  const head = (societeOrNom && societeOrNom.length > 0 ? societeOrNom : nom) || "";
  const safeNom = nom || "";
  return `[Climagile] ${seg} · Nouveau lead ${m} — ${head} (${safeNom})`;
}

/**
 * Build the subject line of a beta inscription email.
 */
export function buildBetaSubject(alreadyRegistered: boolean): string {
  if (alreadyRegistered) {
    return "[Climagile] Rappel : email déjà inscrit à la bêta";
  }
  return "[Climagile] Nouvelle inscription bêta appli";
}
