-- Staff-only history for cleaning reminders, including records for removed or edited shifts.
create function public.cleaning_email_log(p_offset integer default 0)
returns table (
  delivery_id uuid, recipient text, subject text, status text,
  recorded_at timestamptz, status_at timestamptz,
  confirmation_available boolean, confirmed_at timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select d.id, d.recipient, d.subject, d.status, d.created_at, d.updated_at,
         d.cleaning_receipt_key is not null, d.cleaning_confirmed_at
  from public.incoming_alert_deliveries d
  where d.kind='cleaning' and (select public.is_sakan_staff())
  order by d.created_at desc, d.id desc
  limit 51 offset greatest(coalesce(p_offset,0),0);
$$;
revoke all on function public.cleaning_email_log(integer) from public, anon;
grant execute on function public.cleaning_email_log(integer) to authenticated;
