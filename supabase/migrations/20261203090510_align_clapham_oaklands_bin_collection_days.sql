-- Clapham has Thursday collection; Oaklands Park (Pemberton Street) has Wednesday collection.
-- Bin night is the evening before collection in the rostered week.
create or replace view sakan_private.due_cleaning_emails as
select s.delivery_key, lower(trim(p.email)) as recipient, p.name as resident,
       h.name as house, s.duty_date, dates.bin_date
from public.cleaning_shifts s
join public.properties h on h.id = s.property_id
join public.people p on p.id in (s.first_person,s.second_person) and p.property_id = s.property_id
cross join lateral (
  select case lower(trim(h.name))
    when 'clapham' then s.duty_date - extract(isodow from s.duty_date)::int + 3
    when 'oaklands park' then s.duty_date - extract(isodow from s.duty_date)::int + 2
    else s.duty_date end as bin_date
) dates
where not s.complete and p.checked_out_at is null and p.start_date <= s.duty_date
  and (p.end_date is null or p.end_date >= s.duty_date)
  and trim(p.email) ~ '^[^[:space:]@,;<>]+@[^[:space:]@,;<>]+\.[^[:space:]@,;<>]+$'
  and s.duty_date >= (now() at time zone 'Australia/Adelaide')::date
  and (s.remind_now or (least(s.duty_date,dates.bin_date) + time '09:00') at time zone 'Australia/Adelaide' <= now());

create or replace function sakan_private.queue_cleaning_emails() returns void language plpgsql set search_path='' as $$
begin
 update public.incoming_alert_deliveries d set status='cancelled',updated_at=now()
 where kind='cleaning' and status='pending' and not exists(select 1 from sakan_private.due_cleaning_emails e
 where e.delivery_key=d.source_id and e.recipient=d.recipient);
 insert into public.incoming_alert_deliveries(source_id,kind,recipient,reply_to,subject,body)
 select e.delivery_key,'cleaning',e.recipient,'sakanlodges@gmail.com',
 'SAKAN Lodge cleaning reminder | '||e.house||' | '||to_char(e.duty_date,'DD Mon'),
 format(E'Hi %s,\n\nYou are on the %s cleaning roster for %s. Please clean the shared areas with your assigned partner%s If you need to swap, please reply so we can update the roster.\n\nThank you,\nFaizan & Danish\nSAKAN Lodge',e.resident,e.house,to_char(e.duty_date,'FMDay DD Mon YYYY'),
        case when lower(trim(e.house)) in ('clapham','oaklands park')
             then format('. Please put the bins out on %s evening for collection on %s.',
                         to_char(e.bin_date,'FMDay DD Mon YYYY'),
                         to_char(e.bin_date+1,'FMDay DD Mon YYYY'))
             else ' and put the bins out that evening.' end)
 from (select distinct on(delivery_key,recipient) * from sakan_private.due_cleaning_emails order by delivery_key,recipient,resident) e
 on conflict(kind,source_id,recipient) do update set status='pending',updated_at=now()
 where incoming_alert_deliveries.status='cancelled';
end $$;
