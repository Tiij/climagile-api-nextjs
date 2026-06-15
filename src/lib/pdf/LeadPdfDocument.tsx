// LeadPdfDocument.tsx — composant React PDF décrivant le rapport Climagile.
// Reproduit la structure du PDF généré côté client (legacy jsPDF) en s'appuyant
// sur @react-pdf/renderer pour un rendu 100% serveur.

import * as React from 'react';
import { Document, Page, View, Text, Image, StyleSheet } from '@react-pdf/renderer';
import { styles } from './styles';

// ===== Types =====
// On redéfinit localement les types nécessaires (LeadPayload + resultats)
// pour éviter un couplage fort avec @/lib/validation à ce stade.
// Les champs correspondent à la définition legacy (climagile.fr/src/lib/types.ts).

export type IsolationLevel = 'mauvaise' | 'standard' | 'excellente';
export type Exposition = 'nord' | 'est-ouest' | 'sud';
export type VitrageLevel = 'faible_lt_15' | 'moyen_15_30' | 'eleve_30_50' | 'tres_eleve_gt_50';
export type UsageType = 'logement' | 'bureau' | 'commerce' | 'petit_commerce' | 'restaurant';
export type ZoneClimatique =
  | 'H1a' | 'H1b' | 'H1c'
  | 'H2a' | 'H2b' | 'H2c' | 'H2d'
  | 'H3a' | 'H3b' | 'H3c';
export type TypeInstallation = 'air-air' | 'air-eau';

export interface ModeSimpleOutput {
  puissanceMin: number;
  puissanceMax: number;
  puissanceRecommandee: number;
  deltaT: number;
  hypotheses: string[];
  ratioApplique: number;
  typeInstallation: TypeInstallation;
  puissanceFroid?: number;
  puissanceChaud?: number;
  consoAnnuelleKwh?: number;
  economiesVsGazEuros?: number;
}

export interface ModeSimpleInput {
  typeInstallation: TypeInstallation;
  surface: number;
  volume: number;
  isolation: IsolationLevel;
  exposition: Exposition;
  vitrage: VitrageLevel;
  usage: UsageType;
  zone: ZoneClimatique;
  temperatureExterieureBase?: number;
  temperatureInterieure?: number;
}

export interface PieceOutput {
  id: string;
  nom: string;
  surface: number;
  ratioApplique: number;
  puissanceFroid: number;
  puissanceChaud: number;
  hypotheses: string[];
}

export interface ModePiecesOutput {
  typeInstallation: TypeInstallation;
  totalSurface: number;
  puissanceFroid: number;
  puissanceChaud: number;
  puissanceRecommandee: number;
  puissanceMin: number;
  puissanceMax: number;
  detailPieces: PieceOutput[];
  deltaT: number;
  hypotheses: string[];
}

export interface ModePiecesInput {
  typeInstallation: TypeInstallation;
  usage: UsageType;
  zone: ZoneClimatique;
  temperatureExterieureBase?: number;
  temperatureInterieure?: number;
  pieces: Array<{
    id: string;
    nom: string;
    surface: number;
    hauteurSousPlafond: number;
    isolation: IsolationLevel;
    exposition: Exposition;
    vitrage: VitrageLevel;
  }>;
}

export type Resultat = ModeSimpleOutput | ModePiecesOutput;
export type InputPayload = ModeSimpleInput | ModePiecesInput;

export interface LeadPayload {
  nom: string;
  societe: string;
  email: string;
  telephone: string;
  typeInstallation: TypeInstallation;
  mode: 'simple' | 'pieces';
  resultat: Resultat;
  input: InputPayload;
  timestamp: string;
  source: string;
  particulierDevis: boolean;
}

// ===== Helpers =====

function isModeSimple(r: Resultat): r is ModeSimpleOutput {
  return !('detailPieces' in r);
}

function isModePieces(r: Resultat): r is ModePiecesOutput {
  return 'detailPieces' in r;
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString('fr-FR');
  } catch {
    return iso;
  }
}

function generateReportNumber(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `CG-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
}

function typeLabel(t: TypeInstallation): string {
  return t === 'air-air' ? 'Air / Air (climatisation réversible)' : 'Air / Eau (PAC)';
}

function fmtKW(n: number | undefined): string {
  if (n == null) return '-';
  return `${n} kW`;
}

// ===== Sous-composants =====

interface HeaderProps {
  timestamp: string;
}

function PdfHeader({ timestamp }: HeaderProps) {
  return (
    <View style={styles.header} fixed>
      <View>
        <Text style={styles.headerLogo}>Climagile</Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={styles.headerTitle}>Rapport de dimensionnement</Text>
        <Text style={styles.headerDate}>{formatDate(timestamp)}</Text>
      </View>
    </View>
  );
}

interface FooterProps {
  particulierDevis: boolean;
}

function PdfFooter({ particulierDevis }: FooterProps) {
  const tag = particulierDevis
    ? 'B2C (opt-in transmission artisans RGE)'
    : 'B2B';
  return (
    <View style={styles.footer} fixed>
      <Text
        style={styles.footerText}
        render={({ pageNumber, totalPages }) =>
          `${tag} · Rapport pré-dimensionnement — Les valeurs sont indicatives. · climagile.fr · Page ${pageNumber} / ${totalPages}`
        }
      />
    </View>
  );
}

interface ClientSectionProps {
  payload: LeadPayload;
}

function ClientSection({ payload }: ClientSectionProps) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Client</Text>
      <View style={styles.bulletItem}>
        <Text style={styles.bullet}>•</Text>
        <Text style={styles.bulletText}>Nom : {payload.nom || '-'}</Text>
      </View>
      {payload.societe ? (
        <View style={styles.bulletItem}>
          <Text style={styles.bullet}>•</Text>
          <Text style={styles.bulletText}>Société : {payload.societe}</Text>
        </View>
      ) : null}
      <View style={styles.bulletItem}>
        <Text style={styles.bullet}>•</Text>
        <Text style={styles.bulletText}>Email : {payload.email || '-'}</Text>
      </View>
      <View style={styles.bulletItem}>
        <Text style={styles.bullet}>•</Text>
        <Text style={styles.bulletText}>Téléphone : {payload.telephone || '-'}</Text>
      </View>
    </View>
  );
}

interface ModeSectionProps {
  payload: LeadPayload;
}

function ModeSection({ payload }: ModeSectionProps) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Mode de calcul</Text>
      <View style={styles.bulletItem}>
        <Text style={styles.bullet}>•</Text>
        <Text style={styles.bulletText}>
          Mode : {payload.mode === 'simple' ? 'Sélection simple' : 'Détail par pièces'}
        </Text>
      </View>
      <View style={styles.bulletItem}>
        <Text style={styles.bullet}>•</Text>
        <Text style={styles.bulletText}>
          Type d'installation : {typeLabel(payload.typeInstallation)}
        </Text>
      </View>
    </View>
  );
}

interface ResultatsSimpleProps {
  resultat: ModeSimpleOutput;
}

function ResultatsSimple({ resultat }: ResultatsSimpleProps) {
  const isAA = resultat.puissanceFroid != null && resultat.puissanceChaud != null;
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Résultats</Text>

      {isAA ? (
        <View style={styles.cardRow}>
          <View style={styles.cardCold}>
            <Text style={styles.cardLabel}>FROID (CLIMATISATION)</Text>
            <Text style={styles.cardValueCold}>{fmtKW(resultat.puissanceFroid)}</Text>
          </View>
          <View style={styles.cardHot}>
            <Text style={styles.cardLabel}>CHAUD (RÉVERSIBLE)</Text>
            <Text style={styles.cardValueHot}>{fmtKW(resultat.puissanceChaud)}</Text>
          </View>
        </View>
      ) : (
        <View style={[styles.card, { backgroundColor: '#f0f8ff' }]}>
          <Text style={styles.cardLabel}>PUISSANCE RECOMMANDÉE</Text>
          <Text style={[styles.cardValue, { color: '#0e89eb' }]}>
            {fmtKW(resultat.puissanceRecommandee)}
          </Text>
          <Text style={styles.textMuted}>
            Fourchette : {fmtKW(resultat.puissanceMin)} – {fmtKW(resultat.puissanceMax)} (±15%)
          </Text>
        </View>
      )}

      <View style={styles.table}>
        <View style={styles.tableHeader}>
          <Text style={styles.tableHeaderCell}>Paramètre</Text>
          <Text style={styles.tableHeaderCell}>Valeur</Text>
        </View>
        <View style={styles.tableRow}>
          <Text style={styles.tableCell}>Puissance recommandée</Text>
          <Text style={styles.tableCell}>{fmtKW(resultat.puissanceRecommandee)}</Text>
        </View>
        <View style={styles.tableRowAlt}>
          <Text style={styles.tableCell}>Puissance min</Text>
          <Text style={styles.tableCell}>{fmtKW(resultat.puissanceMin)}</Text>
        </View>
        <View style={styles.tableRow}>
          <Text style={styles.tableCell}>Puissance max</Text>
          <Text style={styles.tableCell}>{fmtKW(resultat.puissanceMax)}</Text>
        </View>
        <View style={styles.tableRowAlt}>
          <Text style={styles.tableCell}>ΔT</Text>
          <Text style={styles.tableCell}>{resultat.deltaT} °C</Text>
        </View>
        <View style={styles.tableRow}>
          <Text style={styles.tableCell}>Ratio appliqué</Text>
          <Text style={styles.tableCell}>{resultat.ratioApplique} W/m²</Text>
        </View>
      </View>

      {resultat.consoAnnuelleKwh != null ? (
        <View style={[styles.card, { backgroundColor: '#eefceb', marginTop: 10 }]}>
          <Text style={styles.cardLabel}>ESTIMATION CONSOMMATION ET ÉCONOMIES</Text>
          <Text style={styles.text}>
            Conso électrique estimée : {resultat.consoAnnuelleKwh} kWh/an
            {resultat.economiesVsGazEuros
              ? ` - Économie vs chaudière gaz : ${resultat.economiesVsGazEuros} €/an`
              : ''}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

interface ResultatsPiecesProps {
  resultat: ModePiecesOutput;
}

function ResultatsPieces({ resultat }: ResultatsPiecesProps) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Résultats</Text>

      <View style={styles.cardRow}>
        <View style={styles.cardCold}>
          <Text style={styles.cardLabel}>FROID (CLIMATISATION)</Text>
          <Text style={styles.cardValueCold}>{fmtKW(resultat.puissanceFroid)}</Text>
        </View>
        <View style={styles.cardHot}>
          <Text style={styles.cardLabel}>CHAUD (RÉVERSIBLE)</Text>
          <Text style={styles.cardValueHot}>{fmtKW(resultat.puissanceChaud)}</Text>
        </View>
      </View>

      <Text style={[styles.textBold, { marginTop: 6 }]}>
        Puissance recommandée : {fmtKW(resultat.puissanceRecommandee)}{' '}
        (fourchette {fmtKW(resultat.puissanceMin)} – {fmtKW(resultat.puissanceMax)})
      </Text>
      <Text style={styles.textMuted}>Surface totale : {resultat.totalSurface} m²</Text>
    </View>
  );
}

interface HypothesesSectionProps {
  hypotheses: string[] | undefined;
}

function HypothesesSection({ hypotheses }: HypothesesSectionProps) {
  if (!hypotheses || hypotheses.length === 0) return null;
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Hypothèses de calcul</Text>
      {hypotheses.map((h, i) => (
        <View key={i} style={styles.bulletItem} wrap={false}>
          <Text style={styles.bullet}>•</Text>
          <Text style={styles.bulletText}>{h}</Text>
        </View>
      ))}
    </View>
  );
}

interface DetailPiecesSectionProps {
  input: ModePiecesInput;
}

function DetailPiecesSection({ input }: DetailPiecesSectionProps) {
  if (!input || !Array.isArray(input.pieces) || input.pieces.length === 0) return null;
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Détail des pièces</Text>
      <View style={styles.table}>
        <View style={styles.tableHeader}>
          <Text style={[styles.tableHeaderCell, { flex: 1.5 }]}>Pièce</Text>
          <Text style={styles.tableHeaderCell}>Surface (m²)</Text>
          <Text style={styles.tableHeaderCell}>Isolation</Text>
          <Text style={styles.tableHeaderCell}>Exposition</Text>
          <Text style={styles.tableHeaderCell}>Vitrage</Text>
        </View>
        {input.pieces.map((p, i) => (
          <View
            key={p.id ?? i}
            style={i % 2 === 0 ? styles.tableRow : styles.tableRowAlt}
          >
            <Text style={[styles.tableCell, { flex: 1.5 }]}>{p.nom}</Text>
            <Text style={styles.tableCell}>{p.surface}</Text>
            <Text style={styles.tableCell}>{p.isolation}</Text>
            <Text style={styles.tableCell}>{p.exposition}</Text>
            <Text style={styles.tableCell}>{p.vitrage}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

interface MetaSectionProps {
  payload: LeadPayload;
}

function MetaSection({ payload }: MetaSectionProps) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Métadonnées</Text>
      <View style={styles.bulletItem}>
        <Text style={styles.bullet}>•</Text>
        <Text style={styles.bulletText}>N° de rapport : {generateReportNumber(payload.timestamp)}</Text>
      </View>
      <View style={styles.bulletItem}>
        <Text style={styles.bullet}>•</Text>
        <Text style={styles.bulletText}>Source : {payload.source || '-'}</Text>
      </View>
      <View style={styles.bulletItem}>
        <Text style={styles.bullet}>•</Text>
        <Text style={styles.bulletText}>
          Diffusion : {payload.particulierDevis ? 'B2C (opt-in artisans RGE)' : 'B2B (usage interne)'}
        </Text>
      </View>
    </View>
  );
}

// ===== Composant racine =====

export interface LeadPdfDocumentProps {
  data: LeadPayload;
}

export function LeadPdfDocument({ data }: LeadPdfDocumentProps) {
  return (
    <Document
      title="Rapport de dimensionnement Climagile"
      author="Climagile"
      subject="Pré-dimensionnement thermique"
      creator="climagile-api-nextjs"
      producer="@react-pdf/renderer"
    >
      <Page size="A4" style={styles.page}>
        <PdfHeader timestamp={data.timestamp} />

        <Text style={styles.h1}>Rapport de dimensionnement</Text>

        <ClientSection payload={data} />
        <ModeSection payload={data} />

        {isModeSimple(data.resultat) ? (
          <ResultatsSimple resultat={data.resultat} />
        ) : isModePieces(data.resultat) ? (
          <ResultatsPieces resultat={data.resultat} />
        ) : (
          <View style={styles.section}>
            <Text style={[styles.text, { color: '#dc2626' }]}>
              Mode inconnu ou données invalides.
            </Text>
          </View>
        )}

        <HypothesesSection hypotheses={data.resultat.hypotheses} />

        {data.mode === 'pieces' && data.input && 'pieces' in data.input ? (
          <DetailPiecesSection input={data.input as ModePiecesInput} />
        ) : null}

        <MetaSection payload={data} />

        <PdfFooter particulierDevis={data.particulierDevis} />
      </Page>
    </Document>
  );
}

export default LeadPdfDocument;
