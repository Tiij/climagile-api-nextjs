import { describe, it, expect } from "vitest";
import { leadPayloadSchema } from "../lead";

/**
 * Helpers
 */
function baseLead(overrides: Record<string, unknown> = {}) {
  return {
    nom: "Jean Dupont",
    email: "jean.dupont@acme.fr",
    telephone: "06 12 34 56 78",
    typeInstallation: "air-air" as const,
    mode: "simple" as const,
    particulierDevis: false,
    resultat: {
      puissanceMin: 3.2,
      puissanceRecommandee: 5.0,
      puissanceMax: 7.0,
      deltaT: 7.5,
      ratioApplique: 1.1,
    },
    ...overrides,
  };
}

describe("leadPayloadSchema — simple mode", () => {
  it("accepts a valid simple lead payload", () => {
    const r = leadPayloadSchema.safeParse(baseLead());
    expect(r.success).toBe(true);
  });

  it("applies default values for source, platform, particulierDevis", () => {
    const r = leadPayloadSchema.safeParse({
      nom: "Jean Dupont",
      email: "jean@acme.fr",
      telephone: "0612345678",
      typeInstallation: "air-air",
      mode: "simple",
      resultat: {
        puissanceMin: 3.2,
        puissanceRecommandee: 5.0,
        puissanceMax: 7.0,
        deltaT: 7.5,
        ratioApplique: 1.1,
      },
    });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.source).toBe("site-climagile.fr");
      expect(r.data.platform).toBe("web");
      expect(r.data.particulierDevis).toBe(false);
    }
  });

  it("rejects an invalid email", () => {
    const r = leadPayloadSchema.safeParse(
      baseLead({ email: "not-an-email" })
    );
    expect(r.success).toBe(false);
  });

  it("rejects an invalid phone", () => {
    const r = leadPayloadSchema.safeParse(
      baseLead({ telephone: "12" })
    );
    expect(r.success).toBe(false);
  });

  it("rejects SQL-injection payloads in nom", () => {
    const r = leadPayloadSchema.safeParse(
      baseLead({ nom: "Jean'; DROP TABLE leads;--" })
    );
    expect(r.success).toBe(false);
  });

  it("rejects XSS payloads in nom", () => {
    const r = leadPayloadSchema.safeParse(
      baseLead({ nom: "Jean<script>alert(1)</script>" })
    );
    expect(r.success).toBe(false);
  });

  it("rejects a missing nom", () => {
    const payload = baseLead();
    // @ts-expect-error - intentionally omitting required field
    delete payload.nom;
    const r = leadPayloadSchema.safeParse(payload);
    expect(r.success).toBe(false);
  });

  it("rejects an unknown mode", () => {
    const r = leadPayloadSchema.safeParse(baseLead({ mode: "advanced" }));
    expect(r.success).toBe(false);
  });

  it("rejects an unknown typeInstallation", () => {
    const r = leadPayloadSchema.safeParse(
      baseLead({ typeInstallation: "sol-sol" })
    );
    expect(r.success).toBe(false);
  });

  it("rejects a resultat object missing puissanceMin in mode=simple", () => {
    const r = leadPayloadSchema.safeParse(
      baseLead({
        mode: "simple",
        resultat: {
          puissanceRecommandee: 5,
          puissanceMax: 7,
          deltaT: 7.5,
          ratioApplique: 1.1,
        },
      })
    );
    expect(r.success).toBe(false);
  });

  it("accepts B2C lead (particulierDevis=true) without societe", () => {
    const r = leadPayloadSchema.safeParse(
      baseLead({ particulierDevis: true })
    );
    expect(r.success).toBe(true);
  });
});

describe("leadPayloadSchema — pieces mode", () => {
  it("accepts a valid pieces lead payload", () => {
    const r = leadPayloadSchema.safeParse(
      baseLead({
        mode: "pieces",
        resultat: {
          puissanceFroid: 4.5,
          puissanceChaud: 5.2,
          puissanceRecommandee: 5.0,
          totalSurface: 65,
          detailPieces: [
            {
              nom: "Salon",
              surface: 25,
              hauteurSousPlafond: 2.5,
              isolation: "bonne",
              exposition: "sud",
              vitrage: "double",
              usage: "jour",
              id: "p-1",
            },
            {
              nom: "Chambre",
              surface: 12,
              hauteurSousPlafond: 2.5,
              isolation: "moyenne",
              exposition: "nord",
              vitrage: "double",
              usage: "nuit",
              id: "p-2",
            },
          ],
        },
        input: {
          pieces: [
            { nom: "Salon", surface: 25 },
            { nom: "Chambre", surface: 12 },
          ],
        },
      })
    );
    expect(r.success).toBe(true);
  });

  it("rejects a pieces resultat missing totalSurface", () => {
    const r = leadPayloadSchema.safeParse(
      baseLead({
        mode: "pieces",
        resultat: {
          puissanceFroid: 4.5,
          puissanceChaud: 5.2,
          puissanceRecommandee: 5.0,
        },
      })
    );
    expect(r.success).toBe(false);
  });
});
