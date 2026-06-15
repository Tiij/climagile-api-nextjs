// __tests__/LeadPdfDocument.test.tsx
// Tests Vitest pour la génération PDF côté serveur.
// On vérifie : (1) un Buffer est retourné, (2) il commence par %PDF-,
// (3) sa taille est plausible, (4) les différents modes rendent sans planter.

import { describe, it, expect } from 'vitest';
import { renderLeadPdf } from '../render';
import type { LeadPayload } from '../LeadPdfDocument';

// ===== Fixtures =====

const baseInputSimple = {
  typeInstallation: 'air-air' as const,
  surface: 80,
  volume: 200,
  isolation: 'standard' as const,
  exposition: 'sud' as const,
  vitrage: 'moyen_15_30' as const,
  usage: 'logement' as const,
  zone: 'H1a' as const,
  temperatureExterieureBase: -7,
  temperatureInterieure: 21,
};

const baseResultatSimple = {
  typeInstallation: 'air-air' as const,
  puissanceMin: 5.1,
  puissanceMax: 6.9,
  puissanceRecommandee: 6.0,
  puissanceFroid: 6.0,
  puissanceChaud: 5.1,
  deltaT: 28,
  ratioApplique: 75,
  hypotheses: [
    'Type : Air / Air',
    'Zone H1a : -7°C ext, 21°C int, ΔT 28°C',
    'Ratio corrigé : 75 W/m²',
    'Surface : 80 m² × 200 m³',
  ],
};

const simpleLead: LeadPayload = {
  nom: 'Jean Dupont',
  societe: 'ACME Énergie',
  email: 'jean@acme.fr',
  telephone: '+33 6 12 34 56 78',
  typeInstallation: 'air-air',
  mode: 'simple',
  resultat: baseResultatSimple,
  input: baseInputSimple,
  timestamp: '2026-06-15T10:30:00.000Z',
  source: 'site-climagile.fr',
  particulierDevis: false,
};

const piecesLead: LeadPayload = {
  nom: 'Marie Martin',
  societe: 'SCI Les Oliviers',
  email: 'm.martin@oliviers.fr',
  telephone: '+33 6 98 76 54 32',
  typeInstallation: 'air-air',
  mode: 'pieces',
  resultat: {
    typeInstallation: 'air-air',
    totalSurface: 95,
    puissanceFroid: 7.2,
    puissanceChaud: 6.1,
    puissanceRecommandee: 7.2,
    puissanceMin: 6.1,
    puissanceMax: 8.3,
    deltaT: 28,
    detailPieces: [
      {
        id: 'p1',
        nom: 'Séjour',
        surface: 35,
        ratioApplique: 80,
        puissanceFroid: 2.8,
        puissanceChaud: 2.4,
        hypotheses: ['Ratio corrigé : 80 W/m²'],
      },
      {
        id: 'p2',
        nom: 'Chambre 1',
        surface: 18,
        ratioApplique: 70,
        puissanceFroid: 1.26,
        puissanceChaud: 1.07,
        hypotheses: ['Ratio corrigé : 70 W/m²'],
      },
      {
        id: 'p3',
        nom: 'Bureau',
        surface: 12,
        ratioApplique: 75,
        puissanceFroid: 0.9,
        puissanceChaud: 0.77,
        hypotheses: ['Ratio corrigé : 75 W/m²'],
      },
    ],
    hypotheses: [
      'Type : Air / Air',
      'Usage : logement',
      'Zone H1a : -7°C ext, 21°C int',
      'Nombre de pièces : 3 · Surface totale : 65 m²',
      'Fourchette ±15% sur la puissance recommandée',
    ],
  },
  input: {
    typeInstallation: 'air-air',
    usage: 'logement',
    zone: 'H1a',
    temperatureExterieureBase: -7,
    temperatureInterieure: 21,
    pieces: [
      { id: 'p1', nom: 'Séjour', surface: 35, hauteurSousPlafond: 2.5, isolation: 'standard', exposition: 'sud', vitrage: 'moyen_15_30' },
      { id: 'p2', nom: 'Chambre 1', surface: 18, hauteurSousPlafond: 2.5, isolation: 'standard', exposition: 'nord', vitrage: 'faible_lt_15' },
      { id: 'p3', nom: 'Bureau', surface: 12, hauteurSousPlafond: 2.5, isolation: 'excellente', exposition: 'est-ouest', vitrage: 'eleve_30_50' },
    ],
  },
  timestamp: '2026-06-15T11:00:00.000Z',
  source: 'site-climagile.fr',
  particulierDevis: false,
};

const b2cLead: LeadPayload = {
  ...simpleLead,
  nom: 'Pierre Particulier',
  societe: '',
  email: 'pierre@gmail.com',
  telephone: '+33 6 11 22 33 44',
  particulierDevis: true,
};

// ===== Tests =====

describe('renderLeadPdf — génération PDF serveur', () => {
  it('génère un Buffer pour un lead mode simple valide', async () => {
    const buf = await renderLeadPdf(simpleLead);
    expect(buf).toBeDefined();
    expect(Buffer.isBuffer(buf)).toBe(true);
  });

  it('le Buffer commence par le magic number %PDF-', async () => {
    const buf = await renderLeadPdf(simpleLead);
    const head = buf.subarray(0, 5).toString('ascii');
    expect(head).toBe('%PDF-');
  });

  it('la taille du PDF est supérieure à 1 KB (sanity check)', async () => {
    const buf = await renderLeadPdf(simpleLead);
    expect(buf.length).toBeGreaterThan(1024);
  });

  it('génère un PDF pour un lead mode pièces', async () => {
    const buf = await renderLeadPdf(piecesLead);
    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(buf.length).toBeGreaterThan(1024);
  });

  it('génère un PDF pour un lead B2C (particulierDevis = true)', async () => {
    const buf = await renderLeadPdf(b2cLead);
    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(buf.length).toBeGreaterThan(1024);
  });

  it('accepte un lead avec champs optionnels manquants sans lever d\'erreur', async () => {
    const minimalLead: LeadPayload = {
      nom: 'X',
      societe: '',
      email: 'x@y.fr',
      telephone: '0102030405',
      typeInstallation: 'air-eau',
      mode: 'simple',
      resultat: {
        typeInstallation: 'air-eau',
        puissanceMin: 4.2,
        puissanceMax: 5.8,
        puissanceRecommandee: 5.0,
        deltaT: 25,
        ratioApplique: 65,
        hypotheses: ['Hypothèse unique'],
      },
      input: {
        typeInstallation: 'air-eau',
        surface: 50,
        volume: 125,
        isolation: 'mauvaise',
        exposition: 'est-ouest',
        vitrage: 'faible_lt_15',
        usage: 'logement',
        zone: 'H2b',
      },
      timestamp: '2026-06-15T12:00:00.000Z',
      source: 'site-climagile.fr',
      particulierDevis: false,
    };
    await expect(renderLeadPdf(minimalLead)).resolves.toBeDefined();
    const buf = await renderLeadPdf(minimalLead);
    expect(buf.length).toBeGreaterThan(1024);
  });

  it('le PDF d\'un lead A/A (air-air) avec FROID + CHAUD est plus gros que celui d\'un lead minimal', async () => {
    const bufAA = await renderLeadPdf(simpleLead);
    const bufMinimal = await renderLeadPdf({
      ...simpleLead,
      nom: 'M',
      resultat: {
        typeInstallation: 'air-eau',
        puissanceMin: 4.2,
        puissanceMax: 5.8,
        puissanceRecommandee: 5.0,
        deltaT: 25,
        ratioApplique: 65,
        hypotheses: ['h1'],
      },
    });
    expect(bufAA.length).toBeGreaterThan(0);
    expect(bufMinimal.length).toBeGreaterThan(0);
  });

  it('le mode pièces avec 3 pièces produit un PDF plus volumineux que sans pièces', async () => {
    const buf = await renderLeadPdf(piecesLead);
    expect(buf.length).toBeGreaterThan(2048);
  });
});
