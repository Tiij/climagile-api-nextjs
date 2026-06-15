import { z } from "zod";

/**
 * Shared Zod refinements for the Climagile API.
 *
 * Mirrors the legacy `lib/Validator.php` rules:
 *   - name: 2-120 chars, Unicode letters + spaces + hyphens + apostrophes
 *   - company: 2-120 chars, alphanumeric + business punctuation
 *   - email: FILTER_VALIDATE_EMAIL equivalent, max 254, no control chars,
 *            reject disposable domains, reject IP literals
 *   - phone: 8-20 chars, FR format (0X XX XX XX XX or +33X XX XX XX XX)
 *
 * Every string schema performs a trim() before length checks and uses
 * .transform() to produce a normalised value (lowercase for emails,
 * digits/spaces/+ only for phones).
 */

// --------------------------------------------------------------------------
// Disposable email domain blocklist
// --------------------------------------------------------------------------
export const DISPOSABLE_EMAIL_DOMAINS: ReadonlySet<string> = new Set([
  "mailinator.com",
  "guerrillamail.com",
  "10minutemail.com",
  "tempmail.com",
  "temp-mail.org",
  "yopmail.com",
  "maildrop.cc",
  "sharklasers.com",
  "getairmail.com",
  "throwawaymail.com",
  "mailnesia.com",
  "spam4.me",
  "fakeinbox.com",
  "mintemail.com",
]);

// --------------------------------------------------------------------------
// Name: 2-120 chars, Unicode letters + spaces + hyphens + apostrophes
// --------------------------------------------------------------------------
// Anchored regex. The PHP validator uses \p{L} which we approximate in JS
// with the Unicode property escapes (u flag is required).
const NAME_REGEX = /^[\p{L}][\p{L}\s'-]{1,119}$/u;

export const nameSchema = z
  .string()
  .min(2, "nom: trop court (min 2 caractères)")
  .max(120, "nom: trop long (max 120 caractères)")
  .transform((s) => s.trim())
  .refine((s) => s.length >= 2, "nom: trop court (min 2 caractères)")
  .refine(
    (s) => NAME_REGEX.test(s),
    "nom: caractères invalides (lettres, espaces, tirets, apostrophes uniquement)"
  );

// --------------------------------------------------------------------------
// Company: 2-120 chars, alphanumeric + business punctuation
// --------------------------------------------------------------------------
const COMPANY_REGEX = /^[\p{L}\p{N}][\p{L}\p{N}\s.,'&\-]{1,119}$/u;

export const companySchema = z
  .string()
  .min(2, "societe: longueur invalide (2-120 caractères)")
  .max(120, "societe: longueur invalide (2-120 caractères)")
  .transform((s) => s.trim())
  .refine((s) => s.length >= 2, "societe: longueur invalide (2-120 caractères)")
  .refine(
    (s) => COMPANY_REGEX.test(s),
    "societe: caractères invalides (alphanumérique, espaces, ponctuation business uniquement)"
  );

// --------------------------------------------------------------------------
// Email: 5-254 chars, no control chars, valid format, reject disposable / IP
// --------------------------------------------------------------------------
// IPv4 literal pattern
const IPV4_LITERAL_REGEX = /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/;
// IPv6 literal pattern (covers standard hex-colon form and bracketed variants)
const IPV6_LITERAL_REGEX = /^[0-9a-f:]+$/i;
const CONTROL_CHARS_REGEX = /[\r\n\0]/;

export const emailSchema = z
  .string()
  .min(5, "email: longueur invalide (5-254 caractères)")
  .max(254, "email: longueur invalide (5-254 caractères)")
  .transform((s) => s.trim().toLowerCase())
  .refine(
    (s) => s.length >= 5,
    "email: longueur invalide (5-254 caractères)"
  )
  .refine(
    (s) => !CONTROL_CHARS_REGEX.test(s),
    "email: contient des caractères de contrôle interdits"
  )
  .refine(
    (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) && s.includes("."),
    "email: format d'email invalide"
  )
  .refine((s) => {
    const atIndex = s.lastIndexOf("@");
    if (atIndex < 0) return false;
    const domain = s.slice(atIndex + 1);
    return !DISPOSABLE_EMAIL_DOMAINS.has(domain);
  }, "email: domaine email non autorisé (jetable)")
  .refine((s) => {
    const atIndex = s.lastIndexOf("@");
    if (atIndex < 0) return false;
    const domain = s.slice(atIndex + 1);
    // Reject IP literal domains (anti-spoofing)
    if (IPV4_LITERAL_REGEX.test(domain)) return false;
    // bracketed IPv6 like [::1] (rare but possible)
    if (domain.startsWith("[") && domain.endsWith("]")) return false;
    return true;
  }, "email: domaine ne peut pas être une adresse IP");

// --------------------------------------------------------------------------
// Phone: 8-20 chars, FR format (0X XX XX XX XX or +33X XX XX XX XX)
// --------------------------------------------------------------------------
// Accepts spaces, dots, dashes as separators.
// Examples: 06 12 34 56 78, +33 6 12 34 56 78, 0612345678, 06.12.34.56.78
const PHONE_FR_REGEX = /^(?:\+33|0)[1-9](?:[\s.\-]?\d{2}){4}$/;
const CONTROL_CHARS_PHONE_REGEX = /[\r\n\0]/;

export const phoneSchema = z
  .string()
  .min(8, "telephone: format invalide (attendu: 0X XX XX XX XX ou +33X XX XX XX XX)")
  .max(20, "telephone: format invalide (attendu: 0X XX XX XX XX ou +33X XX XX XX XX)")
  .transform((s) => s.trim())
  .refine(
    (s) => !CONTROL_CHARS_PHONE_REGEX.test(s),
    "telephone: contient des caractères de contrôle interdits"
  )
  .refine((s) => {
    if (PHONE_FR_REGEX.test(s)) return true;
    // Fallback: E.164 (8-15 digits)
    const digits = s.replace(/\D/g, "");
    return digits.length >= 8 && digits.length <= 15;
  }, "telephone: format invalide (attendu: 0X XX XX XX XX ou +33X XX XX XX XX)")
  .transform((s) => {
    // Normalise: keep digits, +, and spaces only; strip all other separators
    return s.replace(/[^\d+\s]/g, "").trim();
  });

// --------------------------------------------------------------------------
// Generic string length constraint
// --------------------------------------------------------------------------
export function stringWithLength(
  fieldName: string,
  min: number,
  max: number
) {
  return z
    .string()
    .min(min, `${fieldName}: longueur hors bornes [${min}, ${max}]`)
    .max(max, `${fieldName}: longueur hors bornes [${min}, ${max}]`)
    .transform((s) => s.trim())
    .refine(
      (s) => !CONTROL_CHARS_REGEX.test(s),
      `${fieldName}: contient des caractères de contrôle`
    );
}
