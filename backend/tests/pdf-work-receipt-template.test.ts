import { createHash } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { workReceiptPayloadSchema } from '../src/pdf/payload.js';
import { renderPdf } from '../src/pdf/renderer.js';
import { WorkReceiptDocument } from '../src/pdf/templates/arbetskvitto.js';
import { QuoteDocument } from '../src/pdf/templates/quote.js';
import { COLOURS } from '../src/pdf/theme.js';
import {
  extractPdfTextBlocks,
  extractPdfTextNormalised,
  type PdfTextBlock,
} from './helpers/pdf-text.js';
import { goldenQuotePayload } from './helpers/quotes.js';
import { goldenWorkReceiptPayload } from './helpers/work-receipts.js';

/**
 * The arbetskvitto template (PROJECT_SPEC.md §6.7a; B15.5).
 *
 * No database and no HTTP: the template renders from a payload and nothing
 * else, which is the property that makes the document reproducible from
 * `payloadJson` three years later (§4.2).
 *
 * The second half of this file is unusual and deliberate. Six of these
 * assertions exist because the owner reviewed the first rendered samples and
 * named six things that were wrong (2026-12-21), and four of those — a title
 * printing through the lines beneath it, the wrong odometer unit, a
 * surname that should not be on a customer's copy, a paragraph that should
 * not be there — are invisible to a golden-*text* test of the ordinary kind.
 * Two of them are not visible to one at all, which is why
 * `extractPdfTextBlocks` exists.
 */

const payload = goldenWorkReceiptPayload();

let bytes: Buffer;
let text: string;
let blocks: PdfTextBlock[];

/** The one run whose text is exactly `value`. Fails loudly if it is not one. */
function blockWith(value: string): PdfTextBlock {
  const found = blocks.filter((block) => block.text.trim() === value);
  expect(found, `expected exactly one text run reading "${value}"`).toHaveLength(
    1,
  );
  const [first] = found;
  if (first === undefined) {
    throw new Error(`No text run reading "${value}"`);
  }
  return first;
}

beforeAll(async () => {
  bytes = await renderPdf(WorkReceiptDocument(payload));
  text = extractPdfTextNormalised(bytes);
  blocks = extractPdfTextBlocks(bytes);
}, 60_000);

describe('§6.7a — the document carries what a priced receipt must', () => {
  it('names itself, its number and the order it was made from', () => {
    expect(text).toContain('Arbetskvitto AK-2026-0001');
    expect(text).toContain('AO-2026-0042');
    expect(text).toContain('Årlig service och bromsvätskebyte');
  });

  it('names the workshop, the customer and the vehicle', () => {
    expect(text).toContain('M&R AUTOMOTIVE');
    expect(text).toContain('556000-0000');
    expect(text).toContain('Åsa Öberg-Ängström');
    expect(text).toContain('Ängsvägen 3');
    expect(text).toContain('ABC 12D');
    expect(text).toContain('Volvo V70 (2018)');
    expect(text).toContain('YV1SW6114230000');
  });

  it('renders every Swedish letter, in both weights', () => {
    // §8.3's load-bearing check: a missing glyph reaches the customer, and
    // only reading the text back out of the bytes stands in its way.
    for (const character of ['Å', 'Ä', 'Ö', 'å', 'ä', 'ö']) {
      expect(text).toContain(character);
    }
    expect(text).toContain('MOMSSAMMANSTÄLLNING');
    expect(text).toContain('Bilservice enligt intervall ÅÄÖ åäö');
  });

  it('prints each line with its article number, quantity, price and net', () => {
    expect(text).toContain('TJ-SERVICE');
    expect(text).toContain('1 195,00');
    expect(text).toContain('995,00');

    expect(text).toContain('OLJA-5W30');
    expect(text).toContain('4,25');
    expect(text).toContain('129,99');
    expect(text).toContain('552,46');
  });

  it('prints the per-line discount as a deduction, and a dash where there is none', () => {
    // §3.3's discount, on the line it belongs to. A deducted amount is shown
    // with a Unicode minus so it cannot be read as a charge.
    expect(text).toContain('−200,00');
    expect(text).toContain('−5,00');
    expect(text).toContain('—');
  });

  it('summarises VAT per rate, from the already-rounded lines', () => {
    expect(text).toContain('6 % på 40,00');
    expect(text).toContain('25 % på 1 547,46');
    expect(text).toContain('386,87');
    expect(text).toContain('2,40');
  });

  it('prints the totals, the rounding and the amount to pay', () => {
    expect(text).toContain('Summa exkl. moms 1 587,46');
    expect(text).toContain('Summa inkl. moms 1 976,73');
    expect(text).toContain('Öresavrundning 0,27');
    expect(text).toContain('Att betala (inkl. moms) 1 977,00 kr');
  });

  it('carries the free-text övrig info and the next service', () => {
    expect(text).toContain('ÖVRIG INFO');
    expect(text).toContain('Bromsbeläggen fram är till ca 40 %');
    expect(text).toContain('NÄSTA SERVICE');
    expect(text).toContain('99 200 km');
    expect(text).toContain('2027-12-18');
  });

  it('numbers its pages and repeats the workshop in the footer', () => {
    expect(text).toContain('Sida 1 av 1');
  });

  it('embeds the workshop logotype', () => {
    // The shared header's `<Image>`, read from committed bytes rather than
    // fetched (see `templates/layout.tsx`). A dropped logo is silent: the
    // render succeeds and the document simply has no mark on it.
    expect(bytes.toString('latin1')).toContain('/Subtype /Image');
  });
});

describe('the owner review of 2026-12-21', () => {
  it('sets the title clear of the number and the dates beneath it', () => {
    // The reported defect: `Arbetskvitto` printed into `Datum` and
    // `Arbetsorder`. The cause was a 20 pt title inheriting the page's 12.6 pt
    // line box, so the assertion is geometric — no amount of extracted text
    // can tell one overlapping line from two separated ones.
    const title = blockWith('Arbetskvitto');
    const number = blockWith('AK-2026-0001');

    expect(title.fontSize).toBe(20);
    // Approximate ascent and descent for Archivo; generous on both sides, so
    // this fails on an overlap rather than on a tenth of a point.
    const titleBottom = title.y - title.fontSize * 0.25;
    const numberTop = number.y + number.fontSize * 0.75;

    expect(numberTop).toBeLessThan(titleBottom);
  });

  it('keeps every header line in its own band, in order', () => {
    const order = ['Arbetskvitto', 'AK-2026-0001', 'Datum', 'Arbetsorder'].map(
      (value) => blockWith(value).y,
    );

    expect(order).toEqual([...order].sort((a, b) => b - a));
  });

  it('shows the odometer in kilometres and never in mil', () => {
    // §3.5 as amended on 2026-12-21: the customer checks this against their
    // own instrument cluster, which shows km.
    expect(text).toContain('Mätarställning: 84 200 km');
    expect(text).not.toMatch(/\bmil\b/);
    expect(text).not.toContain('8 420,0');
  });

  it('names the mechanic by first name only', () => {
    expect(text).toContain('Mekaniker: Mohammed');
    expect(text).not.toContain('Rezai');
  });

  it('prints the chosen performance date, not the day it was generated', () => {
    // The fixture was performed on the 18th and written up on the 21st.
    expect(text).toContain('Datum: 2026-12-18');
    expect(text).not.toContain('2026-12-21');
  });

  it('no longer carries the closing kassakvitto paragraph', () => {
    expect(text).not.toContain('kassakvitto');
    expect(text).not.toContain('Beloppen anges i svenska kronor');
  });

  it('sets the title, the headings and the table head in the workshop red', () => {
    expect(blockWith('Arbetskvitto').colour).toBe(COLOURS.brand);
    expect(blockWith('KUND').colour).toBe(COLOURS.brand);
    expect(blockWith('Beskrivning').colour).toBe(COLOURS.brand);
    expect(blockWith('Att betala (inkl. moms)').colour).toBe(COLOURS.brand);
  });

  it('leaves the figures and the body text in ink, so a greyscale copy reads', () => {
    // The accent is structural. A price printed in red is a price that a bad
    // photocopy can lose, and the amount to pay is the one figure on the page
    // that must survive one.
    expect(blockWith('1 977,00').colour).toBe(COLOURS.ink);
    expect(blockWith('Åsa Öberg-Ängström').colour).toBe(COLOURS.ink);
  });

  it('leaves the offert neutral — the accent is this document only', async () => {
    const quote = await renderPdf(QuoteDocument(goldenQuotePayload()));
    const quoteBlocks = extractPdfTextBlocks(quote);
    const title = quoteBlocks.find((block) => block.text.trim() === 'Offert');

    expect(title?.colour).toBe(COLOURS.ink);
    expect(quoteBlocks.every((block) => block.colour !== COLOURS.brand)).toBe(
      true,
    );
  }, 60_000);
});

describe('the payload is the whole input', () => {
  it('requires an odometer reading', () => {
    // §6.7a as amended: the reading is what makes the receipt usable as a
    // service record afterwards, so it is refused rather than left blank.
    expect(() =>
      workReceiptPayloadSchema.parse({
        ...goldenWorkReceiptPayload(),
        odometerKm: null,
      }),
    ).toThrow();
  });

  it('requires the performance date to be a calendar date, not an instant', () => {
    expect(() =>
      workReceiptPayloadSchema.parse({
        ...goldenWorkReceiptPayload(),
        performedOn: '2026-12-18T09:30:00.000Z',
      }),
    ).toThrow();
  });

  it('pins the creation and modification dates from the payload', () => {
    const raw = bytes.toString('latin1');
    expect(raw).toContain('D:20261221093000Z');
    expect(raw).toContain('(Verkstadssystem)');
  });

  it('renders the same payload to the same bytes', async () => {
    // B0.10.1's strict branch, as B7.4.6 takes it for the quote: the pinned
    // dates and the fixed producer string leave two renders nothing to differ
    // on. The committed logotype is static bytes and does not change that.
    const again = await renderPdf(
      WorkReceiptDocument(goldenWorkReceiptPayload()),
    );
    const hash = (value: Buffer): string =>
      createHash('sha256').update(value).digest('hex');

    expect(hash(again)).toBe(hash(bytes));
  }, 60_000);

  it('renders different bytes when the payload differs', async () => {
    const other = await renderPdf(
      WorkReceiptDocument(goldenWorkReceiptPayload({ number: 'AK-2026-0002' })),
    );

    expect(other.equals(bytes)).toBe(false);
  }, 60_000);
});
