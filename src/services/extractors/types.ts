export interface StyledSpan {
  text: string;
  isBold?: boolean;
  isUnderline?: boolean;
  isHighlighted?: boolean;
  colorHex?: string; // normalized lowercase '#rrggbb' when non-black/non-default
}

export interface ParsedLine {
  text: string;
  spans: StyledSpan[];
  pageNumber: number;
  x?: number;
  y?: number;
}

export interface ExtractedDocument {
  pages: ParsedLine[][];
  totalPages: number;
  isLikelyScanned?: boolean;
}

export function isDistinctTextColor(hex?: string): boolean {
  if (!hex) return false;
  const clean = hex.replace('#', '').trim().toLowerCase();
  if (clean.length !== 6 || !/^[0-9a-f]{6}$/.test(clean)) return false;

  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);

  // Near-black or neutral dark gray is default text color
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const saturation = maxC - minC;

  // Neutral gray / black / white is not a distinct accent color
  if (saturation < 42) {
    return false;
  }

  return true;
}

export function normalizeHexColor(val?: string | null): string | undefined {
  if (!val) return undefined;
  const clean = val.replace('#', '').trim().toLowerCase();
  if (clean === 'auto' || clean === 'none' || clean === 'transparent') return undefined;
  if (/^[0-9a-f]{6}$/.test(clean)) {
    return `#${clean}`;
  }
  if (/^[0-9a-f]{3}$/.test(clean)) {
    return `#${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`;
  }
  return undefined;
}
