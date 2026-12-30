export type LegalDocumentName = 'privacy' | 'terms';

export interface LegalTable {
  columns: string[];
  rows: string[][];
}

export type LegalBlock = string | { list: string[] } | { table: LegalTable };

export interface LegalSection {
  id: string;
  title: string;
  blocks: LegalBlock[];
}

export interface LegalText {
  lastChanged: string;
  intro: string;
  sections: LegalSection[];
}

export interface Operator {
  name: string;
  contact: string;
}

export function operatorDetails(name?: string, contact?: string): Operator | undefined {
  const details = { name: name?.trim() ?? '', contact: contact?.trim() ?? '' };
  return details.name && details.contact ? details : undefined;
}

export const LEGAL_PAGES: Record<
  LegalDocumentName,
  { path: string; title: string; other: LegalDocumentName }
> = {
  privacy: { path: '/privacy', title: 'privacyPolicy', other: 'terms' },
  terms: { path: '/terms', title: 'termsOfUse', other: 'privacy' },
};
