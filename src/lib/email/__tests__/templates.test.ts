/**
 * Tests for email subject + body templates.
 */
import { describe, expect, it } from "vitest";
import { buildLeadSubject, buildBetaSubject } from "../subjects";
import { buildLeadBody, type LeadData } from "../templates/lead-notification";
import { buildBetaBody } from "../templates/beta-notification";

describe("subjects", () => {
  it("buildLeadSubject for B2B / simple / ACME / Jean Dupont", () => {
    expect(buildLeadSubject("B2B", "simple", "ACME", "Jean Dupont")).toBe(
      "[Climagile] B2B · Nouveau lead SIMPLE — ACME (Jean Dupont)"
    );
  });

  it("buildLeadSubject for B2C / pieces", () => {
    const s = buildLeadSubject("B2C", "pieces", "", "Marie Curie");
    expect(s).toContain("B2C");
    expect(s).toContain("PIECES");
    expect(s).toContain("Marie Curie");
    // Format: [Climagile] B2C · Nouveau lead PIECES — Marie Curie (Marie Curie)
    expect(s).toBe(
      "[Climagile] B2C · Nouveau lead PIECES — Marie Curie (Marie Curie)"
    );
  });

  it("buildLeadSubject falls back to nom when societe is empty", () => {
    expect(buildLeadSubject("B2B", "simple", "", "Jean Dupont")).toBe(
      "[Climagile] B2B · Nouveau lead SIMPLE — Jean Dupont (Jean Dupont)"
    );
  });

  it("buildBetaSubject for new inscription", () => {
    expect(buildBetaSubject(false)).toBe(
      "[Climagile] Nouvelle inscription bêta appli"
    );
  });

  it("buildBetaSubject for already-registered", () => {
    expect(buildBetaSubject(true)).toBe(
      "[Climagile] Rappel : email déjà inscrit à la bêta"
    );
  });
});

describe("lead-notification body", () => {
  it("includes the nom, mode and segment", () => {
    const data: LeadData = {
      mode: "simple",
      nom: "Jean Dupont",
      particulierDevis: false,
      resultat: {
        puissanceMin: 3,
        puissanceRecommandee: 5,
        puissanceMax: 7,
      },
      input: {
        typeInstallation: "split",
        surface: 50,
        volume: 130,
        usage: "residentiel",
        isolation: "moyenne",
        exposition: "sud",
        vitrage: "double",
        zone: "H3",
      },
    };
    const body = buildLeadBody(data);
    expect(body).toContain("Nouveau lead capturé sur climagile.fr");
    expect(body).toContain("Mode : SIMPLE");
    expect(body).toContain("Nom : Jean Dupont");
    expect(body).toContain("Segment : B2B (professionnel)");
    expect(body).toContain("min=3 / rec=5 / max=7 kW");
    expect(body).toContain("Surface : 50 m²");
    expect(body).toContain("Type : split");
  });

  it("renders pieces-mode detail (froid / chaud + piece list)", () => {
    const data: LeadData = {
      mode: "pieces",
      nom: "Marie Curie",
      particulierDevis: true,
      resultat: { puissanceFroid: 6.5, puissanceChaud: 7.2 },
      input: {
        typeInstallation: "multi-split",
        usage: "residentiel",
        zone: "H2",
        pieces: [
          {
            nom: "Séjour",
            surface: 30,
            isolation: "bonne",
            exposition: "sud",
            vitrage: "double",
          },
          {
            nom: "Chambre 1",
            surface: 14,
            isolation: "moyenne",
            exposition: "est",
            vitrage: "simple",
          },
        ],
      },
    };
    const body = buildLeadBody(data);
    expect(body).toContain("Mode : PIECES");
    expect(body).toContain("froid=6.5 kW / chaud=7.2 kW");
    expect(body).toContain("Nb pièces : 2");
    expect(body).toContain("Pièce 1 : Séjour · 30 m² · bonne · sud · double");
    expect(body).toContain("Pièce 2 : Chambre 1 · 14 m² · moyenne · est · simple");
    expect(body).toContain(
      "Segment : B2C (particulier, opt-in transmission artisans RGE)"
    );
  });

  it("renders 'OUI' for particulier opt-in when particulierDevis=true", () => {
    const data: LeadData = {
      mode: "simple",
      nom: "Pierre",
      particulierDevis: true,
      resultat: { puissanceRecommandee: 5 },
    };
    const body = buildLeadBody(data);
    expect(body).toContain("Particulier (opt-in transmission artisans RGE) : OUI");
  });

  it("renders 'non' for particulier opt-in when particulierDevis=false", () => {
    const data: LeadData = {
      mode: "simple",
      nom: "Pierre",
      particulierDevis: false,
      resultat: { puissanceRecommandee: 5 },
    };
    const body = buildLeadBody(data);
    expect(body).toContain(
      "Particulier (opt-in transmission artisans RGE) : non"
    );
  });

  it("omits email and phone (only mentions MySQL)", () => {
    const data: LeadData = {
      mode: "simple",
      nom: "Jean",
      particulierDevis: false,
      resultat: { puissanceRecommandee: 5 },
    };
    const body = buildLeadBody(data);
    expect(body).toContain("Email : (voir MySQL, table leads)");
    expect(body).toContain("Téléphone : (voir MySQL, table leads)");
  });

  it("falls back to '(vide)' for empty societe", () => {
    const data: LeadData = {
      mode: "simple",
      nom: "Jean",
      particulierDevis: false,
      resultat: { puissanceRecommandee: 5 },
    };
    const body = buildLeadBody(data);
    expect(body).toContain("Société : (vide)");
  });

  it("uses LF separators only (no CR)", () => {
    const data: LeadData = {
      mode: "simple",
      nom: "Jean",
      particulierDevis: false,
      resultat: { puissanceRecommandee: 5 },
    };
    const body = buildLeadBody(data);
    expect(body.includes("\r")).toBe(false);
  });
});

describe("beta-notification body", () => {
  it("includes the email and 'nouveau' status for new inscription", () => {
    const body = buildBetaBody(
      "user@example.com",
      false,
      "site-climagile.fr",
      "web"
    );
    expect(body).toContain("user@example.com");
    expect(body).toContain("Statut : nouveau");
    expect(body).toContain("Source : site-climagile.fr");
    expect(body).toContain("Platform : web");
  });

  it("includes 'déjà inscrit' status for already-registered", () => {
    const body = buildBetaBody("user@example.com", true);
    expect(body).toContain("user@example.com");
    expect(body).toContain("Statut : déjà inscrit");
  });
});
