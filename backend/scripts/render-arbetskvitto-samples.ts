import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import {
  calculateWorkOrderTotals,
  ore,
  parseDecimal,
  sumLines,
  type LineTotals,
  type WorkshopDetails,
} from 'shared';
import {
  workReceiptPayloadSchema,
  WORK_RECEIPT_PAYLOAD_VERSION,
  type WorkReceiptPayload,
} from '../src/pdf/payload.js';
import { renderPdf } from '../src/pdf/renderer.js';
import { WorkReceiptDocument } from '../src/pdf/templates/arbetskvitto.js';

/**
 * Renders a few fictitious arbetskvitton to disk so the document can be
 * reviewed visually before the service and routes are wired (B15, step 7).
 *
 * This is a throwaway preview script, not production code: it builds payloads
 * the same way `arbetskvitto/payload.ts` will, by running the shared §3.3
 * calculation over raw line inputs, so what is on screen is what the real
 * document will show.
 *
 * Run: pnpm --filter backend exec tsx scripts/render-arbetskvitto-samples.ts
 */

const WORKSHOP: WorkshopDetails = {
  name: 'M&R Automotive',
  orgNumber: '556000-0000',
  address: 'Verkstadsgatan 12',
  postalCode: '212 34',
  city: 'Malmö',
  phone: '+46 765 79 54 90',
  secondaryPhone: '+46 737 01 84 04',
  email: 'info@mrautomotive.se',
};

type RawLine = {
  readonly description: string;
  readonly articleSku: string | null;
  readonly quantity: string;
  readonly unit: WorkReceiptPayload['lines'][number]['unit'];
  readonly unitPriceOre: number;
  readonly discountOre: number;
  readonly vatRateBps: number;
};

type Case = {
  readonly number: string;
  readonly generatedAt: string;
  /** The chosen calendar date of the work — often earlier than `generatedAt`. */
  readonly performedOn: string;
  readonly odometerKm: number;
  readonly mechanicName: string;
  readonly customer: WorkReceiptPayload['customer'];
  readonly vehicle: WorkReceiptPayload['vehicle'];
  readonly workOrder: WorkReceiptPayload['workOrder'];
  readonly lines: readonly RawLine[];
  readonly otherInfo: string | null;
  readonly nextServiceDueKm: number | null;
  readonly nextServiceDueDate: string | null;
};

/** VAT per rate, summed from already-rounded line values (§3.3). */
function buildVatSummary(
  lines: readonly RawLine[],
  lineTotals: readonly LineTotals[],
): WorkReceiptPayload['vatSummary'] {
  const byRate = new Map<number, LineTotals[]>();
  lines.forEach((line, index) => {
    const totals = lineTotals[index];
    if (totals === undefined) return;
    const bucket = byRate.get(line.vatRateBps);
    if (bucket === undefined) byRate.set(line.vatRateBps, [totals]);
    else bucket.push(totals);
  });
  return [...byRate.entries()]
    .sort(([a], [b]) => a - b)
    .map(([vatRateBps, totals]) => {
      const summed = sumLines(totals);
      return { vatRateBps, netOre: summed.netOre, vatOre: summed.vatOre };
    });
}

function buildPayload(input: Case): WorkReceiptPayload {
  const computed = calculateWorkOrderTotals(
    input.lines.map((line) => ({
      unitPriceOre: ore(line.unitPriceOre),
      quantity: parseDecimal(line.quantity),
      vatRateBps: line.vatRateBps,
      discountOre: ore(line.discountOre),
    })),
  );

  return workReceiptPayloadSchema.parse({
    payloadVersion: WORK_RECEIPT_PAYLOAD_VERSION,
    documentType: 'WORK_RECEIPT',
    generatedAt: input.generatedAt,
    number: input.number,
    workshop: WORKSHOP,
    customer: input.customer,
    vehicle: input.vehicle,
    workOrder: input.workOrder,
    performedOn: input.performedOn,
    odometerKm: input.odometerKm,
    mechanicName: input.mechanicName,
    lines: input.lines.map((line, index) => {
      const totals = computed.lines[index];
      return {
        sortOrder: index,
        type: line.articleSku === null ? 'LABOUR' : 'PART',
        description: line.description,
        articleSku: line.articleSku,
        quantity: line.quantity,
        unit: line.unit,
        unitPriceOre: line.unitPriceOre,
        discountOre: line.discountOre,
        vatRateBps: line.vatRateBps,
        totals: {
          netOre: totals?.netOre ?? ore(0),
          vatOre: totals?.vatOre ?? ore(0),
          grossOre: totals?.grossOre ?? ore(0),
        },
      };
    }),
    vatSummary: buildVatSummary(input.lines, computed.lines),
    totals: {
      netOre: computed.totals.netOre,
      vatOre: computed.totals.vatOre,
      grossOre: computed.totals.grossOre,
      roundingOre: computed.totals.roundingOre,
      roundedGrossOre: computed.totals.roundedGrossOre,
    },
    otherInfo: input.otherInfo,
    nextServiceDueKm: input.nextServiceDueKm,
    nextServiceDueDate: input.nextServiceDueDate,
  });
}

const CASES: readonly Case[] = [
  {
    number: 'AK-2026-0001',
    generatedAt: '2026-12-21T09:30:00.000Z',
    performedOn: '2026-12-21',
    odometerKm: 84_200,
    mechanicName: 'Mohammed Rezai',
    customer: {
      name: 'Åsa Öberg-Ängström',
      orgNumber: null,
      address: 'Ängsvägen 3, 212 10 Malmö',
      phone: '070-123 45 67',
      email: 'asa.oberg@example.se',
    },
    vehicle: {
      registrationNumberDisplay: 'ABC 12D',
      make: 'Volvo',
      model: 'V70',
      modelYear: 2018,
      vin: 'YV1SW6114230000',
    },
    workOrder: {
      number: 'AO-2026-0042',
      description: 'Årlig service enligt tillverkarens intervall',
    },
    lines: [
      {
        description: 'Bilservice enligt intervall',
        articleSku: 'TJ-SERVICE',
        quantity: '1',
        unit: 'PIECE',
        unitPriceOre: 119_500,
        discountOre: 20_000,
        vatRateBps: 2_500,
      },
      {
        description: 'Motorolja 5W-30 ÅÄÖ åäö',
        articleSku: 'OLJA-5W30',
        quantity: '4.25',
        unit: 'LITRE',
        unitPriceOre: 12_999,
        discountOre: 0,
        vatRateBps: 2_500,
      },
      {
        description: 'Oljefilter',
        articleSku: 'FILT-OLJA-114',
        quantity: '1',
        unit: 'PIECE',
        unitPriceOre: 14_900,
        discountOre: 0,
        vatRateBps: 2_500,
      },
    ],
    otherInfo:
      'Bromsbeläggen fram är till ca 40 %. Rekommenderar byte inom 1 000 mil. ' +
      'Däckmönster bak nära gränsen inför vintern.',
    nextServiceDueKm: 99_200,
    nextServiceDueDate: '2027-12-21',
  },
  {
    number: 'AK-2026-0002',
    generatedAt: '2026-12-21T13:15:00.000Z',
    // Written up three days after the job: the chosen date is what prints.
    performedOn: '2026-12-18',
    odometerKm: 141_800,
    mechanicName: 'Robin Malmqvist',
    customer: {
      name: 'Byggfirman Söder AB',
      orgNumber: '556677-8899',
      address: 'Industrigatan 8, 211 44 Malmö',
      phone: '040-99 88 77',
      email: 'verkstad@byggsoder.se',
    },
    vehicle: {
      registrationNumberDisplay: 'XYZ 789',
      make: 'Volkswagen',
      model: 'Transporter',
      modelYear: 2020,
      vin: 'WV2ZZZ7HZLH000000',
    },
    workOrder: {
      number: 'AO-2026-0043',
      description: 'Bromsreparation fram samt byte av bromsvätska',
    },
    lines: [
      {
        description: 'Bromsbelägg fram, sats',
        articleSku: 'BRK-PAD-F-777',
        quantity: '1',
        unit: 'KIT',
        unitPriceOre: 89_900,
        discountOre: 10_000,
        vatRateBps: 2_500,
      },
      {
        description: 'Bromsskivor fram (par)',
        articleSku: 'BRK-DISC-F-777',
        quantity: '2',
        unit: 'PIECE',
        unitPriceOre: 64_900,
        discountOre: 15_000,
        vatRateBps: 2_500,
      },
      {
        description: 'Bromsvätska DOT 4',
        articleSku: 'VSK-DOT4',
        quantity: '1',
        unit: 'LITRE',
        unitPriceOre: 18_900,
        discountOre: 0,
        vatRateBps: 2_500,
      },
      {
        description: 'Montering och luftning',
        articleSku: null,
        quantity: '1',
        unit: 'PIECE',
        unitPriceOre: 149_500,
        discountOre: 25_000,
        vatRateBps: 2_500,
      },
    ],
    otherInfo:
      'Bromsok kontrollerade och rengjorda. Allt fungerar som det ska efter ' +
      'provkörning.',
    nextServiceDueKm: null,
    nextServiceDueDate: null,
  },
  {
    number: 'AK-2026-0003',
    generatedAt: '2026-12-19T15:45:00.000Z',
    performedOn: '2026-12-19',
    odometerKm: 248_630,
    mechanicName: 'Mohammed Rezai',
    customer: {
      name: 'Karl Nilsson',
      orgNumber: null,
      address: null,
      phone: '073-222 33 44',
      email: null,
    },
    vehicle: {
      registrationNumberDisplay: 'DEF 456',
      make: 'Toyota',
      model: 'Corolla',
      modelYear: 2015,
      vin: null,
    },
    workOrder: {
      number: 'AO-2026-0044',
      description: 'Byte av torkarblad och glödlampa',
    },
    lines: [
      {
        description: 'Torkarblad fram (par)',
        articleSku: 'TRK-600',
        quantity: '1',
        unit: 'KIT',
        unitPriceOre: 34_900,
        discountOre: 0,
        vatRateBps: 2_500,
      },
      {
        description: 'Arbete, byte av lampor och torkare',
        articleSku: null,
        quantity: '1',
        unit: 'PIECE',
        unitPriceOre: 29_500,
        discountOre: 5_000,
        vatRateBps: 2_500,
      },
    ],
    otherInfo: null,
    nextServiceDueKm: null,
    nextServiceDueDate: null,
  },
];

async function main(): Promise<void> {
  const outDir = fileURLToPath(
    new URL('../tmp/arbetskvitto-samples/', import.meta.url),
  );
  await mkdir(outDir, { recursive: true });

  for (const input of CASES) {
    const payload = buildPayload(input);
    const bytes = await renderPdf(WorkReceiptDocument(payload));
    const file = `${outDir}${input.number}.pdf`;
    await writeFile(file, bytes);
    process.stdout.write(
      `Wrote ${file} (${String(bytes.byteLength)} bytes, ` +
        `att betala ${String(payload.totals.roundedGrossOre / 100)} kr)\n`,
    );
  }

  process.stdout.write(`\nDone. Open the PDFs in:\n${outDir}\n`);
}

await main();
