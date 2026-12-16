import { holdStatus } from '../../tenant-hold.js';
import { isActive, d2n, n2d } from '../../ledger.js';
import {staffAgreementCopy} from '../../staff-agreement-copy.js';
import ApplicantDetails from '../reservations/ApplicantDetails.jsx';
import {bedReference} from '../../bed-assignments.js';
import PastFortnightInvoice from './PastFortnightInvoice.jsx';
import PaymentReceipt from './PaymentReceipt.jsx';
import RentInvoices from './RentInvoices.jsx';
import StayHistory, { StaySummary } from './StayHistory.jsx';
import BondSettlement from './BondSettlement.jsx';
import AccountPayment from './AccountPayment.jsx';
import AccountTransactions from './AccountTransactions.jsx';
import BillingSchedule from './BillingSchedule.jsx';
import { accountSummary, billingTermsAt } from '../../ledger.js';
import { useEffect, useRef, useState } from 'react';
import LedgerTabs from '../../components/LedgerTabs.jsx';
import { Link } from 'react-router-dom';
import AdminTenantActions from '../reservations/AdminTenantActions.jsx';
import TenantStatements from '../reports/TenantStatements.jsx';
import { tenantReference, tenantStatus, occupancyEnd } from '../../tenant-model.js';
import { supabase, isLocalMode, removeTestTenant, updateTenantDetails } from '../../store.js';
import { fmt, nice } from '../../lib/formatters.js';

const ACCOUNT_TABS = [['account','Account'],['details','Details'],['history','Stay history'],['invoices','Invoices'],['documents','Documents']];

export default function TenantAccount({ person, db, today, reload, onEdit, onSchedule, onPayment, onRemoved, backLabel = 'Rooms & residents' }) {
  const [receipt,setReceipt]=useState(null);
  const [pastInvoice,setPastInvoice]=useState(false);
  const [tab,setTab]=useState('account');
  const [charge,setCharge]=useState(false);
  const [settlement,setSettlement]=useState(false);
  const [bondReceipt,setBondReceipt]=useState(false);
  const [bondEdit,setBondEdit]=useState(false);
  const [accountJump,setAccountJump]=useState(null);
  const transactionsTarget=useRef(null);
  const billingTarget=useRef(null);
  useEffect(() => {
    if (tab !== 'account' || !accountJump) return;
    const target = accountJump === 'billing' ? billingTarget.current?.querySelector('details') : transactionsTarget.current;
    if (accountJump === 'billing' && target) target.open = true;
    const focus = accountJump === 'billing' ? target?.querySelector('summary') : target;
    focus?.focus({preventScroll:true});
    target?.scrollIntoView({block:'start'});
    setAccountJump(null);
  }, [tab, accountJump]);
  const jumpToAccount = target => { setTab('account'); setAccountJump(target); };
  const [bondAmount,setBondAmount]=useState(String(person.bond ?? 0));
  const [bondReason,setBondReason]=useState('');
  const [bondBusy,setBondBusy]=useState(false);
  const [copied,setCopied]=useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  const [bookings, setBookings] = useState([]);
  const [bookingError, setBookingError] = useState('');
  useEffect(() => {
    if (isLocalMode) return;
    let active = true;
    supabase.from('reservations').select('id,reservation_code,status,contracts(id,version,status,document_path,signed_document_path,signed_at,signed_by)')
      .or(`checked_in_person_id.eq.${person.id},assigned_people.cs.["${person.id}"]`)
      .then(({data,error}) => { if (active) { setBookings(data || []); setBookingError(error ? 'Unable to load linked bookings. Use Reservations or refresh this account.' : ''); } }).catch(() => { if (active) setBookingError('Unable to load linked bookings. Refresh this account.'); });
    return () => { active = false; };
  }, [person.id, db]);

  async function download(contract,path,code) {
    setError('');
    try {
      const data = await staffAgreementCopy(contract,path,code);
      const url = URL.createObjectURL(data);
      const link = document.createElement('a'); link.href = url; link.download = 'SAKAN-agreement.pdf'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setError('Unable to download this contract. Refresh and try again.'); }
  }
  const hasFinance = db.payments.some(p => p.person_id === person.id) || db.charges.some(c => c.person_id === person.id) || Boolean(Number(person.opening_balance)) || (Number(person.bond) > 0 && ['paid','held'].includes(person.bond_status));
  const status = tenantStatus(person, today);
  const property = db.properties.find(p => p.id === person.property_id);
  const room = db.rooms.find(r => r.id === person.room_id);

  const summary=accountSummary(person,property,today);
  const raw=db.people.find(p=>p.id===person.id);
  const terms=billingTermsAt(person,today);
  const rentPayments=db.payments.filter(p=>p.person_id===person.id&&(p.kind||'rent')==='rent'&&p.date<=today).sort((a,b)=>b.date.localeCompare(a.date)||String(b.created_at||'').localeCompare(String(a.created_at||'')));
  const latest=rentPayments[0];

  async function saveBondAmount(event){
    event.preventDefault();
    const next=Number(bondAmount);
    if(!Number.isFinite(next)||next<0||bondReason.trim().length<5)return;
    if(next<Number(person.bond_paid||0)-Number(person.bond_refunded||0)-Number(person.bond_deducted||0)-Number(person.bond_applied||0)){
      setError('Expected bond cannot be reduced below the outstanding recorded bond liability. Review the transactions first.');return;
    }
    setBondBusy(true);setError('');
    try{
      const ok=await updateTenantDetails(raw,{bond:next},bondReason.trim());
      if(ok){await reload();setBondEdit(false);setBondReason('');}
    }catch(e){setError(e.message||'Unable to update expected bond.');}
    finally{setBondBusy(false);}
  }
  async function remove(event) {
    event.preventDefault();
    if (busy || reason.trim().length < 5) return;
    if (!window.confirm(`Remove the empty test record for ${person.name}? Activity history will remain. Real accounts with payments, charges or a linked booking cannot be deleted.`)) return;
    setBusy(true); setError('');
    try {
      await removeTestTenant(person.id, reason.trim());
      await reload();
      onRemoved();
    } catch (error) { setError(error.message || 'Unable to remove test record.'); }
    finally { setBusy(false); }
  }

  return <section className="tenant-account">
    <button type="button" className="small" onClick={onRemoved}>← {backLabel}</button>
    <div className="between screen-heading"><div><h1>{person.name}</h1><p>{status} · {property?.name || 'Unassigned property'} · {bedReference(room,person.bed_number) || 'No room'}</p></div><button type="button" onClick={onEdit}>Edit details</button></div>
    {raw && !raw.billing_account_id && isActive(raw,today) &&
      <TenantHold key={[raw.id,raw.hold_from,raw.hold_until,today].join('/')} person={raw} today={today} reload={reload} />}
    <section className="card tenant-essential"><div className="between"><h2>Tenant overview</h2><span className="tenant-reference">{tenantReference(person)}</span></div><dl className="tenant-facts"><div><dt>Email</dt><dd>{person.email?<a href={`mailto:${person.email}`}>{person.email}</a>:<button className="link" onClick={onEdit}>Add email</button>}</dd></div><div><dt>Phone</dt><dd>{person.phone?<a href={`tel:${person.phone}`}>{person.phone}</a>:<button className="link" onClick={onEdit}>Add phone</button>}</dd></div><div><dt>Room & property</dt><dd>{property?.name||'Unassigned'} · {bedReference(room,person.bed_number)||'No room'}</dd></div><div><dt>Agreed rent</dt><dd>{person.stay_type==='long'?`${fmt(terms.weekly_rate)} / week · ${fmt(terms.weekly_rate*2)} / fortnight`:`${fmt(person.nightly_rate)} / night`} {person.stay_type==='long'&&!person.checked_out_at&&<button type="button" className="small" onClick={()=>jumpToAccount('billing')}>Update rent</button>}</dd></div><div><dt>Check-in</dt><dd>{nice(person.start_date)}</dd></div><div><dt>Departure</dt><dd>{occupancyEnd(person)?nice(occupancyEnd(person)):'Ongoing stay'}</dd></div><div><dt>Bond</dt><dd>{fmt(person.bond_held)} held · {fmt(person.bond)} expected</dd></div><div><dt>Last recorded rent payment</dt><dd>{latest?`${fmt(latest.amount)} · ${nice(latest.date)} · ${latest.method}`:'No recorded rent payment'}</dd></div></dl>{person.paid_up_to&&<p className="muted">Imported paid-through baseline: {nice(person.paid_up_to)}. Later recorded payments are listed separately below.</p>}{person.legacy_bond_declared>0&&<p className="muted">Bond marked paid in the old profile; original receipt needs reconciliation.</p>}<div className="account-actions"><button className="primary" onClick={()=>setPastInvoice(true)}>Generate past fortnight invoice</button>{latest&&<button className="primary" onClick={()=>setReceipt(latest)}>Create / email invoice for last payment</button>}<button className="primary" onClick={()=>setTab('invoices')}>Invoices · download &amp; email</button></div></section>
    <LedgerTabs label="Tenant account sections" tabs={ACCOUNT_TABS} selected={tab} onSelect={setTab}>
    {tab==='account' && <>
      <div className="account-metrics">
        <section className="card"><small>Outstanding</small><strong className={person.owed?'err':'ok'}>{fmt(person.owed)}</strong><small>{fmt(summary.overdue)} overdue · {fmt(summary.dueToday)} due today</small></section>
        <section className="card"><small>Credit</small><strong>{fmt(person.credit)}</strong><small>Available toward rent and charges</small></section>
        <section className="card"><small>Next rent charge</small><strong>{summary.next?fmt(summary.next.amount):'—'}</strong><small>{summary.next?nice(summary.next.due_date):'No further scheduled rent'}</small></section>
      </div>
      <div className="account-actions"><button className="primary" onClick={onPayment}>Record payment</button><button onClick={()=>setCharge(true)}>Add charge</button></div>
      <section className="card">
        <div className="between"><h2>Bond · manage from tenant profile</h2><button className="small" type="button" onClick={()=>{setBondAmount(String(person.bond??0));setBondEdit(v=>!v);}}>Edit expected bond</button></div>
        <p><strong>Bond status: {Number(person.bond_paid||0)<=0?'Not paid':Number(person.bond_paid)>=Number(person.bond||0)?'Paid':'Part-paid'}</strong></p><p>{fmt(person.bond_paid)} received · {fmt(person.bond)} expected · {fmt(person.bond_held)} held</p>
        <p className="muted">{fmt(person.bond_applied)} applied to rent/charges · {fmt(person.bond_deducted)} other deductions · {fmt(person.bond_refunded)} refunded</p>
        {bondEdit&&<form onSubmit={saveBondAmount}><label>Expected bond (AUD)<input type="number" min="0" step="0.01" required value={bondAmount} onChange={e=>setBondAmount(e.target.value)}/></label><label>Reason for adjustment<input required minLength={5} value={bondReason} onChange={e=>setBondReason(e.target.value)} placeholder="Why is the expected bond changing?"/></label><p className="muted">Editing the expected bond does not create a payment or send a receipt.</p><div className="account-actions"><button className="primary" type="submit" disabled={bondBusy||bondReason.trim().length<5}>{bondBusy?'Saving…':'Save bond amount'}</button><button type="button" onClick={()=>setBondEdit(false)}>Cancel</button></div></form>}
        {person.legacy_bond_declared>0&&<p className="muted">This bond was marked paid in an older profile, but its receipt has not been verified. Record the original transaction using the actual received date; do not assume the status proves payment.</p>}
        <div className="account-actions"><button className="primary" type="button" onClick={()=>setBondReceipt(true)}>{person.legacy_bond_declared>0?'Record verified original bond payment':'Record bond payment'}</button><button type="button" onClick={()=>jumpToAccount('transactions')}>Find bond receipts</button><button type="button" disabled={!(person.bond_held>0)} onClick={()=>setSettlement(true)}>Settle &amp; refund bond</button></div>
        <p className="muted">New bond payments create a numbered bond receipt and queue email. Existing recorded payments appear below in Transactions, where you can open or issue the receipt.</p>
       </section>
      <StaySummary person={person} today={today}/>
      <div ref={transactionsTarget} tabIndex={-1} aria-label="Tenant transactions" className="ledger-account-jump">
        <AccountTransactions db={db} d={{people:[person]}} personId={person.id} today={today} reload={reload} onInvoices={()=>setTab('invoices')}/>
      </div>
      <details className="card"><summary>Statement — charges, payments and running balance</summary><TenantStatements db={db} today={today} fixedPersonId={person.id}/></details>
      <div ref={billingTarget} className="ledger-account-jump">
        <BillingSchedule key={JSON.stringify(raw.billing_schedule)} person={raw} property={property} today={today} reload={reload}/>
      </div>
      {charge && <AccountPayment person={person} db={db} today={today} reload={reload} initialKind="charge" onClose={()=>setCharge(false)}/>}
    </>}
    {tab==='invoices' && <><RentInvoices person={person}/><div className="account-actions"><button type="button" onClick={()=>jumpToAccount('transactions')}>Find a payment or issue a receipt</button></div></>}
    {tab==='history' && <StayHistory person={person} db={db} today={today}/>}
    {tab==='details' && <>
      <section className="card"><h2>Stay & contact</h2><p>Arrives {nice(person.start_date)}{person.checked_out_at ? ` · Departed ${nice(occupancyEnd(person))}` : person.end_date ? ` · Departure ${nice(person.end_date)}` : ''}</p><p>{person.email || 'No email'}<br />{person.phone || 'No phone'}</p><p>{person.stay_type==='long'?`${fmt(terms.weekly_rate)}/week`:`${fmt(person.nightly_rate)}/night`}</p><p className="tenant-reference">Tenant ID <code>{tenantReference(person)}</code></p><button className="small" onClick={async()=>{try{await navigator.clipboard.writeText(person.id);setCopied(true);}catch{setError('Unable to copy. Select the tenant ID above.');}}}>{copied?'Copied':'Copy tenant ID'}</button></section>
    <section className="card"><h2>Manage tenancy</h2><p>Checkout frees the bed. Clearing dues records an admin credit. Neither action deletes the financial history.</p>
      {status !== 'Checked out' && <button type="button" className="small" onClick={onSchedule}>Schedule departure</button>}
      <AdminTenantActions key={person.id} person={person} today={today} reload={reload} allowCheckout={status !== 'Checked out'} />
      <p className="muted">Approved, ready website listings use the same occupancy records. <Link to="/reservations">Bookings & listing readiness</Link></p>
    </section>
    </>}
    {tab==='documents' && <><ApplicantDetails personId={person.id}/><section className="card"><h2>Resident documents</h2>{person.document_url ? <a href={person.document_url} target="_blank" rel="noreferrer">Open resident document</a> : <p>No resident document link.</p>}<p>{person.document_notes}</p></section>
    <details className="card" open><summary>Bookings & contracts</summary><p>Contracts keep the details agreed at the time. Current contact details are edited in this account.</p>{bookingError && <p role="alert">{bookingError}</p>}{!bookingError && !bookings.length && <p>No linked online bookings.</p>}{bookings.map(booking => <section key={booking.id}><h3>{booking.reservation_code} · {booking.status}</h3>{[...(booking.contracts || [])].sort((a,b) => b.version-a.version).map(contract => <p key={contract.id}>Version {contract.version} · {contract.status}{contract.signed_at&&<> · Signed {new Date(contract.signed_at).toLocaleString("en-AU",{timeZone:"Australia/Adelaide"})} by {contract.signed_by}</>}{contract.document_path && <button type="button" className="small" onClick={() => download(contract,contract.document_path,booking.reservation_code)}>Open PDF</button>}{contract.signed_document_path && <button type="button" className="small" onClick={() => download(contract,contract.signed_document_path,booking.reservation_code)}>Signed copy</button>}</p>)}</section>)}</details>
    </>}
    {tab==='details' && <details className="card"><summary>Remove an empty test record</summary><p>Only unused test records can be removed. Accounts with recorded transactions, a declared paid bond or linked bookings are retained; check those tenants out instead. Activity logs remain unchanged.</p>
      {hasFinance || bookings.length ? <p>Recorded financial history or a linked booking prevents deletion.</p> : <form onSubmit={remove}><label>Reason<input required minLength={5} disabled={busy} value={reason} onChange={e => setReason(e.target.value)} /></label><button type="submit" disabled={busy}>{busy ? 'Removing…' : 'Remove test tenant'}</button></form>}

    </details>}
    </LedgerTabs>
    {pastInvoice&&<PastFortnightInvoice person={person} today={today} onClose={()=>setPastInvoice(false)} onInvoices={()=>setTab('invoices')}/>}
    {receipt&&<PaymentReceipt key={receipt.id} payment={receipt} onClose={()=>setReceipt(null)} onInvoices={()=>setTab('invoices')}/>}
    {settlement && <BondSettlement person={person} reload={reload} onClose={()=>setSettlement(false)}/>}
    {bondReceipt && <AccountPayment person={person} db={db} today={today} reload={reload} initialKind="bond" onClose={()=>setBondReceipt(false)}/>}
    {error && <p role="alert" className="err">{error}</p>}
  </section>;
}

function TenantHold({ person, today, reload }) {
  const status = holdStatus(person,today);
  const [editing,setEditing] = useState(false);
  const [busy,setBusy] = useState(false);
  const [from,setFrom] = useState(status ? person.hold_from : (person.start_date > today ? person.start_date : today));
  const [until,setUntil] = useState(status ? person.hold_until : '');
  const earliest = n2d(d2n(from || today)+1);
  const valid = from && from >= person.start_date && until >= earliest && until > today &&
    (!person.end_date || until <= person.end_date);
  async function saveHold(clear) {
    if (busy || (!clear && !valid)) return;
    setBusy(true);
    try {
      const changes = clear ? {hold_from:null,hold_until:null} : {hold_from:from,hold_until:until};
      const reason = clear ? 'Ended or cancelled rent exemption' : 'Exempted rent from '+from+' until '+until;
      if (await updateTenantDetails(person,changes,reason)) {
        setEditing(false);
        await reload();
      }
    } finally { setBusy(false); }
  }
  if (!editing) return <div className="screen-actions" style={{marginBottom:'1rem'}}>
    {status && <strong>{status} · Rent-free from {nice(person.hold_from)} – returns {nice(person.hold_until)}</strong>}
    <button type="button" disabled={busy} onClick={()=>setEditing(true)}>{status ? 'Edit hold' : 'Put on hold'}</button>
    {status && <button type="button" disabled={busy} onClick={()=>saveHold(true)}>{status === 'Scheduled' ? 'Cancel hold' : 'Resume now'}</button>}
  </div>;
  return <form className="card" onSubmit={e=>{e.preventDefault();saveHold(false);}}>
    <h2>Rent-free hold</h2>
    <p>No rent is charged from the first day on hold until the return date. The room stays assigned. Earlier dues and payments stay on the account.</p>
    <label>First day on hold<input type="date" disabled={status === "On hold" && person.hold_from < today} required min={person.start_date} value={from} onChange={e=>setFrom(e.target.value)} /></label>
    <label>Return date<input type="date" required min={earliest > today ? earliest : n2d(d2n(today)+1)} max={person.end_date || undefined} value={until} onChange={e=>setUntil(e.target.value)} /></label>
    <p className="muted">Rent and follow-up resume on the return date, Adelaide time.</p>
    {until && !valid && <p role="alert">Choose a future return after the start of the hold and within the stay.</p>}
    {valid && <p><strong>{d2n(until)-d2n(from)} rent-free day(s)</strong> · Part periods are prorated.</p>}
    <div className="screen-actions">
      <button className="primary" disabled={busy || !valid}>Save hold</button>
      <button type="button" disabled={busy} onClick={()=>{setFrom(status ? person.hold_from : (person.start_date > today ? person.start_date : today));setUntil(status ? person.hold_until : '');setEditing(false);}}>Cancel</button>
    </div>
  </form>;
}
