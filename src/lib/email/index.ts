/**
 * Public surface of the email module.
 */
export {
  sendLeadNotification,
  sendBetaNotification,
} from "./service";
export {
  buildLeadSubject,
  buildBetaSubject,
  type LeadSegment,
} from "./subjects";
export {
  buildLeadBody,
  type LeadData,
  type LeadInput,
  type LeadInputPiece,
  type LeadResultSimple,
  type LeadResultPieces,
} from "./templates/lead-notification";
export {
  buildBetaBody,
  type BetaBodyParams,
} from "./templates/beta-notification";
export { getTransporter, _resetTransporter } from "./transport";
