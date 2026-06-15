/**
 * GET /api/pdf/[id] — PDF report regeneration
 *
 * Pipeline :
 *   1. Validate id is numeric
 *   2. Fetch lead from MySQL by id
 *   3. Reconstruct the payload from `lead.payloadJson`
 *   4. Render PDF via @react-pdf/renderer
 *   5. Return application/pdf response
 */
import type { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { leads } from "@/lib/db/schema";
import { logger } from "@/lib/logger";
import { renderLeadPdf, type LeadPayload } from "@/lib/pdf";
import { jsonError, getCorrelationId } from "@/lib/api-helpers";

export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const correlationId = getCorrelationId(request);
  const { id } = await params;

  if (!/^\d+$/.test(id)) {
    return jsonError(
      400,
      "invalid_id",
      "Lead id must be numeric.",
      undefined,
      correlationId
    );
  }
  const leadId = Number.parseInt(id, 10);

  // 2. Fetch lead
  let row: typeof leads.$inferSelect | null = null;
  try {
    const rows = await db
      .select()
      .from(leads)
      .where(eq(leads.id, leadId))
      .limit(1);
    if (rows.length > 0) {
      row = rows[0]!;
    }
  } catch (err) {
    logger.error(
      {
        event: "pdf_db_error",
        correlation_id: correlationId,
        lead_id: leadId,
        error: err instanceof Error ? err.message : String(err),
      },
      "pdf: database error"
    );
    return jsonError(
      500,
      "internal_error",
      "Internal server error.",
      undefined,
      correlationId
    );
  }

  if (!row) {
    return jsonError(
      404,
      "lead_not_found",
      `Lead ${leadId} not found.`,
      undefined,
      correlationId
    );
  }

  // 3. Reconstruct payload
  const stored = (row.payloadJson ?? {}) as unknown as LeadPayload;

  // The stored payload may be missing the timestamp that the PDF requires;
  // synthesise one from the lead row's `timestamp` column if needed.
  const timestamp: string =
    stored.timestamp ??
    (row.timestamp instanceof Date
      ? row.timestamp.toISOString()
      : String(row.timestamp));

  const pdfPayload: LeadPayload = {
    nom: stored.nom ?? row.nom,
    societe: stored.societe ?? row.societe ?? "",
    email: stored.email ?? row.email,
    telephone: stored.telephone ?? row.telephone,
    typeInstallation: (stored.typeInstallation ??
      row.typeInstallation) as LeadPayload["typeInstallation"],
    mode: (stored.mode ?? row.mode) as LeadPayload["mode"],
    resultat: (stored.resultat ??
      ({}) as LeadPayload["resultat"]) as LeadPayload["resultat"],
    input: (stored.input ??
      ({}) as LeadPayload["input"]) as LeadPayload["input"],
    timestamp,
    source: stored.source ?? row.source ?? "site-climagile.fr",
    particulierDevis: Boolean(
      stored.particulierDevis ?? row.particulierDevis
    ),
  };

  // 4. Render
  let pdfBuffer: Buffer;
  try {
    pdfBuffer = await renderLeadPdf(pdfPayload);
  } catch (err) {
    logger.error(
      {
        event: "pdf_render_failed",
        correlation_id: correlationId,
        lead_id: leadId,
        error: err instanceof Error ? err.message : String(err),
      },
      "pdf: render failed"
    );
    return jsonError(
      500,
      "pdf_render_failed",
      "Failed to render PDF.",
      undefined,
      correlationId
    );
  }

  // 5. Return PDF
  const arrayBuffer = pdfBuffer.buffer.slice(
    pdfBuffer.byteOffset,
    pdfBuffer.byteOffset + pdfBuffer.byteLength
  ) as ArrayBuffer;
  const headers = new Headers({
    "Content-Type": "application/pdf",
    "Content-Disposition": `attachment; filename="rapport-climagile-${leadId}.pdf"`,
    "Cache-Control": "private, max-age=3600",
  });
  headers.set("X-Request-ID", correlationId);
  return new Response(arrayBuffer, { status: 200, headers });
}
