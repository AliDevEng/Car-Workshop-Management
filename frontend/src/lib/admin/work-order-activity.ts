import {
  WORK_ORDER_STATUS_LABELS,
  type WorkOrderActivityEntry,
  type WorkOrderActivityField,
  type WorkOrderLineActivityField,
} from 'shared';

/** What happened to a work order, in words (ADMIN_PANEL_REDESIGN.md §8.2). */

const FIELD_LABELS: Readonly<Record<WorkOrderActivityField, string>> = {
  description: 'beskrivningen',
  customerId: 'kunden',
  vehicleId: 'fordonet',
  assignedUserId: 'mekanikern',
  odometerKmIn: 'mätarställningen in',
  odometerKmOut: 'mätarställningen ut',
  internalNote: 'den interna anteckningen',
};

const LINE_FIELD_LABELS: Readonly<Record<WorkOrderLineActivityField, string>> =
  {
    type: 'typen',
    articleId: 'artikeln',
    description: 'beskrivningen',
    quantity: 'antalet',
    unit: 'enheten',
    unitPriceOre: 'priset',
    discountOre: 'rabatten',
    vatRateBps: 'momssatsen',
  };

function listed(words: readonly string[]): string {
  const last = words.at(-1);
  return last === undefined || words.length === 1
    ? (last ?? '')
    : `${words.slice(0, -1).join(', ')} och ${last}`;
}

function lineName(description: string | null): string {
  return description === null ? 'en rad' : `raden ”${description}”`;
}

export function activityText(entry: WorkOrderActivityEntry): string {
  switch (entry.type) {
    case 'CREATED':
      return 'Skapade arbetsordern';
    case 'UPDATED':
      return entry.fields.length === 0
        ? 'Sparade arbetsordern'
        : `Ändrade ${listed(entry.fields.map((field) => FIELD_LABELS[field]))}`;
    case 'STATUS_CHANGED':
      return `Ändrade status från ${WORK_ORDER_STATUS_LABELS[entry.from]} till ${WORK_ORDER_STATUS_LABELS[entry.to]}`;
    case 'LINES_REORDERED':
      return 'Ändrade radernas ordning';
    case 'LINE_ADDED':
      return `Lade till ${lineName(entry.description)}`;
    case 'LINE_UPDATED':
      return entry.fields.length === 0
        ? `Sparade ${lineName(entry.description)}`
        : `Ändrade ${listed(entry.fields.map((field) => LINE_FIELD_LABELS[field]))} på ${lineName(entry.description)}`;
    case 'LINE_REMOVED':
      return `Tog bort ${lineName(entry.description)}`;
  }
}
