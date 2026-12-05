alter table public.quotes
  add column if not exists express_mode boolean not null default false,
  add column if not exists express_client_type text,
  add column if not exists express_branch_transfer boolean not null default false,
  add column if not exists express_transfer_status text;

comment on column public.quotes.express_mode is 'Identifica orçamento rápido criado no fluxo Express.';
comment on column public.quotes.express_client_type is 'Tipo de cliente selecionado no fluxo Express.';
comment on column public.quotes.express_branch_transfer is 'Indica transferência entre filiais no fluxo Express.';
comment on column public.quotes.express_transfer_status is 'Origem/destino da transferência entre filiais no fluxo Express.';

alter table public.quotes
  add constraint quotes_express_client_type_check
  check (express_client_type is null or express_client_type in ('pessoa_fisica','pessoa_juridica','revenda'));

alter table public.quotes
  add constraint quotes_express_transfer_status_check
  check (express_transfer_status is null or express_transfer_status in ('sc_sp','sc_ce'));
