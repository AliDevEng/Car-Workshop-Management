import type { ReactElement } from 'react';
import {
  Document,
  Page,
  Text,
  View,
  type DocumentProps,
} from '@react-pdf/renderer';
import { UNIT_LABELS, ore } from 'shared';
import {
  formatDate,
  formatFirstName,
  formatOdometerKm,
  formatOre,
  formatOreWithUnit,
  formatQuantity,
  formatVatRate,
} from '../format.js';
import type { WorkReceiptPayload, WorkReceiptPayloadLine } from '../payload.js';
import { PDF_CREATOR, PDF_PRODUCER } from '../renderer.js';
import { BRAND_ACCENT, styles } from '../theme.js';
import {
  DocumentFooter,
  DocumentHeader,
  DocumentTable,
  FieldBlock,
  SectionHeading,
  TotalRow,
  type TableColumn,
} from './layout.js';

/**
 * The arbetskvitto PDF — the priced work receipt (PROJECT_SPEC.md §6.7a, §8.3;
 * B15.5).
 *
 * Like `QuoteDocument` it renders **from its payload and nothing else**, which
 * is what makes it reproducible from `payloadJson` (§4.2) and byte-identical on
 * re-render (B0.10.1). It is the priced counterpart of the money-free
 * `ServiceProtocolDocument`: it shows the performed lines *with* prices, the
 * article/service number and the per-line discount §3.3 adds, a per-rate VAT
 * summary, the amount to pay including VAT, and a free-text *övrig info* field.
 *
 * It is also the one document that carries the workshop's red (`BRAND_ACCENT`,
 * see `theme.ts`): it is what the customer takes home, and the owner asked for
 * it to be recognisably theirs. The colour is structural only — headings,
 * rules, the table head and the amount-to-pay row — so the document still
 * reads in greyscale.
 */

const LINE_COLUMNS: readonly TableColumn<WorkReceiptPayloadLine>[] = [
  {
    key: 'description',
    heading: 'Beskrivning',
    flex: 3.4,
    render: (line) => line.description,
  },
  {
    key: 'articleSku',
    heading: 'Art.nr',
    flex: 1.4,
    render: (line) => line.articleSku ?? '—',
  },
  {
    key: 'quantity',
    heading: 'Antal',
    flex: 1.3,
    align: 'right',
    render: (line) =>
      `${formatQuantity(line.quantity)} ${UNIT_LABELS[line.unit]}`,
  },
  {
    key: 'unitPrice',
    heading: 'À-pris',
    flex: 1.3,
    align: 'right',
    render: (line) => formatOre(ore(line.unitPriceOre)),
  },
  {
    key: 'discount',
    heading: 'Rabatt',
    flex: 1.1,
    align: 'right',
    // A dash, not `0,00`, when there is no discount: an empty-looking column
    // reads as "nothing deducted" far faster than a row of zeroes.
    render: (line) =>
      line.discountOre === 0 ? '—' : `−${formatOre(ore(line.discountOre))}`,
  },
  {
    key: 'net',
    heading: 'Summa exkl. moms',
    flex: 1.6,
    align: 'right',
    render: (line) => formatOre(ore(line.totals.netOre)),
  },
];

function CustomerBlock(props: {
  readonly customer: WorkReceiptPayload['customer'];
}): ReactElement {
  const { customer } = props;

  return (
    <FieldBlock heading="Kund" accent={BRAND_ACCENT}>
      <Text style={styles.strong}>{customer.name}</Text>
      {customer.orgNumber === null ? null : (
        <Text>Org.nr {customer.orgNumber}</Text>
      )}
      {customer.address === null ? null : <Text>{customer.address}</Text>}
      <Text>{customer.phone}</Text>
      {customer.email === null ? null : <Text>{customer.email}</Text>}
    </FieldBlock>
  );
}

function VehicleBlock(props: {
  readonly vehicle: WorkReceiptPayload['vehicle'];
}): ReactElement {
  const { vehicle } = props;

  return (
    <FieldBlock heading="Fordon" accent={BRAND_ACCENT}>
      <Text style={styles.strong}>{vehicle.registrationNumberDisplay}</Text>
      <Text>
        {vehicle.make} {vehicle.model}
        {vehicle.modelYear === null ? '' : ` (${String(vehicle.modelYear)})`}
      </Text>
      {vehicle.vin === null ? null : <Text>VIN {vehicle.vin}</Text>}
    </FieldBlock>
  );
}

function WorkBlock(props: {
  readonly payload: WorkReceiptPayload;
}): ReactElement {
  const { payload } = props;

  return (
    <FieldBlock heading="Utfört" accent={BRAND_ACCENT}>
      {/* Kilometres, not mil (§3.5 as amended): the customer checks this
          against their own instrument cluster, which shows km. */}
      <Text>Mätarställning: {formatOdometerKm(payload.odometerKm)}</Text>
      <Text>Mekaniker: {formatFirstName(payload.mechanicName)}</Text>
      <Text>Datum: {formatDate(payload.performedOn)}</Text>
    </FieldBlock>
  );
}

/**
 * The VAT summary, one row per rate — a sum of already-rounded line values,
 * never recomputed from the document net (§3.3). Identical to the quote's, by
 * design: a workshop's documents should add up the same way.
 */
function VatSummary(props: {
  readonly rows: WorkReceiptPayload['vatSummary'];
}): ReactElement {
  return (
    <View style={[styles.column, { flexGrow: 1, flexBasis: 0 }]}>
      <SectionHeading accent={BRAND_ACCENT}>Momssammanställning</SectionHeading>
      {props.rows.map((row) => (
        <View key={String(row.vatRateBps)} style={styles.spread}>
          <Text style={styles.label}>
            {formatVatRate(row.vatRateBps)} på {formatOre(ore(row.netOre))}
          </Text>
          <Text>{formatOre(ore(row.vatOre))}</Text>
        </View>
      ))}
    </View>
  );
}

function Totals(props: {
  readonly totals: WorkReceiptPayload['totals'];
}): ReactElement {
  const { totals } = props;

  return (
    <View style={[styles.column, { flexGrow: 1, flexBasis: 0 }]}>
      <TotalRow
        label="Summa exkl. moms"
        value={formatOre(ore(totals.netOre))}
      />
      <TotalRow label="Moms" value={formatOre(ore(totals.vatOre))} />
      <TotalRow
        label="Summa inkl. moms"
        value={formatOre(ore(totals.grossOre))}
      />
      {totals.roundingOre === 0 ? null : (
        <TotalRow
          label="Öresavrundning"
          value={formatOre(ore(totals.roundingOre))}
        />
      )}
      <TotalRow
        label="Att betala (inkl. moms)"
        value={formatOreWithUnit(ore(totals.roundedGrossOre))}
        emphasis
        accent={BRAND_ACCENT}
      />
    </View>
  );
}

function OtherInfo(props: {
  readonly otherInfo: string | null;
}): ReactElement | null {
  if (props.otherInfo === null || props.otherInfo === '') {
    return null;
  }

  return (
    <View style={styles.section}>
      <SectionHeading accent={BRAND_ACCENT}>Övrig info</SectionHeading>
      <Text>{props.otherInfo}</Text>
    </View>
  );
}

function NextService(props: {
  readonly payload: WorkReceiptPayload;
}): ReactElement | null {
  const { nextServiceDueKm, nextServiceDueDate } = props.payload;

  if (nextServiceDueKm === null && nextServiceDueDate === null) {
    return null;
  }

  return (
    <View style={styles.section}>
      <SectionHeading accent={BRAND_ACCENT}>Nästa service</SectionHeading>
      {/* km here too: one document, one unit. A receipt that gave the reading
          in km and the next service in mil would be read as a mistake, and by
          the one reader least able to check it. */}
      {nextServiceDueKm === null ? null : (
        <Text>Vid: {formatOdometerKm(nextServiceDueKm)}</Text>
      )}
      {nextServiceDueDate === null ? null : (
        <Text>Senast: {formatDate(nextServiceDueDate)}</Text>
      )}
    </View>
  );
}

export function WorkReceiptDocument(
  payload: WorkReceiptPayload,
): ReactElement<DocumentProps> {
  return (
    <Document
      title={`Arbetskvitto ${payload.number}`}
      author={payload.workshop.name}
      subject={`Arbetskvitto för ${payload.vehicle.registrationNumberDisplay}`}
      // Pinned from the payload, never from the clock (B0.10.1).
      creationDate={new Date(payload.generatedAt)}
      modificationDate={new Date(payload.generatedAt)}
      producer={PDF_PRODUCER}
      creator={PDF_CREATOR}
      language="sv-SE"
    >
      <Page size="A4" style={styles.page}>
        <DocumentHeader
          workshop={payload.workshop}
          title="Arbetskvitto"
          number={payload.number}
          accent={BRAND_ACCENT}
          meta={[
            // The chosen performance date, not the generation date: the
            // document states the day the work was done (§6.7a).
            ['Datum', formatDate(payload.performedOn)],
            ...(payload.workOrder.number === null
              ? []
              : ([['Arbetsorder', payload.workOrder.number]] as const)),
          ]}
        />

        <View style={[styles.row, styles.section]}>
          <CustomerBlock customer={payload.customer} />
          <VehicleBlock vehicle={payload.vehicle} />
          <WorkBlock payload={payload} />
        </View>

        <View style={styles.section}>
          <SectionHeading accent={BRAND_ACCENT}>Avser</SectionHeading>
          <Text>{payload.workOrder.description}</Text>
        </View>

        <View style={styles.section}>
          <SectionHeading accent={BRAND_ACCENT}>Utfört arbete</SectionHeading>
          <DocumentTable
            columns={LINE_COLUMNS}
            rows={payload.lines}
            accent={BRAND_ACCENT}
            rowKey={(_line, index) => String(index)}
          />
        </View>

        <View style={[styles.row, styles.section]}>
          <VatSummary rows={payload.vatSummary} />
          <View style={{ width: 24 }} />
          <Totals totals={payload.totals} />
        </View>

        <OtherInfo otherInfo={payload.otherInfo} />

        <NextService payload={payload} />

        <DocumentFooter workshop={payload.workshop} />
      </Page>
    </Document>
  );
}
