-- Keep completed exemptions when a later hold replaces the current dates.
alter table public.people add column rent_hold_history jsonb not null default '[]'::jsonb;

CREATE OR REPLACE FUNCTION sakan_private.update_tenant_details(p_id uuid, p_expected jsonb, p_changes jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.people; n public.people; today date:=(now() at time zone 'Australia/Adelaide')::date;
begin
 perform sakan_private.require_staff();
 select * into p from public.people where id=p_id for update;
 if not found then raise exception 'Tenant not found';end if;
 if p_expected is distinct from to_jsonb(p) then raise exception 'Tenant changed. Reload before saving' using errcode='40001';end if;
 if p_changes is null or jsonb_typeof(p_changes)<>'object' then raise exception 'Invalid tenant details';end if;
 if exists(select 1 from jsonb_object_keys(p_changes) k where k<>all(array['name','phone','email','property_id','room_id','bed_number','stay_type','weekly_rate','nightly_rate','start_date','end_date','paid_up_to','opening_balance','first_charge_amount','rent_cycle_anchor','bond','bond_status','document_url','document_notes','hold_from','hold_until'])) then raise exception 'Unsupported tenant field';end if;
 n:=jsonb_populate_record(p,to_jsonb(p)||p_changes);
 if (n.hold_from,n.hold_until) is distinct from (p.hold_from,p.hold_until) then
   if n.hold_from is not null and (n.hold_from < p.start_date or n.hold_until <= today or n.hold_until > p.end_date) then
     raise exception 'Choose a future return within the stay';
   end if;
   if p.hold_from < today then
     if p.hold_until <= today or n.hold_from is null then
       n.rent_hold_history:=p.rent_hold_history || jsonb_build_array(jsonb_build_object('hold_from',p.hold_from,'hold_until',least(today,p.hold_until)));
     elsif n.hold_from <> p.hold_from then
       raise exception 'Resume the current hold before changing its start';
     end if;
   end if;
 end if;
 update public.people set rent_hold_history=n.rent_hold_history,hold_from=n.hold_from,hold_until=n.hold_until,name=n.name,phone=n.phone,email=n.email,property_id=n.property_id,room_id=n.room_id,bed_number=n.bed_number,stay_type=n.stay_type,weekly_rate=n.weekly_rate,nightly_rate=n.nightly_rate,start_date=n.start_date,end_date=n.end_date,paid_up_to=n.paid_up_to,opening_balance=n.opening_balance,first_charge_amount=n.first_charge_amount,rent_cycle_anchor=n.rent_cycle_anchor,bond=n.bond,bond_status=n.bond_status,document_url=n.document_url,document_notes=n.document_notes where id=p.id returning * into p;
 return to_jsonb(p);
end $function$;

-- Half-open ranges. Preserve the original cycle and any negotiated price.
create function sakan_private.billable_segments(resident public.people, first_day date, after_day date, price numeric)
returns table(a date,b date,fee numeric)
language plpgsql immutable set search_path='' as $$
declare
  spans datemultirange:=datemultirange(daterange(first_day,after_day,'[)'));
  h jsonb;
begin
  if resident.hold_from is not null then
    spans:=spans-datemultirange(daterange(resident.hold_from,resident.hold_until,'[)'));
  end if;
  for h in select value from jsonb_array_elements(resident.rent_hold_history) loop
    spans:=spans-datemultirange(daterange((h->>'hold_from')::date,(h->>'hold_until')::date,'[)'));
  end loop;
  return query select lower(r), upper(r), round(price*(upper(r)-lower(r))/(after_day-first_day),2)
    from unnest(spans) r order by lower(r);
end $$;
revoke all on function sakan_private.billable_segments(public.people,date,date,numeric) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION sakan_private.invoice_rent_periods(p_id uuid, p_until date)
 RETURNS TABLE(due_date date, period_start date, period_end date, amount numeric, weekly_rate numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_variable
declare p public.people; anchor date;s date;e date;nc date;pe date;terms jsonb;first boolean:=true;
begin
 select * into p from public.people where id=p_id;
 if p.checked_out_at is not null and (p.checked_out_at at time zone 'Australia/Adelaide')::date<p.start_date then return;end if;
 if p.stay_type in ('short','per_night') then
  if p.paid_up_to is null or p.paid_up_to<p.start_date then
   due_date:=p.start_date;period_start:=p.start_date;period_end:=coalesce(p.end_date,p.start_date+1)-1;weekly_rate:=null;
   amount:=coalesce(p.first_charge_amount,round(greatest(1,coalesce(p.end_date,p.start_date+1)-p.start_date)*coalesce(p.nightly_rate,0),2));
   return query select a,a,b-1,fee,null::numeric from sakan_private.billable_segments(p,p.start_date,greatest(p.start_date+1,period_end+1),amount) where a<=p_until;
  end if;return;
 end if;
 s:=greatest(coalesce(p.paid_up_to+1,p.start_date),p.start_date,'2026-07-01'::date);e:=coalesce(p.end_date,'infinity'::date);
 while s<e and s<=p_until loop
  select value into terms from jsonb_array_elements(p.billing_schedule) where (value->>'effective_from')::date<=s order by value->>'effective_from' desc limit 1;
  weekly_rate:=coalesce((terms->>'weekly_rate')::numeric,p.weekly_rate);
  select coalesce(case when terms is null then p.rent_cycle_anchor else (terms->>'rent_cycle_anchor')::date end,lease_anchor) into anchor from public.properties where id=p.property_id;
  nc:=s+((anchor-s)%14+14)%14;pe:=least(case when nc>s then nc else s+14 end,e);
  if (nc>s or p.rent_cycle_anchor is not null) and first and p.paid_up_to is null and s=p.start_date and p.first_charge_amount is not null then amount:=p.first_charge_amount;
  else amount:=case when pe-s=14 then weekly_rate*2 else floor((weekly_rate/7*(pe-s))/5)*5 end;end if;
  return query select a,a,b-1,fee,weekly_rate from sakan_private.billable_segments(p,s,pe,amount) where a<=p_until;
  s:=pe;first:=false;
 end loop;
end $function$;

CREATE OR REPLACE FUNCTION sakan_private.person_due(p_id uuid)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.people; today date:=(now() at time zone 'Australia/Adelaide')::date; total numeric;
begin
 select * into p from public.people where id=p_id;
 select coalesce(sum(r.amount),0) into total from sakan_private.invoice_rent_periods(p_id,today) r;
 if coalesce(p.opening_balance,0)>0 and coalesce(p.created_at::date,p.start_date)<=today then total:=total+p.opening_balance;end if;
 select total+coalesce(sum(amount),0) into total from public.charges where person_id=p.id and due_date<=today;
 select total-coalesce(sum(amount),0) into total from public.payments where person_id=p.id and coalesce(kind,'rent') in ('rent','bond_applied') and date<=today;
 return round(greatest(total,0),2);
end $function$;

CREATE OR REPLACE FUNCTION sakan_private.past_fortnight_invoice(p_person uuid, p_start date, p_amount numeric, p_reason text, p_action text DEFAULT 'preview'::text, p_expected jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.people;house public.properties;pay public.payments;doc jsonb;inv sakan_private.rent_invoices;num bigint;rate numeric;today date:=(now() at time zone 'Australia/Adelaide')::date;finish date:=p_start+13;
begin
 perform sakan_private.require_staff();
 if p_action is null or p_action not in ('preview','issue') then raise exception 'Unknown invoice action';end if;
 select * into p from public.people where id=p_person for update;
 if not found then raise exception 'Tenant not found';end if;
 if p_start is null or p_start<p.start_date or finish>today or (p.end_date is not null and finish>=p.end_date) or (p.checked_out_at is not null and finish>=(p.checked_out_at at time zone 'Australia/Adelaide')::date) then raise exception 'Choose a completed fortnight within the recorded stay';end if;
 if not exists(select 1 from sakan_private.billable_segments(p,p_start,finish+1,1) where a=p_start and b=finish+1) then
   raise exception 'This fortnight includes rent-free days. Use a payment receipt for the paid days.';
 end if;
 if p_amount is null or p_amount<=0 or p_amount>100000 or p_amount<>round(p_amount,2) then raise exception 'Enter a valid rent amount';end if;
 if length(trim(coalesce(p_reason,'')))<5 or length(p_reason)>500 then raise exception 'Explain how payment was confirmed (5 to 500 characters)';end if;
 select * into inv from sakan_private.rent_invoices i where i.person_id=p.id and i.status<>'void' and i.snapshot->>'admin_confirmed_period'='true' and i.snapshot->'lines'->0->>'period_start'=p_start::text;
 if found then return to_jsonb(inv)||jsonb_build_object('existing',true);end if;
 if exists(select 1 from sakan_private.rent_invoices i cross join lateral jsonb_array_elements(i.snapshot->'lines') l where i.person_id=p.id and i.status<>'void' and (l->>'period_start')::date<=finish and (l->>'period_end')::date>=p_start) then raise exception 'An invoice already covers this period. Open invoice history to download or resend it';end if;
 -- Construct document details without inserting a payment or altering balances.
 pay.person_id:=p.id;pay.property_id:=p.property_id;pay.amount:=p_amount;pay.date:=today;pay.kind:='rent';pay.method:='admin_confirmed';
 doc:=sakan_private.receipt_snapshot(pay);
 select coalesce((value->>'weekly_rate')::numeric,p.weekly_rate) into rate from jsonb_array_elements(p.billing_schedule) where (value->>'effective_from')::date<=p_start order by value->>'effective_from' desc limit 1;
 doc:=doc||jsonb_build_object('admin_confirmed_period',true,'confirmation_reason',trim(p_reason),'confirmed_by',auth.uid(),'lines',jsonb_build_array(jsonb_build_object('description','Accommodation rent','period_start',p_start,'period_end',finish,'amount',p_amount,'weekly_rate',coalesce(rate,p.weekly_rate))));
 if p_action='preview' then return jsonb_build_object('number','DRAFT','snapshot',doc,'existing',false);end if;
 if p_expected is null or p_expected is distinct from doc then raise exception 'Details changed. Review the preview again';end if;
 if nullif(trim(doc->>'address'),'') is null then raise exception 'Add the verified invoice address in property settings';end if;
 if coalesce(doc->>'tenant_email','') !~ '^[^[:space:]@,;<>]+@[^[:space:]@,;<>]+\.[^[:space:]@,;<>]+$' or doc->>'tenant_email'='sakanlodges@gmail.com' then raise exception 'Add a valid tenant email first';end if;
 if jsonb_array_length(doc->'cc')<>3 then raise exception 'Both verified administrator copy addresses are required';end if;
 update sakan_private.invoice_counter set last_number=last_number+1 where id returning last_number into num;
 insert into sakan_private.rent_invoices(number,person_id,property_id,snapshot) values(num,p.id,p.property_id,doc) returning * into inv;
 insert into public.audit("by",action,tenant_id,tenant_name,entity_table,entity_id,reason) values(auth.uid()::text,'rent_invoice_past_fortnight_queued #'||num,p.id,p.name,'rent_invoice',inv.id::text,trim(p_reason));
 return to_jsonb(inv)||jsonb_build_object('existing',false);
end $function$;
