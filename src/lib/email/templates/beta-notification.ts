/**
 * Beta-inscription email body — mirrors the legacy PHP beta template.
 */

export interface BetaBodyParams {
  email: string;
  alreadyRegistered: boolean;
  source?: string;
  platform?: string;
}

function defaultTimestamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(
    d.getUTCDate()
  )} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

export function buildBetaBody(
  email: string,
  alreadyRegistered: boolean,
  source: string = "site-climagile.fr",
  platform: string = "web"
): string {
  const lines: string[] = [
    "Nouvelle inscription à la bêta de l'application Climagile.",
    "",
    "Email : " + email,
    "Source : " + source,
    "Platform : " + platform,
    "Date : " + defaultTimestamp(),
    "Statut : " + (alreadyRegistered ? "déjà inscrit" : "nouveau"),
    "",
    "---",
  ];

  if (alreadyRegistered) {
    lines.push(
      "Cet email était déjà inscrit. Aucun nouvel email envoyé à l'utilisateur."
    );
    lines.push(
      "Vous pouvez le relancer manuellement si nécessaire (voir dashboard)."
    );
  } else {
    lines.push(
      "Merci de confirmer l'inscription manuellement dans le dashboard admin."
    );
    lines.push(
      "L'utilisateur va recevoir un email de bienvenue avec le lien de téléchargement."
    );
  }

  return lines.join("\n");
}
