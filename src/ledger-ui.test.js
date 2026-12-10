import {test} from 'node:test';
import assert from 'node:assert/strict';
import {LEDGER_NAV,REPORT_VIEWS,ledgerNavPath,reportView} from './ledger-ui.js';
import {LEDGER_PAGES,isLedgerPage} from './ledger-routing.js';
import {tabFromPath} from './app-helpers.js';
test('each canonical Ledger destination is reachable via one primary or More item',()=>{
 const labels=LEDGER_NAV.map(([,name])=>name);
 assert.equal(new Set(labels).size,labels.length);
 assert.deepEqual(LEDGER_NAV.slice(0,4).map(([key])=>key),['today','rooms','cleaning','reservations']);
 const paths=LEDGER_NAV.map(([key])=>ledgerNavPath(key));
 assert.deepEqual(paths.slice().sort(),LEDGER_PAGES.filter(key=>!['rent','today'].includes(key)).map(key=>'/'+key).sort());
 for(const [key] of LEDGER_NAV)assert.equal(tabFromPath(ledgerNavPath(key)),key);
 assert.equal(isLedgerPage('/rooms/tenant-id'),true);
});
test('report view preserves transaction deep links and defaults safely for unknown values',()=>{
 assert.equal(ledgerNavPath('rent'),'/reports?view=transactions');
 assert.equal(reportView('?view=transactions'),'transactions');
 assert.equal(reportView('?view=admins'),'admins');
 assert.equal(reportView('?view=forecast'),'forecast');
 assert.equal(reportView('?view=statements'),'statements');
 for (const [key,,path] of REPORT_VIEWS) assert.equal(reportView(new URL(path,'https://example.test').search),key);
 assert.equal(reportView('?view=other'),'property');
 assert.equal(reportView(),'property');
});

test('section keyboard navigation wraps and leaves native activation alone', async()=>{
 const {ledgerTabTarget}=await import('./ledger-ui.js');
 assert.equal(ledgerTabTarget('ArrowLeft',0,5),4);
 assert.equal(ledgerTabTarget('ArrowRight',4,5),0);
 assert.equal(ledgerTabTarget('Home',3,5),0);
 assert.equal(ledgerTabTarget('End',0,5),4);
 assert.equal(ledgerTabTarget('Enter',0,5),null);
 assert.equal(ledgerTabTarget('Tab',0,5),null);
});
