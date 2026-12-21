-- The standard checklist (PROJECT_SPEC.md §6.7, decision log 2026-12-21).
--
-- Reference data, not schema: the workshop runs one checklist, so the protocol
-- screen stops asking which template to use and starts from this row. It is
-- inserted under the fixed id `shared` names
-- (`STANDARD_CHECKLIST_TEMPLATE_ID`), so a database created today and one
-- migrated from last year resolve the same row.
--
-- `ON CONFLICT DO NOTHING`: an installation that has already edited the
-- standard list keeps its edits. The row is the starting point, not a value
-- this migration re-asserts on every deploy.
INSERT INTO "ChecklistTemplate" (
  "id", "serviceType", "name", "itemsJson", "isActive", "version",
  "createdAt", "updatedAt"
)
VALUES (
  '01900000-0000-7000-8000-00000000c001',
  'OTHER',
  'Standardkontroll',
  '[
    {"key": "fault-codes", "label": "Felkoder (diagnos)"},
    {"key": "brakes", "label": "Bromsar, bromsbelägg och bromsskivor"},
    {"key": "fluids", "label": "Vätskor — motorolja, kylarvätska, spolarvätska"},
    {"key": "tyres", "label": "Däck, mönsterdjup och lufttryck"},
    {"key": "battery", "label": "Batteri och laddning"},
    {"key": "lights", "label": "Belysning, blinkers och torkarblad"},
    {"key": "chassis", "label": "Chassi, styrning, stötdämpare och avgassystem"}
  ]'::jsonb,
  TRUE,
  1,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
)
ON CONFLICT ("id") DO NOTHING;
