alter table public.muse_quote_drafts
  drop constraint if exists muse_quote_drafts_quote_id_fkey;

alter table public.muse_quote_drafts
  add constraint muse_quote_drafts_quote_id_fkey
  foreign key (quote_id) references public.quotes(id)
  on delete set null;
