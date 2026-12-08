-- Corrige 20261207120000: aquela versão voltou a ler só o claim legado
-- request.jwt.claim.role e perdeu a correção de 20261103090000, bloqueando o
-- envio ao faturamento (BILLING_CLAIM_DATABASE_ERROR). Restaura a identificação
-- do service_role e mantém payment_status liberado após o envio.
CREATE OR REPLACE FUNCTION public.prevent_sent_quote_edits()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  request_role text;
  allowed_after_billing text[] := ARRAY[
    'billing_sent_at', 'billing_order_number', 'billing_send_status', 'billing_send_error',
    'payment_status', 'updated_at'
  ];
BEGIN
  request_role := COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
    current_user
  );

  IF COALESCE(request_role, '') <> 'service_role'
     AND (
       NEW.billing_sent_at IS DISTINCT FROM OLD.billing_sent_at
       OR NEW.billing_order_number IS DISTINCT FROM OLD.billing_order_number
       OR NEW.billing_send_status IS DISTINCT FROM OLD.billing_send_status
       OR NEW.billing_send_error IS DISTINCT FROM OLD.billing_send_error
     ) THEN
    RAISE EXCEPTION 'Somente a integração de faturamento pode alterar os metadados de envio.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD.billing_sent_at IS NOT NULL THEN
    IF (to_jsonb(NEW) - allowed_after_billing) IS DISTINCT FROM (to_jsonb(OLD) - allowed_after_billing) THEN
      RAISE EXCEPTION 'Este orçamento foi enviado ao faturamento e está bloqueado para edição. Solicite a edição ao setor de faturamento.'
        USING ERRCODE = '55000';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;
