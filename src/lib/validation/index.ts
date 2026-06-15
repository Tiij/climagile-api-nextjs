/**
 * Public entry point for the validation layer.
 *
 * Consumers should import from "@/lib/validation" (or this module) and use
 * the exported schemas to validate incoming request payloads.
 */
export {
  DISPOSABLE_EMAIL_DOMAINS,
  nameSchema,
  companySchema,
  emailSchema,
  phoneSchema,
  stringWithLength,
} from "./common";

export {
  leadPayloadSchema,
  pieceSchema,
  piecesArraySchema,
  type LeadPayload,
  type Piece,
  type ResultatSimple,
  type ResultatPieces,
} from "./lead";

export {
  betaInscriptionSchema,
  type BetaInscriptionPayload,
} from "./beta";
