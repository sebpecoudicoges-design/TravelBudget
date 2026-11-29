ALTER TABLE public.recurring_rules
  ADD COLUMN closed_at timestamptz,
  ADD CONSTRAINT recurring_rules_closed_inactive CHECK (closed_at IS NULL OR NOT is_active);

CREATE FUNCTION public.manage_subscription_lifecycle(p_rule_id uuid, p_action text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  uid uuid := auth.uid();
  rule public.recurring_rules%ROWTYPE;
BEGIN
  SELECT * INTO rule
    FROM public.recurring_rules
    WHERE id = p_rule_id AND user_id = uid
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Subscription unavailable' USING ERRCODE = '42501';
  END IF;

  CASE p_action
    WHEN 'close' THEN
      IF rule.closed_at IS NOT NULL THEN RETURN; END IF;
      IF rule.archived THEN RAISE EXCEPTION 'Subscription is archived'; END IF;
      UPDATE public.recurring_rules
        SET is_active = false, closed_at = now(), updated_at = now()
        WHERE id = p_rule_id AND user_id = uid;
      -- Lock candidates first so concurrent FK inserts cannot slip in
      -- between checking for links and removing the generated occurrence.
      PERFORM 1 FROM public.transactions
        WHERE recurring_rule_id = p_rule_id AND user_id = uid
          AND occurrence_date > current_date
          AND generated_by_rule IS TRUE AND pay_now IS FALSE
          AND recurring_instance_status = 'generated'
        ORDER BY id FOR UPDATE;
      DELETE FROM public.transactions t
        WHERE recurring_rule_id = p_rule_id AND user_id = uid
          AND occurrence_date > current_date
          AND generated_by_rule IS TRUE AND pay_now IS FALSE
          AND recurring_instance_status = 'generated'
          AND NOT EXISTS (SELECT 1 FROM public.asset_ownership_events a WHERE a.linked_transaction_id = t.id)
          AND NOT EXISTS (SELECT 1 FROM public.asset_transaction_links a WHERE a.transaction_id = t.id)
          AND NOT EXISTS (SELECT 1 FROM public.transaction_documents d WHERE d.transaction_id = t.id)
          AND NOT EXISTS (SELECT 1 FROM public.trip_expense_budget_links l WHERE l.transaction_id = t.id)
          AND NOT EXISTS (SELECT 1 FROM public.trip_expenses e WHERE e.transaction_id = t.id)
          AND NOT EXISTS (SELECT 1 FROM public.trip_settlement_events e WHERE e.transaction_id = t.id)
          AND NOT EXISTS (SELECT 1 FROM public.wallet_transaction_reconciliation w WHERE w.transaction_id = t.id)
          AND NOT EXISTS (SELECT 1 FROM public.work_income_events e WHERE e.transaction_id = t.id);
    WHEN 'archive' THEN
      UPDATE public.recurring_rules
        SET is_active = false, archived = true, archived_at = coalesce(archived_at, now()), updated_at = now()
        WHERE id = p_rule_id AND user_id = uid;
    WHEN 'delete' THEN
      IF EXISTS (SELECT 1 FROM public.transactions WHERE recurring_rule_id = p_rule_id) THEN
        RAISE EXCEPTION 'Cette règle a des opérations liées. Archive ou clôture-la pour conserver son historique.'
          USING ERRCODE = '23503';
      END IF;
      DELETE FROM public.recurring_rules WHERE id = p_rule_id AND user_id = uid;
    ELSE
      RAISE EXCEPTION 'Unknown subscription action' USING ERRCODE = '22023';
  END CASE;
END;
$$;

REVOKE ALL ON FUNCTION public.manage_subscription_lifecycle(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manage_subscription_lifecycle(uuid,text) TO authenticated;
