import { useMemo } from 'react';
import * as L from '../../ledger.js';
import { createLedgerReport, reportTransactionRows, reportForecastRows } from './report-model.js';
import { reconcileReport } from './report-reconciliation.js';
import { reportDate, reportMoney, reportSummary, propertyComparison } from './report-display.js';
import { downloadReport, ReportNumbers, ReportTable } from './ReportPresentation.jsx';

const periodTypes = [
  ['month', 'Calendar month'], ['fy', 'Financial year'],
  ['lastFortnight', 'Previous rent cycle'], ['upcomingFortnight', 'Upcoming fortnight'],
  ['custom', 'Custom dates'],
];
const monthAu = new Intl.DateTimeFormat('en-AU', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const cycleMode = mode => ['lastFortnight', 'upcomingFortnight'].includes(mode);

function PeriodControls({ today, period, onChange }) {
  const field = name => e => onChange(name, name === 'fy' ? Number(e.target.value) : e.target.value);
  const fy = L.fyEndYear(today), firstFY = L.fyEndYear(L.LEDGER_START);
  const years = Array.from({ length: Math.max(1, fy - firstFY + 1) }, (_, i) => fy - i);
  const months = [];
  for (let cursor = today.slice(0, 7); cursor >= L.LEDGER_START.slice(0, 7);) {
    months.push(cursor);
    const [year, month] = cursor.split('-').map(Number);
    cursor = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7);
  }
  return <div className="report-filter-grid">
    <label>Period<select value={period.mode} onChange={field('mode')}>
      {periodTypes.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
    </select></label>
    {period.mode === 'fy' && <label>Financial year<select value={period.fy} onChange={field('fy')}>
      {years.map(y => <option key={y} value={y}>{L.fyRange(y).label}</option>)}
    </select></label>}
    {period.mode === 'month' && <label>Month<select value={period.month} onChange={field('month')}>
      {months.map(m => <option key={m} value={m}>{monthAu.format(new Date(m + '-01T00:00:00Z'))}</option>)}
    </select></label>}
    {period.mode === 'custom' && <>
      <label>From<input type="date" min={L.LEDGER_START} value={period.start} onChange={field('start')} /></label>
      <label>To<input type="date" min={period.start || L.LEDGER_START} value={period.end} onChange={field('end')} /></label>
    </>}
  </div>;
}

function ReportChecks({ report, reconciliation }) {
  const q = report.quality;
  const notes = [
    q.importedBalances > 0 && `${q.importedBalances} resident record(s) have an imported paid-through date. Earlier receipts cannot be reconstructed from it.`,
    q.noRecordedExpenses && 'No expenses are recorded through this date. Landlord rent obligations still appear; other historical costs may be missing.',
    q.missingBondReceipts > 0 && `${q.missingBondReceipts} expected bond(s) have no recorded receipt. Expected amounts are not counted as money held.`,
    q.legacyPaidBonds > 0 && `${q.legacyPaidBonds} legacy resident record(s) declare ${reportMoney(q.legacyPaidBondAmount)} in paid bonds without matching receipt history. Reconcile the opening bond liability before treating the recorded figure as a complete bond total.`,
    q.unmatchedLandlordCosts > 0 && `${q.unmatchedLandlordCosts} landlord cost entry/entries do not match a scheduled due date. These entries are kept; check their allocation.`,
    q.unknownPropertyEntries > 0 && `${q.unknownPropertyEntries} transaction(s) have an unknown property reference.`,
    q.bondIssues > 0 && `${q.bondIssues} resident account(s) have bond balance discrepancies.`,
  ].filter(Boolean);
  const discrepancy = reconciliation?.allMatch === false || q.unknownPropertyEntries > 0 || q.bondIssues > 0;
  if (!reconciliation && !notes.length) return null;
  const summary = discrepancy ? 'Data discrepancy needs review' : notes.length ? 'Some records need reconciliation' : 'Recorded totals reconcile';
  return <details className={`card report-details ${discrepancy ? 'report-alert' : notes.length ? 'report-note' : ''}`} open={discrepancy || undefined}>
    <summary>{summary}</summary>
    {notes.length > 0 && <ul>{notes.map(note => <li key={note}>{note}</li>)}</ul>}
    {reconciliation && <>
      <p>{reconciliation.allMatch
        ? 'Recorded totals match source transactions and tenant statements. This does not confirm that historical records are complete.'
        : 'Check the differences below before relying on these figures.'}</p>
      <ReportTable title="Recorded transaction checks" columns={['Check','Source records','Report','Difference']}
        rows={reconciliation.checks.map(c => [c.label,c.label,reportMoney(c.source),reportMoney(c.reported),reportMoney(c.difference)])} />
      <p>Tenant statement balance differences: {reconciliation.statementMismatches}.</p>
      {report.start > report.closingDate
        ? <p>No bond movements in this future period. Recorded bond held at {reportDate(report.closingDate)}: {reportMoney(reconciliation.bond.closing)}.</p>
        : <p>Bond movement, {reportDate(report.start)} to {reportDate(report.closingDate)}: {reportMoney(reconciliation.bond.opening)} opening + {reportMoney(reconciliation.bond.received)} received − {reportMoney(reconciliation.bond.refunded)} refunded − {reportMoney(reconciliation.bond.applied)} applied to rent − {reportMoney(reconciliation.bond.retained)} retained = {reportMoney(reconciliation.bond.closing)} closing.</p>}
    </>}
  </details>;
}

function ComparisonBar({ label, amount, max, isCost = false }) {
  return <div><div className="report-comparison-number"><span>{label}</span><strong>{reportMoney(amount)}</strong></div>
    <span className="report-track" aria-hidden="true">
      {amount > 0 && <span className={isCost ? 'report-bar cost' : 'report-bar'} style={{ width: amount / max * 100 + '%' }} />}
    </span>
  </div>;
}

function PropertyBreakdown({ report, forecast }) {
  const rows = report.rows.map(row => ({row, ...propertyComparison(row, forecast)}));
  const comparable = rows.filter(({row}) => forecast || row.range.start <= report.closingDate);
  const max = Math.max(1, ...comparable.flatMap(({income,cost}) => [income,cost]));
  return <section aria-label="Property breakdown" className="report-breakdown">
    <h3>By property</h3>
    {cycleMode(report.mode) && <p className="muted">Each house has its own rent cycle. Dates appear on each card.{report.mode === 'lastFortnight' && ' The previous cycle is the 14 days before its next due date.'}</p>}
    {comparable.length > 0 && <p className="muted">Bars use the same scale across properties and show positive amounts. Income due includes rent and other charges, not bank deposits.</p>}
    {rows.length === 0 && <p className="card">No properties to show.</p>}
    <div className="report-property-grid">
      {rows.map(({row:r,income,cost,result}) => <article className="card report-property" key={r.property.id}>
        <header><h4>{r.property.name}</h4><p className="muted">{reportDate(r.range.start)} to {reportDate(r.range.end)}</p></header>
        {!forecast && r.range.start > report.closingDate ? <p>No actual activity in this future rent cycle.</p> : <>
          <div className="report-comparison">
            <ComparisonBar label={forecast ? 'Scheduled income' : 'Income due'} amount={income} max={max} />
            <ComparisonBar label={forecast ? 'Estimated operating costs' : 'Operating costs'} amount={cost} max={max} isCost />
          </div>
          <p className="report-house-result"><span>{forecast ? 'Projected result' : 'Operating result'}</span>
            <strong className={result < 0 ? 'report-negative' : undefined}>{reportMoney(result)}</strong></p>
          {!forecast && <p className="muted">Rent received: <strong>{reportMoney(r.rentReceived)}</strong></p>}
          <details className="report-details-inner">
            <summary>{forecast ? 'Rent and cost breakdown' : 'Rent and other charges'}</summary>
            <ReportNumbers compact items={forecast ? [
              ['Scheduled rent', r.forecastRent], ['Other scheduled charges', r.forecastOtherEarned],
              ['Landlord rent', r.landlord], ['Utilities provision', r.forecastUtilities], ['Other known costs', r.otherForecastCosts],
            ] : [['Rent earned', r.earnedRent], ['Other charges', r.otherEarned]]} />
          </details>
        </>}
      </article>)}
    </div>
    {(forecast ? report.forecastOverhead : report.overhead) !== 0 && <p className="muted">Whole-business overhead of {reportMoney(forecast ? report.forecastOverhead : report.overhead)} is included once in the portfolio total, not split across these cards.</p>}
  </section>;
}

function BalanceDetails({ report, today }) {
  const { bondActivity: b, totals: t } = report;
  return <>
    <section className="card report-panel" aria-label="Closing balances">
      <h3>Balances as at {reportDate(report.closingDate)}</h3>
      <ReportNumbers compact items={[
        ['Tenant arrears', t.arrears], ['Tenant credits', t.credit], ['Recorded bonds held', t.bondHeld],
      ]} />
      <p className="muted">One tenant’s credit does not clear another tenant’s arrears. Opening balances are not new income.</p>
      <details className="report-details-inner">
        <summary>Bond movements and unreimbursed spending</summary>
        <p>For this period: {reportMoney(b.received)} received, {reportMoney(b.refunded)} refunded, {reportMoney(b.retained)} retained and {reportMoney(b.appliedToRent)} applied to rent or charges.</p>
        <p>Bonds applied to rent reduce arrears and bonds held; they’re not new receipts. Refunds include only payments that were made.</p>
        <p>Unreimbursed personal spending through {reportDate(today)}: <strong>{reportMoney(report.unreimbursed)}</strong>.</p>
      </details>
    </section>
  </>;
}

export default function FinancialReports({ db, today, view, period, onPeriodChange }) {
  const forecast = view === 'forecast';
  const { report, reconciliation, error } = useMemo(() => {
    try {
      const report = createLedgerReport(db, { ...period, asOf: today });
      return { report, reconciliation: forecast ? null : reconcileReport(db, report) };
    } catch (problem) {
      return { error: problem.message };
    }
  }, [db, today, period, forecast]);
  const future = report && report.start > report.closingDate;

  return <div className="report-stack">
    <section className="card report-panel" aria-label="Report selection">
      <div className="report-view-heading">
        <div><h2>{forecast ? 'Rent and cost forecast' : 'Property finances'}</h2>
          <p className="muted">{forecast ? 'Projected rent and costs. This is not money received.' : 'Check recorded rent, operating costs and tenant balances.'}</p></div>
        {report && <button type="button" className="small report-export" onClick={() => forecast
          ? downloadReport(reportForecastRows(report), `sakan-forecast-${report.start}-${report.end}.csv`)
          : downloadReport(reportTransactionRows(report), `sakan-activity-${report.start}-${report.end}.csv`)}>
          {forecast ? 'Export forecast (CSV)' : 'Export recorded activity (CSV)'}</button>}
      </div>
      <PeriodControls today={today} period={period} onChange={onPeriodChange} />
      {error && <p role="alert" className="report-message report-alert">{error}</p>}
      {report && <p className="report-period-caption">
        {reportDate(report.start)} to {reportDate(report.end)}
        {!forecast && !future && report.closingDate !== report.end && <> · Recorded through {reportDate(report.closingDate)}</>}
      </p>}
    </section>
    {report && <>
      {!forecast && future
        ? <p role="status" className="card report-note">This period starts after {reportDate(report.closingDate)}. Choose an earlier period for recorded activity or open Forecast for expected rent and costs.</p>
        : <section className="report-overview" aria-label={forecast ? 'Forecast at a glance' : 'Portfolio at a glance'}>
          <ReportNumbers items={reportSummary(report, view)} />
        </section>}
      <ReportChecks report={report} reconciliation={reconciliation} />
      <PropertyBreakdown report={report} forecast={forecast} />
      {!forecast && <>
        <BalanceDetails report={report} today={today} />
        {!future && <details className="card report-details">
          <summary>How the operating result is calculated</summary>
          <p>Other charges: <strong>{reportMoney(report.totals.otherEarned)}</strong>. Operating costs include landlord rent that has fallen due, even when not yet paid. Bond movements and budget estimates are excluded.</p>
          <p>Recorded costs: <strong>{reportMoney(report.totals.recordedCost)}</strong>. Recorded rent less recorded costs: <strong>{reportMoney(report.totals.receiptsLessCosts)}</strong>. Costs may have been paid personally; this figure is not a bank balance.</p>
        </details>}
      </>}
      {forecast && <details className="card report-details"><summary>What the forecast includes</summary>
        <p>Projections are based on agreed rates and scheduled rent dates, including known stay dates or part-period agreements. The utilities provision uses whichever is higher: the period budget or known bills.</p>
        <ReportNumbers compact items={[
          ['Landlord rent', report.totals.landlord], ['Utilities provision', report.totals.forecastUtilities],
          ['Other known costs incl. overhead', L.money(report.totals.otherForecastCosts + report.forecastOverhead)],
        ]} />
      </details>}
    </>}
  </div>;
}
