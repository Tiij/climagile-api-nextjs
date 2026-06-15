/**
 * BetaService.ts — Service métier d'inscription à la bêta fermée
 *
 * Orchestre l'inscription d'un email à la liste d'attente de l'appli :
 *   1. Validation stricte du payload (Zod)
 *   2. Insertion MySQL idempotente (INSERT IGNORE)
 *   3. Envoi email de notification (best-effort)
 *   4. Logging structuré
 *
 * Mirrors the legacy `api/beta.php` body (sans la partie pipeline HTTP).
 */
import { db } from "@/lib/db";
import { betaInscriptions } from "@/lib/db/schema";
import { betaInscriptionSchema } from "@/lib/validation";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { sendBetaNotification } from "@/lib/email/service";
import { buildBetaSubject } from "@/lib/email/subjects";
import { buildBetaBody } from "@/lib/email/templates/beta-notification";

export type CreateBetaInscriptionResult =
  | { ok: true; alreadyRegistered: boolean }
  | { ok: false; errors: string[] };

/**
 * Crée une inscription bêta : validation + insertion idempotente + email.
 *
 * @param payload        Payload déjà JSON décodé (objet)
 * @param correlationId  Request-correlation ID (pour les logs)
 */
export async function createBetaInscription(
  payload: unknown,
  correlationId: string
): Promise<CreateBetaInscriptionResult> {
  // 1. Validation
  const validation = betaInscriptionSchema.safeParse(payload);
  if (!validation.success) {
    const errors = validation.error.issues.map((i) => i.message);
    logger.warn(
      { event: "beta_validation_failed", correlation_id: correlationId, errors },
      "beta validation failed"
    );
    return { ok: false, errors };
  }

  const data = validation.data;

  // 2. Insertion MySQL idempotente (INSERT IGNORE)
  let alreadyRegistered: boolean;
  try {
    const insertResult = await db
      .insert(betaInscriptions)
      .values({
        email: data.email,
        source: data.source,
        platform: data.platform,
      })
      .onDuplicateKeyUpdate({ set: { email: data.email } });

    // rowCount > 0 => nouvel insert ; 0 => doublon ignoré
    const rowCount = (insertResult as unknown as { affectedRows?: number })
      .affectedRows;
    // Drizzle MySQL driver returns `affectedRows` on the result; some
    // builds use `0` for a duplicate-key no-op. Be defensive.
    const inserted =
      typeof rowCount === "number" ? rowCount > 0 : true;
    alreadyRegistered = !inserted;

    logger.info(
      {
        event: "beta_inscription",
        correlation_id: correlationId,
        already_registered: alreadyRegistered,
        source: data.source,
        platform: data.platform,
      },
      "beta inscription processed"
    );
  } catch (err) {
    logger.error(
      {
        event: "beta_insert_failed",
        correlation_id: correlationId,
        error: err instanceof Error ? err.message : String(err),
      },
      "beta insert failed"
    );
    return { ok: false, errors: ["Storage unavailable."] };
  }

  // 3. Email de notification (best-effort)
  const to = env.CLIMAGILE_BETA_TO;
  if (to && to.length > 0) {
    const subject = buildBetaSubject(alreadyRegistered);
    const body = buildBetaBody(
      data.email,
      alreadyRegistered,
      data.source,
      data.platform
    );
    await sendBetaNotification(to, subject, body, data.email);
  }

  return { ok: true, alreadyRegistered };
}
