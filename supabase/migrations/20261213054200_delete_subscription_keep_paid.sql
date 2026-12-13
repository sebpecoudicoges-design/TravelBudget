-- Keep the legacy lifecycle RPC unchanged: older clients explicitly tell users
-- that deleting a rule will not delete transactions.
CREATE FUNCTION public.delete_subscription_keep_paid(p_rule_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  uid uuid := auth.uid();
  rule_travel uuid;
BEGIN
  SELECT r.travel_id INTO rule_travel
    FROM public.recurring_rules r
    WHERE r.id = p_rule_id AND r.user_id = uid
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Subscription unavailable' USING ERRCODE = '42501';
  END IF;

  -- Serialize with payment changes and make dependency checks safe against
  -- concurrent FK inserts. The rule lock also prevents new FK attachments.
  PERFORM 1 FROM public.transactions t
    WHERE t.recurring_rule_id = p_rule_id
    ORDER BY t.id FOR UPDATE;

  IF EXISTS (
    SELECT 1 FROM public.transactions t
    WHERE t.recurring_rule_id = p_rule_id AND t.user_id IS DISTINCT FROM uid
  ) THEN
    RAISE EXCEPTION 'Subscription links inconsistent' USING ERRCODE = '42501';
  END IF;

  -- Do not silently remove links used by other modules. Explicitly block the
  -- entire action if an unpaid entry must first be unlinked elsewhere.
  IF EXISTS (
    SELECT 1 FROM public.transactions t
    WHERE t.recurring_rule_id = p_rule_id AND t.user_id = uid
      AND t.pay_now IS FALSE AND t.paid_at IS NULL
      AND (
        t.internal_transfer_id IS NOT NULL
        OR t.trip_expense_id IS NOT NULL OR t.trip_share_link_id IS NOT NULL
        OR EXISTS (SELECT 1 FROM public.asset_ownership_events a WHERE a.linked_transaction_id = t.id)
        OR EXISTS (SELECT 1 FROM public.asset_transaction_links a WHERE a.transaction_id = t.id)
        OR EXISTS (SELECT 1 FROM public.transaction_documents d WHERE d.transaction_id = t.id)
        OR EXISTS (SELECT 1 FROM public.trip_expense_budget_links l WHERE l.transaction_id = t.id)
        OR EXISTS (SELECT 1 FROM public.trip_expenses e WHERE e.transaction_id = t.id)
        OR EXISTS (SELECT 1 FROM public.trip_settlement_events e WHERE e.transaction_id = t.id)
        OR EXISTS (SELECT 1 FROM public.wallet_transaction_reconciliation w WHERE w.transaction_id = t.id)
        OR EXISTS (SELECT 1 FROM public.work_income_events e WHERE e.transaction_id = t.id)
        OR EXISTS (
          SELECT 1 FROM public.accounting_debt_books b
          CROSS JOIN LATERAL jsonb_array_elements(b.book->'debts') AS d(debt)
          WHERE b.user_id = uid AND b.travel_id = rule_travel
            AND (d.debt->>'originTransactionId' = t.id::text OR EXISTS (
              SELECT 1 FROM jsonb_array_elements(coalesce(d.debt->'repayments','[]'::jsonb)) AS a(repayment)
              WHERE a.repayment->>'transactionId' = t.id::text
            ))
        )
      )
  ) THEN
    RAISE EXCEPTION 'Unpaid subscription transaction linked elsewhere' USING ERRCODE = '23503';
  END IF;

  DELETE FROM public.transactions t
    WHERE t.recurring_rule_id = p_rule_id AND t.user_id = uid
      AND t.pay_now IS FALSE AND t.paid_at IS NULL;

  -- Historical NULL pay_now means paid in the wallet calculation. Keep those
  -- rows too. Detach only recurrence metadata; in particular, keep the original
  -- wallet, dates, amount, budget allocation and paid-at timestamp.
  UPDATE public.transactions t
    SET recurring_rule_id = NULL, generated_by_rule = false,
        recurring_instance_status = 'detached'
    WHERE t.recurring_rule_id = p_rule_id AND t.user_id = uid
      AND (t.pay_now IS NOT FALSE OR t.paid_at IS NOT NULL);

  DELETE FROM public.recurring_rules r WHERE r.id = p_rule_id AND r.user_id = uid;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_subscription_keep_paid(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_subscription_keep_paid(uuid) TO authenticated;
