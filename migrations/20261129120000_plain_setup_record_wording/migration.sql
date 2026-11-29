-- Fleet setup used to write its first policy, driver documents and vehicle with "Demo", "Sample" and "Example"
-- wording. Setup now writes plain wording; this brings fleets that were set up earlier in line.
-- Only rows still holding the exact setup text are touched. Nothing is deleted, and no status or outcome changes:
-- the policy version and the version recorded on its evaluations are renamed together, so every driver and
-- vehicle that was eligible stays eligible.

UPDATE "PolicyEvaluation" AS e
SET "evidenceSnapshot" = jsonb_set(e."evidenceSnapshot", '{policyVersion}', '"2026-1"')
FROM "Policy" AS p
WHERE e."policy" = p."id" AND p."version" = '2026-demo-1'
  AND jsonb_typeof(e."evidenceSnapshot") = 'object' AND e."evidenceSnapshot"->>'policyVersion' = '2026-demo-1';

UPDATE "PolicyEvaluation" SET "evidenceSnapshot" = "evidenceSnapshot" - 'kind'
WHERE jsonb_typeof("evidenceSnapshot") = 'object' AND "evidenceSnapshot"->>'kind' = 'demonstration';

UPDATE "PolicyEvaluation" SET "reasons" = '["Recorded by the owner at fleet setup; not a legal determination."]'::jsonb
WHERE "reasons" = '["Demo operator review recorded; not a legal determination."]'::jsonb;
UPDATE "PolicyEvaluation" SET "reasons" = '["Recorded by the owner at fleet setup; not an inspection certification."]'::jsonb
WHERE "reasons" = '["Demo vehicle evidence review recorded; not an inspection certification."]'::jsonb;

UPDATE "Policy" SET "name" = 'Driver document review' WHERE "name" = 'Demo driver and vehicle evidence policy';
UPDATE "Policy" SET "name" = 'Vehicle document review' WHERE "name" = 'Demonstration vehicle evidence policy';
UPDATE "Policy" SET "jurisdiction" = '' WHERE "jurisdiction" = 'Example only — deployer must replace';
UPDATE "Policy" SET "disclaimer" = 'Evidence recording is not legal approval or a compliance certification.'
WHERE "disclaimer" IN ('Demo evidence policy only. This does not establish legal eligibility, approval, insurance coverage, or background-check clearance.', 'Demonstration metadata; no inspection, insurance or legal approval.');
UPDATE "Policy" SET "requirements" = '{"documents": ["vehicle_registration", "inspection"]}'::jsonb, "evidenceSources" = '[{"source": "operator review", "authoritative": false}]'::jsonb
WHERE "requirements" = '{"demonstrationOnly": true}'::jsonb;
UPDATE "Policy" SET "version" = '2026-1' WHERE "version" = '2026-demo-1';

UPDATE "ComplianceDocument" SET "issuer" = 'Licensing office' WHERE "issuer" = 'Sample licensing office';
UPDATE "ComplianceDocument" SET "issuer" = 'Insurer' WHERE "issuer" = 'Sample insurer';
UPDATE "ComplianceDocument" SET "issuer" = 'Vehicle registry' WHERE "issuer" = 'Sample registry';
UPDATE "ComplianceDocument" SET "issuer" = 'Inspection station' WHERE "issuer" = 'Sample inspection station';
UPDATE "ComplianceDocument" SET "referenceMasked" = '' WHERE "referenceMasked" = 'SAMPLE';
UPDATE "ComplianceDocument" SET "reviewNotes" = 'Recorded by the owner at fleet setup.' WHERE "reviewNotes" = 'Sample document from starter setup.';

UPDATE "Vehicle" SET "make" = '' WHERE "make" = 'Example' AND "model" = 'Hybrid Sedan';
