import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { ReactNode } from 'react';
import { Image, Text, View } from '@react-pdf/renderer';
import type { WorkshopDetails } from 'shared';
import { NEUTRAL_ACCENT, styles, type DocumentAccent } from '../theme.js';

/**
 * The committed workshop logotype, resolved relative to this module so the path
 * is the same under `tsx` (from `src/`) and under `node dist/` (from `dist/`) —
 * `copy-static-assets.mjs` copies `pdf/assets` into the build exactly as it does
 * the fonts (§8.3). A static file keeps the render deterministic (B0.10.1) and,
 * carrying no text, leaves the golden-text assertions untouched.
 *
 * The **bytes** are read once at module load and handed to `<Image>` as
 * `{ data, format }`, rather than passing the path as `src`. `@react-pdf/image`
 * treats a string `src` as a URL and runs it through `fetch`, which has no file
 * scheme in this Node build — the render then logs "fetch failed" and silently
 * drops the logo. Reading the file ourselves removes that whole code path and
 * keeps the embed deterministic.
 */
const LOGO_PATH = fileURLToPath(new URL('../assets/logo.png', import.meta.url));
const LOGO_DATA = readFileSync(LOGO_PATH);

/** The logo's intrinsic aspect is 4:3 (520 × 390); height follows width. */
const LOGO_WIDTH = 124;
const LOGO_HEIGHT = 93;

/**
 * The layout primitives every document shares (B7.1.4).
 *
 * A header carrying the workshop's details, a footer with page numbers, and a
 * table. B8's service protocol and B15's arbetskvitto render through exactly
 * these, which is the point: a workshop's documents should look like they came
 * from the same workshop, and that only stays true if the header is one
 * component rather than three that started identical.
 *
 * Every primitive takes an optional `accent` (§6.7a) and defaults it to
 * `NEUTRAL_ACCENT`, so a document that wants the workshop's red says so once
 * and a document that does not is untouched.
 */

// --- Header ------------------------------------------------------------------

export type DocumentHeaderProps = {
  readonly workshop: WorkshopDetails;
  /** `Offert` / `Arbetskvitto` — the Swedish name of the document (§9.7). */
  readonly title: string;
  readonly number: string;
  /** `[label, value]` pairs shown under the number — issued date, validity. */
  readonly meta: readonly (readonly [string, string])[];
  readonly accent?: DocumentAccent;
};

export function DocumentHeader(props: DocumentHeaderProps): ReactNode {
  const { workshop, title, number, meta, accent = NEUTRAL_ACCENT } = props;
  const phones = formatWorkshopPhones(workshop);

  return (
    <View>
      <View style={styles.spread}>
        <View
          style={[
            styles.column,
            // The workshop block yields width; the title block never does.
            // `Arbetskvitto` set at 20 pt is the widest title this header
            // carries, and a title that shrinks is a title that wraps between
            // two letters.
            { flexGrow: 1, flexShrink: 1, flexBasis: 0, paddingRight: 16 },
          ]}
        >
          <Image
            src={{ data: LOGO_DATA, format: 'png' }}
            style={{
              width: LOGO_WIDTH,
              height: LOGO_HEIGHT,
              marginBottom: 6,
            }}
          />
          <Text style={styles.strong}>{workshop.name}</Text>
          <Text style={styles.label}>{workshop.address}</Text>
          <Text style={styles.label}>
            {workshop.postalCode} {workshop.city}
          </Text>
          <Text style={styles.label}>{phones}</Text>
          <Text style={styles.label}>{workshop.email}</Text>
          <Text style={styles.label}>Org.nr {workshop.orgNumber}</Text>
        </View>

        <View
          style={[styles.column, { alignItems: 'flex-end', flexShrink: 0 }]}
        >
          <Text style={[styles.documentTitle, { color: accent.title }]}>
            {title}
          </Text>
          <Text style={styles.strong}>{number}</Text>
          {meta.map(([label, value]) => (
            <Text key={label} style={styles.label}>
              {label}: {value}
            </Text>
          ))}
        </View>
      </View>

      <View
        style={{
          marginTop: 12,
          borderBottomWidth: accent.ruleWidth,
          borderBottomColor: accent.rule,
          borderBottomStyle: 'solid',
        }}
      />
    </View>
  );
}

// --- Footer ------------------------------------------------------------------

export type DocumentFooterProps = {
  readonly workshop: WorkshopDetails;
};

/**
 * `fixed` repeats it on every page, and the page numbers come from
 * `render`, which react-pdf calls once per page after layout — the only way to
 * know a total that depends on how the content broke.
 */
export function DocumentFooter(props: DocumentFooterProps): ReactNode {
  const { workshop } = props;
  const phones = formatWorkshopPhones(workshop);

  return (
    <View style={styles.footer} fixed>
      <Text>
        {workshop.name} · Org.nr {workshop.orgNumber} · {phones}
      </Text>
      <Text
        render={({ pageNumber, totalPages }) =>
          `Sida ${String(pageNumber)} av ${String(totalPages)}`
        }
      />
    </View>
  );
}

function formatWorkshopPhones(workshop: WorkshopDetails): string {
  return [workshop.phone, workshop.secondaryPhone].filter(Boolean).join(' · ');
}

// --- Labelled blocks ---------------------------------------------------------

export type SectionHeadingProps = {
  readonly children: string;
  readonly accent?: DocumentAccent;
};

/**
 * The small letter-spaced label above a block of content. One component rather
 * than `styles.sectionHeading` repeated in four templates, so that a document's
 * accent reaches every heading it has by being passed once per heading instead
 * of being spliced into a style array by hand.
 */
export function SectionHeading(props: SectionHeadingProps): ReactNode {
  const { children, accent = NEUTRAL_ACCENT } = props;

  return (
    <Text style={[styles.sectionHeading, { color: accent.heading }]}>
      {children}
    </Text>
  );
}

export type FieldBlockProps = {
  readonly heading: string;
  readonly children: ReactNode;
  readonly accent?: DocumentAccent;
};

export function FieldBlock(props: FieldBlockProps): ReactNode {
  // Defaulted here rather than forwarded: `exactOptionalPropertyTypes` makes
  // `accent={props.accent}` a different type from an omitted prop.
  const { heading, children, accent = NEUTRAL_ACCENT } = props;

  return (
    <View style={[styles.column, { flexGrow: 1, flexBasis: 0 }]}>
      <SectionHeading accent={accent}>{heading}</SectionHeading>
      {children}
    </View>
  );
}

// --- Table -------------------------------------------------------------------

/**
 * A column declaration. `flex` distributes the row's width and `align` decides
 * whether the cell is a label or a figure — every numeric column is
 * right-aligned, without which a price column cannot be scanned (§9.3).
 */
export type TableColumn<Row> = {
  readonly key: string;
  readonly heading: string;
  readonly flex: number;
  readonly align?: 'left' | 'right';
  readonly render: (row: Row) => string;
};

export type DocumentTableProps<Row> = {
  readonly columns: readonly TableColumn<Row>[];
  readonly rows: readonly Row[];
  readonly rowKey: (row: Row, index: number) => string;
  readonly accent?: DocumentAccent;
};

function cellStyle<Row>(column: TableColumn<Row>): {
  flexGrow: number;
  flexShrink: number;
  flexBasis: number;
  paddingRight: number;
} {
  return {
    flexGrow: column.flex,
    flexShrink: 1,
    // `flexBasis: 0` rather than `auto`: with `auto`, a long description takes
    // its content width first and the declared ratios only divide what is
    // left, so one wordy line silently re-columns the whole table.
    flexBasis: 0,
    paddingRight: 6,
  };
}

export function DocumentTable<Row>(props: DocumentTableProps<Row>): ReactNode {
  const { columns, rows, rowKey, accent = NEUTRAL_ACCENT } = props;

  return (
    <View>
      {/* `fixed` repeats the head after a page break, so a second page of
          lines is still readable as a table rather than as loose figures. */}
      <View
        style={[styles.tableHead, { backgroundColor: accent.wash }]}
        fixed
      >
        {columns.map((column) => (
          <Text
            key={column.key}
            style={[
              styles.cellHead,
              { color: accent.heading },
              cellStyle(column),
              column.align === 'right' ? styles.numeric : {},
            ]}
          >
            {column.heading}
          </Text>
        ))}
      </View>

      {rows.map((row, index) => (
        // `wrap={false}` keeps one line whole: a row split across a page
        // boundary puts a description on one page and its price on the next.
        <View key={rowKey(row, index)} style={styles.tableRow} wrap={false}>
          {columns.map((column) => (
            <Text
              key={column.key}
              style={[
                styles.cell,
                cellStyle(column),
                column.align === 'right' ? styles.numeric : {},
              ]}
            >
              {column.render(row)}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}

// --- Totals ------------------------------------------------------------------

export type TotalRowProps = {
  readonly label: string;
  readonly value: string;
  readonly emphasis?: boolean;
  readonly accent?: DocumentAccent;
};

export function TotalRow(props: TotalRowProps): ReactNode {
  const { label, value, emphasis = false, accent = NEUTRAL_ACCENT } = props;
  // Only the emphasised row takes the accent, and only on its fill and its
  // label — the figure itself stays ink, because the amount a customer pays is
  // the one thing on the page that must survive a bad photocopy.
  const emphasisStyle = emphasis
    ? [styles.strong, { color: accent.title }]
    : [];

  return (
    <View
      style={[
        styles.spread,
        {
          paddingVertical: 4,
          paddingHorizontal: 6,
          ...(emphasis ? { backgroundColor: accent.wash, marginTop: 2 } : {}),
        },
      ]}
    >
      <Text style={emphasisStyle}>{label}</Text>
      <Text style={emphasis ? styles.strong : {}}>{value}</Text>
    </View>
  );
}
