-- Orçamento enviado ao faturamento continua travado, EXCETO o status de pagamento
-- (coluna "Financeiro" da lista), que a equipe precisa atualizar sem abrir o orçamento.
-- Itens, valores, cliente e demais campos seguem bloqueados como antes.
-- Quem pode alterar continua definido pelas policies de UPDATE em quotes; a mudança
-- segue passando por trg_enforce_quote_payment (validação), trg_sync_payment_status
-- (Financeiro) e trg_log_quote_payment_change (auditoria).

create or replace function public.prevent_sent_quote_edits()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  request_role text := current_setting('request.jwt.claim.role', true);
  -- Campos que podem mudar com o orçamento já enviado ao faturamento.
  allowed_after_billing text[] := array[
    'billing_sent_at', 'billing_order_number', 'billing_send_status', 'billing_send_error',
    'payment_status', 'updated_at'
  ];
begin
  if coalesce(request_role, '') <> 'service_role'
     and (
       new.billing_sent_at is distinct from old.billing_sent_at
       or new.billing_order_number is distinct from old.billing_order_number
       or new.billing_send_status is distinct from old.billing_send_status
       or new.billing_send_error is distinct from old.billing_send_error
     ) then
    raise exception 'Somente a integração de faturamento pode alterar os metadados de envio.'
      using errcode = '42501';
  end if;

  if old.billing_sent_at is not null then
    if (to_jsonb(new) - allowed_after_billing) is distinct from (to_jsonb(old) - allowed_after_billing) then
      raise exception 'Este orçamento foi enviado ao faturamento e está bloqueado para edição. Solicite a edição ao setor de faturamento.'
        using errcode = '55000';
    end if;
  end if;
  return new;
end;
$$;
