import { z } from "zod";
import { emailSchema, stringWithLength } from "./common";

/**
 * Beta inscription payload validation.
 *
 * Mirrors the light validation done in the legacy `Inscription.php` controller.
 * The endpoint is a simple waitlist sign-up so we only check the email format
 * and a couple of optional metadata fields.
 */

export const betaInscriptionSchema = z.object({
  email: emailSchema,
  source: stringWithLength("source", 1, 80).default("cta-install-appli"),
  platform: z
    .enum(["web", "ios", "android"])
    .default("web"),
});

export type BetaInscriptionPayload = z.infer<typeof betaInscriptionSchema>;
