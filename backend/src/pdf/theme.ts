import { StyleSheet } from '@react-pdf/renderer';
import { PDF_FONT_FAMILY, PDF_FONT_WEIGHT } from './fonts.js';

/**
 * Document tokens (PROJECT_SPEC.md §9, B7.1.4).
 *
 * A printed document is a third surface beside §9.1's two screens, and it has
 * a constraint neither of them has: it may be photocopied, faxed by an
 * insurer, or read in a garage under a work light. So the body of every
 * document is black on white with one grey — the §9.2 colours are chosen for
 * emissive screens and several of them fall apart in greyscale.
 *
 * **The accent is the one exception, and it is scoped.** The arbetskvitto
 * (§6.7a) is the document a customer actually takes home, and the owner asked
 * for it to carry the workshop's red so that it reads as theirs at a glance
 * (decision log, 2026-12-21). Colour is therefore applied to *structure* —
 * title, section headings, rules, the table head and the amount-to-pay row —
 * and never to a figure or to body text, so a greyscale copy loses the branding
 * and keeps every word and every number.
 *
 * Sizes are in PDF points (1/72 inch). A4 is 595 × 842.
 */

export const COLOURS = {
  ink: '#111111',
  /** Labels and secondary text. Passes 4.5:1 on white and survives a photocopy. */
  muted: '#5a5a5a',
  rule: '#c9c9c9',
  /** The one neutral fill, for the table head and the total row. */
  wash: '#f0f0ee',
  /**
   * The logotype's red (§6.7a). Sampled from `assets/logo.png`, whose bright
   * `#fb0101` body shades to `#b40000`; this is the shaded end of that range
   * rather than the bright one, because `#fb0101` is 4.1:1 on white and fails
   * the §9.6 floor for normal-size text while this is 6.0:1.
   */
  brand: '#c4161c',
  /** The red fill, for the same two places `wash` is used on a neutral document. */
  brandWash: '#fbedee',
} as const;

/**
 * Which colours a document gives its structure.
 *
 * A parameter rather than a second stylesheet: the offert and the
 * serviceprotokoll stay exactly as they were (`NEUTRAL_ACCENT` is the default
 * everywhere in `templates/layout.tsx`), and the arbetskvitto differs in five
 * declared places instead of in a copy of the layout code that would drift.
 */
export type DocumentAccent = {
  /** The document's name — `Offert`, `Arbetskvitto`. */
  readonly title: string;
  /** Section headings and the table head's own text. */
  readonly heading: string;
  readonly rule: string;
  readonly ruleWidth: number;
  /** Behind the table head and the emphasised total. */
  readonly wash: string;
};

export const NEUTRAL_ACCENT: DocumentAccent = {
  title: COLOURS.ink,
  heading: COLOURS.muted,
  rule: COLOURS.rule,
  ruleWidth: 1,
  wash: COLOURS.wash,
};

export const BRAND_ACCENT: DocumentAccent = {
  title: COLOURS.brand,
  heading: COLOURS.brand,
  rule: COLOURS.brand,
  ruleWidth: 2,
  wash: COLOURS.brandWash,
};

export const PAGE_MARGIN = 40;

export const styles = StyleSheet.create({
  page: {
    fontFamily: PDF_FONT_FAMILY,
    fontSize: 9,
    color: COLOURS.ink,
    paddingTop: PAGE_MARGIN,
    paddingBottom: PAGE_MARGIN + 18,
    paddingHorizontal: PAGE_MARGIN,
    lineHeight: 1.4,
  },

  // --- Type scale ------------------------------------------------------------
  /**
   * `lineHeight` is declared here, and that is a fix rather than a flourish.
   *
   * `page` sets `lineHeight: 1.4`, and react-pdf resolves an inherited unitless
   * line height against the font size **of the node that declared it** — 9 pt,
   * so every descendant inherits a 12.6 pt line box no matter how large its own
   * text is. A 20 pt title in a 12.6 pt box has its baseline pushed past the
   * bottom of the box, and the next line is laid out 3 pt below it: the
   * document number and the date printed *inside* the title. Declaring the line
   * height alongside the font size makes it resolve against 20 pt instead.
   */
  documentTitle: {
    fontSize: 20,
    lineHeight: 1.25,
    fontWeight: PDF_FONT_WEIGHT.bold,
    marginBottom: 2,
  },
  sectionHeading: {
    fontSize: 8,
    fontWeight: PDF_FONT_WEIGHT.bold,
    color: COLOURS.muted,
    // Letter-spaced small caps read as a label rather than as content, which
    // is what lets the headings be this small without being missed.
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  label: { fontSize: 8, color: COLOURS.muted },
  strong: { fontWeight: PDF_FONT_WEIGHT.bold },

  // --- Structure -------------------------------------------------------------
  row: { flexDirection: 'row' },
  spread: { flexDirection: 'row', justifyContent: 'space-between' },
  column: { flexDirection: 'column' },
  section: { marginTop: 18 },

  rule: {
    borderBottomWidth: 1,
    borderBottomColor: COLOURS.rule,
    borderBottomStyle: 'solid',
  },

  // --- Table -----------------------------------------------------------------
  tableHead: {
    flexDirection: 'row',
    backgroundColor: COLOURS.wash,
    paddingVertical: 5,
    paddingHorizontal: 4,
  },
  tableRow: {
    flexDirection: 'row',
    paddingVertical: 5,
    paddingHorizontal: 4,
    borderBottomWidth: 1,
    borderBottomColor: COLOURS.rule,
    borderBottomStyle: 'solid',
  },
  cell: { fontSize: 9 },
  cellHead: {
    fontSize: 8,
    fontWeight: PDF_FONT_WEIGHT.bold,
    color: COLOURS.muted,
  },
  numeric: { textAlign: 'right' },

  // --- Footer ----------------------------------------------------------------
  footer: {
    position: 'absolute',
    bottom: PAGE_MARGIN / 2,
    left: PAGE_MARGIN,
    right: PAGE_MARGIN,
    flexDirection: 'row',
    justifyContent: 'space-between',
    fontSize: 7,
    color: COLOURS.muted,
  },
});
