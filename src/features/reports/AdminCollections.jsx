import { useMemo, useState } from 'react';
import { LEDGER_START } from '../../ledger.js';
import { COLLECTION_ADMINS, createAdminCollections, collectionSummaryRows, collectionTransactionRows } from './admin-collections.js';
import { transactionLabel } from '../../stay-history.js';
import { reportDate, reportMoney } from './report-display.js';
import { downloadReport, ReportNumbers, ReportTable } from './ReportPresentation.jsx';

const PAGE_SIZE = 20;
const handlerAmounts = [['Cash collected','cashReceived'], ['Transfers collected','transferReceived'],
  ['Rent collected','rentReceived'], ['Bond collected','bondReceived'], ['Total collected','received'],
  ['Bond refunded','refunded'], ['Net receipts','net']];
const entryColumns = ['Date','Handler','Tenant / property','Type','Mode','Collected','Refunded'];

export default function AdminCollections({ db, today }) {
  const [start,setStart] = useState(today.slice(0,7) + '-01');
  const [end,setEnd] = useState(today);
  const [admin,setAdmin] = useState('all');
  const [method,setMethod] = useState('all');
  const [page,setPage] = useState(0);
  const {report,error} = useMemo(() => {
    try { return {report:createAdminCollections(db,{start,end,asOf:today,admin,method})}; }
    catch (problem) { return {error:problem.message}; }
  }, [db,start,end,today,admin,method]);
  const change = setter => e => { setter(e.target.value); setPage(0); };
  const pages = Math.max(1, Math.ceil((report?.entries.length || 0) / PAGE_SIZE)), current = Math.min(page,pages-1);

  return <div className="report-stack">
    <section className="card report-panel" aria-label="Collection filters">
      <div className="report-view-heading"><div><h2>Admin collections</h2>
        <p className="muted">Recorded cash, transfers and bond refunds, grouped by the person who handled them.</p></div>
        {report && <div className="report-actions">
          <button type="button" className="small report-export" onClick={() => downloadReport(collectionSummaryRows(report),`sakan-admin-collections-${start}-${end}.csv`)}>Export admin summary (CSV)</button>
          <button type="button" className="small report-export" onClick={() => downloadReport(collectionTransactionRows(report),`sakan-collection-transactions-${start}-${end}.csv`)}>Export collection transactions (CSV)</button>
        </div>}
      </div>
      <div className="report-filter-grid">
        <label>From<input type="date" min={LEDGER_START} max={today} value={start} onChange={change(setStart)} /></label>
        <label>To<input type="date" min={start || LEDGER_START} max={today} value={end} onChange={change(setEnd)} /></label>
        <label>Admin / handler<select value={admin} onChange={change(setAdmin)}><option value="all">All admins / handlers</option>{COLLECTION_ADMINS.map(a => <option key={a}>{a}</option>)}</select></label>
        <label>Payment mode<select value={method} onChange={change(setMethod)}><option value="all">Cash and transfer</option><option value="cash">Cash</option><option value="transfer">Transfer</option></select></label>
      </div>
      {error && <p role="alert" className="report-message report-alert">{error}</p>}
      {report && <p className="report-period-caption">{reportDate(report.start)} to {reportDate(report.closingDate)}</p>}
    </section>
    {report && <>
      <section aria-label="Collection totals"><ReportNumbers items={[
        ['Net receipts',report.totals.net,'Total collected less bond refunds.','result'],
        ['Total collected',report.totals.received,'Recorded cash and transfers.'],
        ['Bond refunds',report.totals.refunded,'Paid refunds only.'],
      ]} /></section>
      <section className="report-breakdown" aria-label="Collections by handler">
        <h3>By admin or handler</h3>
        {!report.rows.length && <p className="card">No admins or handlers match these filters.</p>}
        <div className="report-property-grid">
          {report.rows.map(r => <article className="card report-property" key={r.admin}>
            <header><h4>{r.admin}</h4></header>
            <ReportNumbers compact items={handlerAmounts.map(([label,key]) => [label,r[key]])} />
          </article>)}
        </div>
      </section>
      <details className="card report-details"><summary>Collected payments and refunds ({report.entries.length})</summary>
        {!report.entries.length ? <p>No collected payments or refunds in this selection.</p>
          : <ReportTable title="Collected payments and refunds" columns={entryColumns} rows={report.entries.slice(current*PAGE_SIZE,(current+1)*PAGE_SIZE).map((r,i) => [
            r.id || i, reportDate(r.date), r.handledBy, r.person + ' · ' + r.property,
            transactionLabel(r.kind), r.method === 'transfer' ? 'Transfer' : 'Cash', reportMoney(r.received), reportMoney(r.refunded),
          ])} />}
        {pages>1 && <div className="between"><button type="button" className="small" disabled={current===0} onClick={() => setPage(current-1)}>Previous</button>
          <span>Page {current+1} of {pages}</span><button type="button" className="small" disabled={current===pages-1} onClick={() => setPage(current+1)}>Next</button></div>}
      </details>
      {report.excluded.length > 0 && <details className="card report-details">
        <summary>Excluded adjustments and allocations ({report.excluded.length})</summary>
        <ul>{report.excluded.map((r,i) => <li key={r.id || i}>{reportDate(r.date)} · {r.person} · {reportMoney(r.amount)} · {r.reason}</li>)}</ul>
      </details>}
      <details className={`card report-details ${report.reconciled ? '' : 'report-alert'}`} open={!report.reconciled || undefined}>
        <summary>{report.reconciled ? 'How collections are calculated' : 'Collection totals do not reconcile'}</summary>
        <p>Rent and bond payments count only when recorded as cash or transfer. Historical adjustments, bond money applied to rent and other deductions are excluded. Net receipts exclude expenses; they are not a bank balance or profit. The handler isn’t necessarily the destination account owner.</p>
        <p>{report.reconciled ? 'Admin subtotals match the selected transactions.' : 'Review the selected transactions before using these figures.'}</p>
      </details>
      {(report.unknownHandlers > 0 || report.unverifiedModes > 0 || report.undated > 0) && <div className="card report-note" role="status">
        {report.unknownHandlers > 0 && <p>{report.unknownHandlers} transaction(s) have a missing or unrecognised handler and remain in Other / unassigned.</p>}
        {report.unverifiedModes > 0 && <p>{report.unverifiedModes} transaction(s) have an unverified payment mode and are excluded.</p>}
        {report.undated > 0 && <p>{report.undated} payment record(s) have no valid date and cannot be allocated to a period.</p>}
      </div>}
    </>}
  </div>;
}
