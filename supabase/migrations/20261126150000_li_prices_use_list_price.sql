-- Regra definida pela MCI: o preço do CRM é sempre o valor cheio (De) da loja.
-- A promoção (Por) fica só como informação em products.price_promo.

-- 1) Padrão de apply_li_prices passa a ser o valor cheio; 'final' deixa de ser aceito.
CREATE OR REPLACE FUNCTION public.apply_li_prices(_product_ids uuid[], _mode text DEFAULT 'list', _category_id text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_batch uuid := gen_random_uuid();
  v_updated int := 0;
  v_skipped int := 0;
  r record;
BEGIN
  IF NOT public.can_edit_products() THEN
    RAISE EXCEPTION 'Sem permissão para alterar preços' USING ERRCODE = '42501';
  END IF;
  IF coalesce(_mode, 'list') <> 'list' THEN
    RAISE EXCEPTION 'O preço do CRM usa sempre o valor cheio da loja' USING ERRCODE = '22023';
  END IF;

  FOR r IN
    SELECT p.id, p.price, s.preco_cheio, s.preco_promocional, s.sob_consulta, s.error,
           (public.li_code_matches(p.code, p.sku, s.external_sku)
             OR (l.price_confirmed_external_id IS NOT NULL AND l.price_confirmed_external_id = l.external_product_id)) AS trusted
      FROM public.products p
      JOIN public.li_price_snapshot s ON s.product_id = p.id
      JOIN public.product_external_links l ON l.product_id = p.id AND l.provider = 'loja_integrada' AND l.sync_status = 'linked'
     WHERE p.id = ANY(_product_ids)
  LOOP
    IF NOT r.trusted OR r.error IS NOT NULL OR r.sob_consulta OR coalesce(r.preco_cheio, 0) <= 0 THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;
    UPDATE public.products
       SET price = r.preco_cheio,
           price_list = r.preco_cheio,
           price_promo = CASE WHEN coalesce(r.preco_promocional, 0) > 0 AND r.preco_promocional < r.preco_cheio THEN r.preco_promocional END,
           price_synced_at = now(),
           price_sync_source = 'loja_integrada'
     WHERE id = r.id;
    INSERT INTO public.product_price_history (product_id, batch_id, old_price, new_price, list_price, promo_price, source, category_id, changed_by)
    VALUES (r.id, v_batch, r.price, r.preco_cheio, r.preco_cheio, r.preco_promocional, 'loja_integrada', _category_id, auth.uid());
    v_updated := v_updated + 1;
  END LOOP;

  RETURN jsonb_build_object('batch_id', v_batch, 'updated', v_updated, 'skipped', v_skipped);
END;
$$;

-- 2) Corrige produtos que receberam o valor promocional (padrão anterior da tela):
--    só onde o preço atual ainda é exatamente o promocional aplicado. Registrado
--    como um lote no histórico, então pode ser desfeito por revert_price_batch.
DO $$
DECLARE v_batch uuid := gen_random_uuid();
BEGIN
  WITH last_applied AS (
    SELECT DISTINCT ON (h.product_id) h.product_id, h.new_price, h.list_price, h.promo_price
      FROM public.product_price_history h
     WHERE h.source = 'loja_integrada' AND h.reverted_at IS NULL
     ORDER BY h.product_id, h.changed_at DESC
  ), fix AS (
    SELECT p.id, p.price AS old_price, la.list_price, la.promo_price
      FROM last_applied la
      JOIN public.products p ON p.id = la.product_id
     WHERE la.promo_price > 0 AND la.promo_price < la.list_price
       AND la.new_price = la.promo_price
       AND p.price = la.promo_price
  ), upd AS (
    UPDATE public.products p
       SET price = f.list_price, price_synced_at = now(), price_sync_source = 'loja_integrada'
      FROM fix f WHERE p.id = f.id
    RETURNING p.id
  )
  INSERT INTO public.product_price_history (product_id, batch_id, old_price, new_price, list_price, promo_price, source, changed_by)
  SELECT f.id, v_batch, f.old_price, f.list_price, f.list_price, f.promo_price, 'loja_integrada_correcao_valor_cheio', NULL
    FROM fix f JOIN upd u ON u.id = f.id;
END;
$$;
