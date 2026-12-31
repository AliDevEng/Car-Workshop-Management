import { describe, expect, it } from 'vitest';
import type { CustomerListItem, Vehicle } from 'shared';
import {
  findCustomerByPhone,
  findVehicleByRegNr,
  isUsableRegNr,
} from './record-match';

function customer(
  id: string,
  phoneNormalised: string,
  isActive = true,
): CustomerListItem {
  return {
    id,
    type: 'PRIVATE',
    name: id,
    phone: phoneNormalised,
    phoneNormalised,
    email: null,
    orgNumber: null,
    address: null,
    notes: null,
    anonymisedAt: null,
    isActive,
    vehicleCount: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('findCustomerByPhone', () => {
  it('needs the whole number, however it is typed', () => {
    const candidates = [
      customer('longer', '+467055590123'),
      customer('exact', '+46705559012'),
    ];
    expect(findCustomerByPhone(candidates, '070-555 90 12')?.id).toBe('exact');
    expect(findCustomerByPhone(candidates, '070-555 90')).toBeNull();
    expect(findCustomerByPhone(candidates, '')).toBeNull();
  });

  it('takes the oldest active one, as the server does', () => {
    const candidates = [
      customer('c3', '+46705559012'),
      customer('c1', '+46705559012', false),
      customer('c2', '+46705559012'),
    ];
    expect(findCustomerByPhone(candidates, '0705559012')?.id).toBe('c2');
  });
});

describe('findVehicleByRegNr', () => {
  it('ignores a plate that only contains what was typed', () => {
    const vehicles: Pick<Vehicle, 'registrationNumber'>[] = [
      { registrationNumber: 'ABC123X' },
      { registrationNumber: 'ABC123' },
    ];
    expect(findVehicleByRegNr(vehicles, 'abc 123')).toEqual({
      registrationNumber: 'ABC123',
    });
    expect(findVehicleByRegNr(vehicles, 'ABC12')).toBeNull();
  });
});

describe('isUsableRegNr', () => {
  it.each([
    ['ABC123', true],
    ['abc 123', true],
    ['?', false],
    [null, false],
  ])('%j is %s', (value, expected) => {
    expect(isUsableRegNr(value)).toBe(expected);
  });
});
