import { z } from "zod";
import {
  nameSchema,
  companySchema,
  emailSchema,
  phoneSchema,
  stringWithLength,
} from "./common";

/**
 * Lead payload validation.
 *
 * Mirrors `Validator::validateLeadPayload` in the legacy PHP codebase.
 * The result is a single Zod schema that:
 *   - strictly enforces required fields (nom, email, telephone, typeInstallation, mode)
 *   - applies sensible defaults (particulierDevis=false, source="site-climagile.fr",
 *     platform="web")
 *   - validates the `resultat` object according to the declared `mode`
 *   - validates the `input.pieces` array (when present)
 *   - stays permissive on `input` so the front-end can evolve without breaking
 *     the API
 */

// --------------------------------------------------------------------------
// Pieces (used by mode=pieces resultat.detailPieces and by input.pieces)
// --------------------------------------------------------------------------
export const pieceSchema = z.object({
  nom: z
    .string()
    .min(1, "piece.nom: champ obligatoire")
    .max(60, "piece.nom: trop long (max 60)")
    .optional()
    .default(""),
  surface: z
    .number()
    .min(0, "piece.surface: valeur négative")
    .max(10000, "piece.surface: valeur hors bornes (0-10000)")
    .optional(),
  hauteurSousPlafond: z
    .number()
    .min(0, "piece.hauteurSousPlafond: valeur négative")
    .max(20, "piece.hauteurSousPlafond: valeur hors bornes (0-20)")
    .optional(),
  isolation: z.string().max(120).optional(),
  exposition: z.string().max(120).optional(),
  vitrage: z.string().max(120).optional(),
  usage: z.string().max(120).optional(),
  id: z.string().max(64).optional(),
});

export const piecesArraySchema = z.array(pieceSchema).max(100);

// --------------------------------------------------------------------------
// Resultat (validated per-mode)
// --------------------------------------------------------------------------
const boundedNumber = (min: number, max: number) =>
  z
    .number()
    .min(min, `hors bornes [${min}, ${max}]`)
    .max(max, `hors bornes [${min}, ${max}]`);

const resultatSimpleSchema = z.object({
  puissanceMin: boundedNumber(0, 100),
  puissanceRecommandee: boundedNumber(0, 100),
  puissanceMax: boundedNumber(0, 100),
  deltaT: boundedNumber(0, 100),
  ratioApplique: boundedNumber(0, 100),
  puissanceFroid: boundedNumber(0, 100).optional(),
  puissanceChaud: boundedNumber(0, 100).optional(),
  consoAnnuelleKwh: boundedNumber(0, 1000000).optional(),
  economiesVsGazEuros: z.number().int().min(0).optional(),
  hypotheses: z
    .array(z.string().max(200))
    .max(50)
    .optional(),
});

const resultatPiecesSchema = z.object({
  puissanceFroid: boundedNumber(0, 1000),
  puissanceChaud: boundedNumber(0, 1000),
  puissanceRecommandee: boundedNumber(0, 1000),
  totalSurface: boundedNumber(0, 10000),
  detailPieces: piecesArraySchema.optional(),
  hypotheses: z
    .array(z.string().max(200))
    .max(50)
    .optional(),
});

// --------------------------------------------------------------------------
// input (permissive; only pieces is strictly validated when present)
// --------------------------------------------------------------------------
const inputSchema = z
  .object({
    pieces: piecesArraySchema.optional(),
  })
  .passthrough();

// --------------------------------------------------------------------------
// Main schema
// --------------------------------------------------------------------------
export const leadPayloadSchema = z
  .object({
    nom: nameSchema,
    societe: companySchema.optional(),
    email: emailSchema,
    telephone: phoneSchema,
    typeInstallation: z.enum(["air-air", "air-eau"], {
      errorMap: () => ({
        message: "typeInstallation: valeur non autorisée (attendu: air-air, air-eau)",
      }),
    }),
    mode: z.enum(["simple", "pieces"], {
      errorMap: () => ({
        message: "mode: valeur non autorisée (attendu: simple, pieces)",
      }),
    }),
    particulierDevis: z
      .boolean()
      .default(false),
    source: stringWithLength("source", 1, 80).default("site-climagile.fr"),
    platform: z
      .enum(["web", "ios", "android"])
      .default("web"),
    app_version: stringWithLength("app_version", 1, 20).optional(),
    project_id: stringWithLength("project_id", 1, 60).optional(),
    timestamp: z
      .string()
      .datetime({ message: "timestamp: format de date invalide" })
      .optional(),
    resultat: z.unknown(),
    input: inputSchema.optional(),
  })
  // Custom cross-field validation: resultat must conform to declared mode
  .superRefine((data, ctx) => {
    if (data.resultat === undefined || data.resultat === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["resultat"],
        message: "resultat: champ obligatoire",
      });
      return;
    }
    if (data.mode === "simple") {
      const r = resultatSimpleSchema.safeParse(data.resultat);
      if (!r.success) {
        for (const issue of r.error.issues) {
          ctx.addIssue({
            ...issue,
            path: ["resultat", ...issue.path],
          });
        }
      }
    } else {
      const r = resultatPiecesSchema.safeParse(data.resultat);
      if (!r.success) {
        for (const issue of r.error.issues) {
          ctx.addIssue({
            ...issue,
            path: ["resultat", ...issue.path],
          });
        }
      }
    }
  });

export type LeadPayload = z.infer<typeof leadPayloadSchema>;
export type Piece = z.infer<typeof pieceSchema>;
export type ResultatSimple = z.infer<typeof resultatSimpleSchema>;
export type ResultatPieces = z.infer<typeof resultatPiecesSchema>;
