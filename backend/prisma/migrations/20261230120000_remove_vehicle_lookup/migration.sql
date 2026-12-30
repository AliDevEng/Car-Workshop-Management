-- Removes the external registration-number lookup, withdrawn 2026-12-30
-- (docs/DECISIONS.md, PROJECT_SPEC.md §7.1).
--
-- DESTRUCTIVE. Deleted for good:
--   * every stored provider answer                 (VehicleDataSnapshot)
--   * the count of lookups spent per day           (VehicleDataCallCounter)
--   * the time a vehicle was last looked up        (Vehicle.dataFetchedAt)
--
-- Kept: every vehicle and every other column on it, including make, model and
-- inspection dates that a lookup once filled in; the AuditLog; PartnerLink.
-- The two old ceilings inside the `operational` row of "Setting" are ignored on
-- read and disappear the next time that group is saved.

-- DropTable (its index and foreign key go with it)
DROP TABLE "VehicleDataSnapshot";

-- DropTable
DROP TABLE "VehicleDataCallCounter";

-- AlterTable
ALTER TABLE "Vehicle" DROP COLUMN "dataFetchedAt";
