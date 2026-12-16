import test from 'node:test';
import assert from 'node:assert/strict';
import { holdStatus, onHold, reminderExclusions } from './tenant-hold.js';
import { rentCharges, isActive } from './ledger.js';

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
test('hold preserves rent and occupancy',()=>{
  const property={lease_anchor:p.start_date};
  assert.equal(isActive(held,'2026-12-20'),true);
  const before=rentCharges(p,property,'2026-12-31');
  assert.ok(before.length);
  assert.deepEqual(rentCharges(held,property,'2026-12-31'),before);
});
test('reminder exclusions cover the billing household only during hold',()=>{
  const people=[held,{id:'b',billing_account_id:'a',email:'b@example.org'},{id:'c',email:'c@example.org'}];
  assert.deepEqual([...reminderExclusions(people,'2026-12-20')],['a@example.org','b@example.org']);
  assert.equal(reminderExclusions(people,'2027-01-02').size,0);
});
