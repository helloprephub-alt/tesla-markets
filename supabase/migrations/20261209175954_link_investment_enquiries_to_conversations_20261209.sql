-- Link each investment enquiry to the exact support conversation that created it.
-- Nullable for legacy records; existing customer/admin RLS policies remain unchanged.
ALTER TABLE public.investment_enquiries
  ADD COLUMN conversation_id uuid NULL
  REFERENCES public.support_conversations(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX investment_enquiries_conversation_id_uidx
  ON public.investment_enquiries (conversation_id)
  WHERE conversation_id IS NOT NULL;
