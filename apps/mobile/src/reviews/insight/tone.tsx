import { LOW_CORAL, type FindingTone } from '@fizz/domain';

import { AppText } from '../../ui/Text';

/**
 * (Ben, 7 Dec; progress-visuals-7dec §3) The Dec block-review finding colour table, shared by `InsightReview`'s
 * finding rows and `HighlightChip` (Library's and Today's compact highlight rows, Dec restyle) so every surface
 * reads a tone the same way. Kept out of `ui/` to avoid a require cycle (this reads `FindingTone` from the domain
 * and a bare `AppText`, never the shared `ui` barrel).
 */
export const TONE: Readonly<Record<FindingTone, { bg: string; fg: string; icon: 'arrow.right' | 'arrow.down' | 'arrow.up' | 'star.fill' }>> = {
  stalled: { bg: '#3A2E14', fg: '#E0A93B', icon: 'arrow.right' },
  low: { bg: '#3A1F1D', fg: LOW_CORAL, icon: 'arrow.down' },
  up: { bg: '#16301F', fg: '#6FCB93', icon: 'arrow.up' },
  record: { bg: '#16301F', fg: '#6FCB93', icon: 'star.fill' },
  over: { bg: '#2A2533', fg: '#A99BC9', icon: 'arrow.up' },
};

export function SymbolGlyph({ name, colour, size }: { name: string; colour: string; size: number }) {
  // The shared Icon takes theme tokens; these tints are the spec's fixed status hexes, so the glyph is a text arrow.
  const glyph = name === 'arrow.right' ? '→' : name === 'arrow.down' ? '↓' : name === 'arrow.up' ? '↑' : '★';
  return (
    <AppText variant="callout" accessible={false} style={{ color: colour, fontSize: size, lineHeight: size + 2, fontWeight: '700' }}>
      {glyph}
    </AppText>
  );
}
