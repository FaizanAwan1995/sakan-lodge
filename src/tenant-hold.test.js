import test from 'node:test';
import assert from 'node:assert/strict';
import { holdStatus, onHold, reminderExclusions } from './tenant-hold.js';
import { rentCharges, isActive, defaultRentForPeriod } from './ledger.js';

const p = {id:'a',start_date:'2026-10-02',stay_type:'long',weekly_rate:170,email:' A@example.org '};
const held = {...p,hold_from:'2026-12-18',hold_until:'2027-01-02'};
test('follow-up stops on departure and resumes on return',()=>{
  assert.equal(holdStatus(p,'2026-12-18'),null);
  assert.equal(holdStatus(held,'2026-12-17'),'Scheduled');
  assert.equal(onHold(held,'2026-12-18'),true);
  assert.equal(onHold(held,'2027-01-01'),true);
  assert.equal(onHold(held,'2027-01-02'),false);
  assert.equal(onHold({...held,end_date:'2026-12-19'},'2026-12-20'),false);
  assert.equal(onHold({...held,hold_until:null,hold_from:null},'2026-12-19'),false);
});
const property={lease_anchor:'2026-12-11'};
const tenant={...p,start_date:'2026-12-11',weekly_rate:175,hold_from:'2026-12-14',hold_until:'2026-12-20'};
const rows=(person,day)=>rentCharges(person,property,day).map(c=>[c.period_start,c.period_end,c.amount]);
test('split a $350 fortnight without billing the return early',()=>{
  assert.equal(isActive(tenant,'2026-12-16'),true);
  assert.deepEqual(rows(tenant,'2026-12-19'),[['2026-12-11','2026-12-13',75]]);
  assert.deepEqual(rows(tenant,'2026-12-20'),[['2026-12-11','2026-12-13',75],['2026-12-20','2026-12-24',125]]);
  assert.equal(defaultRentForPeriod(tenant,property,'2026-12-11','2026-12-24'),200);
  assert.equal(rows(tenant,'2026-12-25').at(-1)[2],350);
});
test('full cycles are free, early resume and subsequent holds keep prior exemptions',()=>{
  const x={...tenant,hold_from:'2026-12-11',hold_until:'2027-01-08'};
  assert.deepEqual(rows(x,'2027-01-07'),[]);
  assert.deepEqual(rows(x,'2027-01-08'),[['2027-01-08','2027-01-21',350]]);
  const resumed={...tenant,hold_from:null,hold_until:null,rent_hold_history:[{hold_from:'2026-12-14',hold_until:'2026-12-17'}]};
  assert.equal(rows(resumed,'2026-12-17').at(-1)[2],200);
  assert.deepEqual(rows({...resumed,hold_from:'2026-12-18',hold_until:'2026-12-25'},'2026-12-24'),[['2026-12-11','2026-12-13',75],['2026-12-17','2026-12-17',25]]);
});
test('nightly bookings retain negotiated pricing and skip free nights',()=>{
  const nightly={...tenant,stay_type:'short',end_date:'2026-12-21',nightly_rate:50,first_charge_amount:400};
  assert.deepEqual(rows(nightly,'2026-12-20'),[['2026-12-11','2026-12-13',120],['2026-12-20','2026-12-20',40]]);
  assert.equal(defaultRentForPeriod(nightly,property,'2026-12-14','2026-12-19'),0);
});
test('reminder exclusions cover the billing household only during hold',()=>{
  const people=[held,{id:'b',billing_account_id:'a',email:'b@example.org'},{id:'c',email:'c@example.org'}];
  assert.deepEqual([...reminderExclusions(people,'2026-12-20')],['a@example.org','b@example.org']);
  assert.equal(reminderExclusions(people,'2027-01-02').size,0);
});
