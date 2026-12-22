import {
  workReceiptPayloadSchema,
  WORK_RECEIPT_PAYLOAD_VERSION,
  type WorkReceiptPayload,
} from '../../src/pdf/payload.js';

/**
 * The golden arbetskvitto fixture (B15.5).
 *
 * Built like `goldenQuotePayload`: awkward on every axis the specification
 * warns about, because a fixture of round numbers proves nothing.
 *
 * - **Two VAT rates**, so §3.3's "sum the already-rounded lines" rule has
 *   something to be wrong about and the summary has more than one row.
 * - **A discount on two of the three lines**, one of them on the line whose
 *   subtotal is itself a rounding (`4,25 × 129,99`), so the §3.3 order —
 *   round the subtotal, subtract the discount, *then* take VAT — is
 *   load-bearing in the printed figures.
 * - **A non-zero öresavrundning** (27 öre), so that line is rendered.
 * - **`Åsa Öberg-Ängström` and `ÅÄÖ åäö`** in both weights, which is the
 *   failure §8.3 says reaches a customer.
 * - **`performedOn` three days before `generatedAt`**, because the receipt
 *   prints the day the work was done and not the day it was written up
 *   (§6.7a) — a fixture where the two agree cannot tell the two apart.
 *
 * Every figure below was produced by `shared`'s own `calculateLine` and
 * `sumLines`; they are written as literals so that a change in the arithmetic
 * fails this fixture rather than quietly agreeing with itself.
 */
export function goldenWorkReceiptPayload(
  overrides: Partial<WorkReceiptPayload> = {},
): WorkReceiptPayload {
  return workReceiptPayloadSchema.parse({
    payloadVersion: WORK_RECEIPT_PAYLOAD_VERSION,
    documentType: 'WORK_RECEIPT',
    generatedAt: '2026-12-21T09:30:00.000Z',
    number: 'AK-2026-0001',
    workshop: {
      name: 'M&R AUTOMOTIVE',
      orgNumber: '556000-0000',
      address: 'Gustavslundsvägen 10',
      postalCode: '241 39',
      city: 'Eslöv',
      phone: '+46 765 79 54 90',
      secondaryPhone: '+46 737 01 84 04',
      email: 'info@mrautomotive.se',
    },
    customer: {
      name: 'Åsa Öberg-Ängström',
      orgNumber: null,
      address: 'Ängsvägen 3',
      phone: '070-123 45 67',
      email: 'asa@example.se',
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
      description: 'Årlig service och bromsvätskebyte',
    },
    performedOn: '2026-12-18',
    odometerKm: 84_200,
    mechanicName: 'Mohammed Rezai',
    lines: [
      {
        sortOrder: 0,
        type: 'LABOUR',
        description: 'Bilservice enligt intervall ÅÄÖ åäö',
        articleSku: 'TJ-SERVICE',
        quantity: '1',
        unit: 'PIECE',
        unitPriceOre: 119_500,
        discountOre: 20_000,
        vatRateBps: 2500,
        totals: { netOre: 99_500, vatOre: 24_875, grossOre: 124_375 },
      },
      {
        sortOrder: 1,
        type: 'PART',
        description: 'Motorolja 5W-30',
        articleSku: 'OLJA-5W30',
        quantity: '4.25',
        unit: 'LITRE',
        unitPriceOre: 12_999,
        discountOre: 0,
        vatRateBps: 2500,
        totals: { netOre: 55_246, vatOre: 13_812, grossOre: 69_058 },
      },
      {
        sortOrder: 2,
        type: 'FEE',
        description: 'Miljöavgift',
        articleSku: null,
        quantity: '1',
        unit: 'PIECE',
        unitPriceOre: 4500,
        discountOre: 500,
        vatRateBps: 600,
        totals: { netOre: 4000, vatOre: 240, grossOre: 4240 },
      },
    ],
    vatSummary: [
      { vatRateBps: 600, netOre: 4000, vatOre: 240 },
      { vatRateBps: 2500, netOre: 154_746, vatOre: 38_687 },
    ],
    totals: {
      netOre: 158_746,
      vatOre: 38_927,
      grossOre: 197_673,
      roundingOre: 27,
      roundedGrossOre: 197_700,
    },
    otherInfo:
      'Bromsbeläggen fram är till ca 40 %. Rekommenderar byte inom tio tusen ' +
      'kilometer. Däckmönster bak nära gränsen inför vintern.',
    nextServiceDueKm: 99_200,
    nextServiceDueDate: '2027-12-18',
    ...overrides,
  });
}
