-- A follow-up hold never changes occupancy, rent, payments or prior debt.
alter table public.people
  add column hold_from date,
  add column hold_until date,
  add constraint valid_followup_hold check (
    (hold_from is null and hold_until is null) or
    (hold_from is not null and hold_until is not null and
     isfinite(hold_from) and isfinite(hold_until) and hold_until > hold_from)
  );

-- Retain the staff check, expected-row check and existing audit path.
CREATE OR REPLACE FUNCTION sakan_private.update_tenant_details(p_id uuid, p_expected jsonb, p_changes jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.people; n public.people;
begin
 perform sakan_private.require_staff();
 select * into p from public.people where id=p_id for update;
 if not found then raise exception 'Tenant not found';end if;
 if p_expected is distinct from to_jsonb(p) then raise exception 'Tenant changed. Reload before saving' using errcode='40001';end if;
 if p_changes is null or jsonb_typeof(p_changes)<>'object' then raise exception 'Invalid tenant details';end if;
 if exists(select 1 from jsonb_object_keys(p_changes) k where k<>all(array['name','phone','email','property_id','room_id','bed_number','stay_type','weekly_rate','nightly_rate','start_date','end_date','paid_up_to','opening_balance','first_charge_amount','rent_cycle_anchor','bond','bond_status','document_url','document_notes','hold_from','hold_until'])) then raise exception 'Unsupported tenant field';end if;
 n:=jsonb_populate_record(p,to_jsonb(p)||p_changes);
 update public.people set hold_from=n.hold_from,hold_until=n.hold_until,name=n.name,phone=n.phone,email=n.email,property_id=n.property_id,room_id=n.room_id,bed_number=n.bed_number,stay_type=n.stay_type,weekly_rate=n.weekly_rate,nightly_rate=n.nightly_rate,start_date=n.start_date,end_date=n.end_date,paid_up_to=n.paid_up_to,opening_balance=n.opening_balance,first_charge_amount=n.first_charge_amount,rent_cycle_anchor=n.rent_cycle_anchor,bond=n.bond,bond_status=n.bond_status,document_url=n.document_url,document_notes=n.document_notes where id=p.id returning * into p;
 return to_jsonb(p);
end $function$;
