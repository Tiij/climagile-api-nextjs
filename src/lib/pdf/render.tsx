// render.tsx — point d'entrée pour générer un Buffer PDF à partir d'un LeadPayload.
// Utilisable depuis une route API Next.js (`app/api/pdf/[id]/route.ts`)
// ou depuis n'importe quel script Node (tests, scripts CLI).

import * as React from 'react';
import { renderToBuffer } from '@react-pdf/renderer';
import { LeadPdfDocument, type LeadPayload } from './LeadPdfDocument';

export async function renderLeadPdf(data: LeadPayload): Promise<Buffer> {
  return await renderToBuffer(<LeadPdfDocument data={data} />);
}

export type { LeadPayload } from './LeadPdfDocument';
