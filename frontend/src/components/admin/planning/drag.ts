import type { DragEvent } from 'react';

const BOOKING_TYPE = 'text/plain';

export function startBookingDrag(event: DragEvent, bookingId: string): void {
  event.dataTransfer.setData(BOOKING_TYPE, bookingId);
  event.dataTransfer.effectAllowed = 'move';
}

export function draggedBookingId(event: DragEvent): string {
  return event.dataTransfer.getData(BOOKING_TYPE);
}
