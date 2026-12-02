-- Vehicle documents with history: every renewal of RC / road tax / pollution / CF / insurance / road permit is a NEW row, so old copies stay
-- viewable. The "current" document of a type is its row with the latest valid_upto. public.vehicle_details keeps mirroring the current
-- one (date + copy) so the list, the expiry status and the legacy columns keep working.
CREATE TABLE IF NOT EXISTS public.vehicle_document (
  vehicle_document_id serial PRIMARY KEY,
  vehicle_details_id integer NOT NULL REFERENCES public.vehicle_details (vehicle_details_id),
  doc_type varchar(20) NOT NULL CHECK (doc_type IN ('rc', 'roadTax', 'pollution', 'cf', 'insurance', 'permit')),
  valid_upto date NOT NULL,
  file_name varchar(255) NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by integer
);
CREATE UNIQUE INDEX IF NOT EXISTS vehicle_document_uq ON public.vehicle_document (vehicle_details_id, doc_type, valid_upto);
CREATE INDEX IF NOT EXISTS vehicle_document_current_ix ON public.vehicle_document (vehicle_details_id, doc_type, valid_upto DESC);

-- One-time copy of what the vehicles already hold today (only when the table is still empty, so re-running is safe).
INSERT INTO public.vehicle_document (vehicle_details_id, doc_type, valid_upto, file_name)
SELECT v.vehicle_details_id, d.t, d.dt, COALESCE(d.f, '')
FROM public.vehicle_details v
CROSS JOIN LATERAL (VALUES
  ('rc', v.rc_date, v.rc_copy), ('roadTax', v.road_tax, v.road_tax_attachment), ('pollution', v.polution, v.polution_attachment),
  ('cf', v.cf, v.cf_attachment), ('insurance', v.insurance, v.insurance_attachment), ('permit', v.permit, v.permit_attachment)
) d(t, dt, f)
WHERE d.dt IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.vehicle_document);
