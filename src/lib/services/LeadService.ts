/**
 * LeadService.ts — Service métier de capture de leads
 *
 * Orchestre la création d'un lead :
 *   1. Validation stricte du payload (Zod)
 *   2. Stockage MySQL (Drizzle) — INSERT
 *   3. Envoi email de notification (best-effort, hors transaction)
 *   4. Logging structuré
 *
 * Toute la logique métier (vs HTTP) est ici, ce qui permet de la tester
 * unitairement sans mocker un contexte HTTP.
 *
 * Mirrors the legacy `lib/LeadService.php`.
 */
import { db } from "@/lib/db";
import { leads } from "@/lib/db/schema";
import { leadPayloadSchema, type LeadPayload } from "@/lib/validation";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { sendLeadNotification } from "@/lib/email/service";
import { buildLeadSubject } from "@/lib/email/subjects";
import { buildLeadBody } from "@/lib/email/templates/lead-notification";

export type LeadSegment = "B2B" | "B2C";

export type CreateLeadResult =
  | { ok: true; leadId: number; segment: LeadSegment }
  | { ok: false; errors: string[] };

interface ResultatLike {
  puissanceMin?: number | string;
  puissanceRecommandee?: number | string;
  puissanceMax?: number | string;
  puissanceFroid?: number | string;
  puissanceChaud?: number | string;
}

/**
 * Crée un lead complet : validation + insertion + email.
 *
 * @param payload        Payload déjà JSON décodé (objet)
 * @param correlationId  Request-correlation ID (pour les logs)
 */
export async function createLead(
  payload: unknown,
  correlationId: string
): Promise<CreateLeadResult> {
  // 1. Validation
  const validation = leadPayloadSchema.safeParse(payload);
  if (!validation.success) {
    const errors = validation.error.issues.map((i) => i.message);
    logger.warn(
      { event: "lead_validation_failed", correlation_id: correlationId, errors },
      "lead validation failed"
    );
    return { ok: false, errors };
  }

  const data = validation.data;

  // 2. Insertion MySQL
  let leadId: number;
  let segment: LeadSegment;
  try {
    const isB2C = Boolean(data.particulierDevis);
    segment = isB2C ? "B2C" : "B2B";
    const resultSummary = buildResultSummary(data.mode, data.resultat as ResultatLike);
    const payloadJson = JSON.stringify(payload);

    const tsDT = data.timestamp ? new Date(data.timestamp) : new Date();

    const insertResult = await db.insert(leads).values({
      timestamp: tsDT,
      nom: data.nom,
      societe: data.societe && data.societe.length > 0 ? data.societe : null,
      email: data.email,
      telephone: data.telephone,
      typeInstallation: data.typeInstallation,
      mode: data.mode,
      segment,
      particulierDevis: isB2C ? 1 : 0,
      puissanceKw: resultSummary !== "" ? resultSummary : null,
      source: data.source ?? "site-climagile.fr",
      platform: data.platform,
      appVersion: data.app_version ?? null,
      payloadJson: payloadJson as unknown as Record<string, unknown>,
      projectId: data.project_id ?? null,
    });

    // Drizzle MySQL exposes `insertId` on the OkPacket / result.
    const rawId = (insertResult as unknown as { insertId?: number | string })
      .insertId;
    leadId =
      typeof rawId === "string"
        ? Number.parseInt(rawId, 10)
        : (rawId as number);
    if (!Number.isFinite(leadId) || leadId <= 0) {
      throw new Error("Failed to retrieve lead id from insert result");
    }

    logger.info(
      {
        event: "lead_created",
        correlation_id: correlationId,
        lead_id: leadId,
        segment,
        mode: data.mode,
        type: data.typeInstallation,
      },
      "lead created"
    );
  } catch (err) {
    logger.error(
      {
        event: "lead_insert_failed",
        correlation_id: correlationId,
        error: err instanceof Error ? err.message : String(err),
      },
      "lead insert failed"
    );
    return { ok: false, errors: ["Storage unavailable."] };
  }

  // 3. Email de notification (best-effort, hors transaction)
  const to = env.CLIMAGILE_LEADS_TO;
  if (to && to.length > 0) {
    const subject = buildLeadSubject(
      segment,
      data.mode,
      data.societe ?? "",
      data.nom
    );
    const body = buildLeadBody({
      mode: data.mode,
      timestamp: data.timestamp ?? new Date().toISOString(),
      source: data.source,
      platform: data.platform,
      app_version: data.app_version,
      particulierDevis: data.particulierDevis,
      nom: data.nom,
      societe: data.societe,
      resultat: data.resultat as
        | (ResultatLike & { hypotheses?: string[] })
        | undefined,
      input: data.input as never,
    });
    await sendLeadNotification(to, subject, body, data.email);
  }

  return { ok: true, leadId, segment };
}

/**
 * Construit le résumé lisible d'un résultat de calcul.
 *
 *   - mode=simple : `min=X / rec=Y / max=Z kW`
 *   - mode=pieces : `froid=X kW / chaud=Y kW`
 *
 * Mirrors `LeadService::buildResultSummary` in the legacy PHP.
 */
function buildResultSummary(
  mode: string,
  resultat: ResultatLike
): string {
  if (!resultat || typeof resultat !== "object") return "";

  if (mode === "simple" && resultat.puissanceRecommandee !== undefined) {
    return `min=${resultat.puissanceMin ?? "?"} / rec=${resultat.puissanceRecommandee} / max=${resultat.puissanceMax ?? "?"} kW`;
  }

  if (mode === "pieces" && resultat.puissanceFroid !== undefined) {
    return `froid=${resultat.puissanceFroid ?? "?"} kW / chaud=${resultat.puissanceChaud ?? "?"} kW`;
  }

  return "";
}
