// styles.ts — feuille de styles partagée pour les documents PDF
// Polices : Helvetica est une police PDF standard (Type 1), aucun fichier à embarquer.

import { StyleSheet } from '@react-pdf/renderer';

export const styles = StyleSheet.create({
  page: {
    padding: 40,
    fontSize: 10,
    fontFamily: 'Helvetica',
    color: '#0f172a', // neutral-900
  },

  // === Titres ===
  h1: {
    fontSize: 24,
    fontFamily: 'Helvetica-Bold',
    marginBottom: 8,
  },
  h2: {
    fontSize: 16,
    fontFamily: 'Helvetica-Bold',
    marginBottom: 6,
  },
  h3: {
    fontSize: 12,
    fontFamily: 'Helvetica-Bold',
    marginBottom: 4,
  },

  // === Sections ===
  section: {
    marginBottom: 15,
  },
  sectionTitle: {
    fontSize: 14,
    fontFamily: 'Helvetica-Bold',
    marginBottom: 5,
    borderBottomWidth: 1,
    borderBottomColor: '#0e89eb', // primary-600
    borderBottomStyle: 'solid',
    paddingBottom: 3,
  },

  // === Texte ===
  text: {
    fontSize: 10,
    marginBottom: 3,
  },
  textMuted: {
    fontSize: 10,
    color: '#666',
  },
  textBold: {
    fontSize: 10,
    fontFamily: 'Helvetica-Bold',
  },

  // === Tableaux ===
  table: {
    width: '100%',
    borderWidth: 1,
    borderColor: '#cbd5e1', // neutral-300
    borderStyle: 'solid',
  },
  tableHeader: {
    flexDirection: 'row',
    backgroundColor: '#0e89eb', // primary-600
    color: '#ffffff',
    fontFamily: 'Helvetica-Bold',
    padding: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#0e89eb',
    borderBottomStyle: 'solid',
  },
  tableHeaderCell: {
    flex: 1,
    color: '#ffffff',
    fontFamily: 'Helvetica-Bold',
    fontSize: 9,
  },
  tableRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0', // neutral-200
    borderBottomStyle: 'solid',
  },
  tableRowAlt: {
    flexDirection: 'row',
    backgroundColor: '#f8fafc', // neutral-50
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
    borderBottomStyle: 'solid',
  },
  tableCell: {
    flex: 1,
    padding: 6,
    fontSize: 9,
  },

  // === Header / Footer (layout) ===
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
    borderBottomWidth: 2,
    borderBottomColor: '#0e89eb',
    borderBottomStyle: 'solid',
    paddingBottom: 8,
  },
  headerLogo: {
    fontSize: 20,
    fontFamily: 'Helvetica-Bold',
    color: '#0e89eb',
  },
  headerDate: {
    fontSize: 10,
    color: '#475569', // neutral-600
  },
  headerTitle: {
    fontSize: 12,
    fontFamily: 'Helvetica-Bold',
    color: '#0f172a',
  },

  footer: {
    position: 'absolute',
    bottom: 25,
    left: 40,
    right: 40,
    fontSize: 8,
    color: '#94a3b8', // neutral-400
    textAlign: 'center',
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
    borderTopStyle: 'solid',
    paddingTop: 6,
  },
  footerText: {
    fontSize: 8,
    color: '#94a3b8',
  },

  // === Cartes / blocs (FROID / CHAUD) ===
  cardRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
  },
  card: {
    flex: 1,
    padding: 10,
    borderRadius: 4,
    borderWidth: 1,
    borderStyle: 'solid',
  },
  cardCold: {
    flex: 1,
    padding: 10,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#0ea5e9',
    borderStyle: 'solid',
    backgroundColor: '#ecfeff',
  },
  cardHot: {
    flex: 1,
    padding: 10,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#d97706',
    borderStyle: 'solid',
    backgroundColor: '#fff7ed',
  },
  cardLabel: {
    fontSize: 9,
    fontFamily: 'Helvetica-Bold',
    marginBottom: 4,
    color: '#0f172a',
  },
  cardValue: {
    fontSize: 18,
    fontFamily: 'Helvetica-Bold',
  },
  cardValueCold: {
    fontSize: 18,
    fontFamily: 'Helvetica-Bold',
    color: '#0ea5e9',
  },
  cardValueHot: {
    fontSize: 18,
    fontFamily: 'Helvetica-Bold',
    color: '#d97706',
  },

  // === Listes (puces pour hypothèses) ===
  bulletItem: {
    flexDirection: 'row',
    marginBottom: 2,
  },
  bullet: {
    width: 10,
    fontSize: 10,
  },
  bulletText: {
    flex: 1,
    fontSize: 9,
    color: '#334155',
  },
});
