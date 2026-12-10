import { fyEndYear, thisFortnightRange, money } from '../../ledger.js';

const dateAu = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const currencyAu = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' });

export const reportDate = value => dateAu.format(new Date(value + 'T00:00:00Z'));
export const reportMoney = value => currencyAu.format(value);

export function defaultReportPeriod(today, view) {
  return {
    mode: view === 'forecast' ? 'upcomingFortnight' : 'month',
    fy: fyEndYear(today), month: today.slice(0, 7),
    start: thisFortnightRange(today).start, end: today,
  };
}

export function reportSummary(report, view) {
  const t = report.totals;
  if (view === 'forecast') return [
    ['Projected operating result', t.forecastNet, 'Scheduled income less estimated operating costs.', 'result'],
    ['Scheduled rent', t.forecastRent, 'Rent due in the full selected period.'],
    ['Estimated operating costs', money(t.landlord + t.forecastUtilities + t.otherForecastCosts + report.forecastOverhead), 'Landlord rent, utilities and known costs.'],
    ['Other scheduled charges', t.forecastOtherEarned, 'Charges other than rent.'],
  ];
  return [
    ['Operating result to date', t.operatingNet, 'Rent earned plus other charges, less operating costs.', 'result'],
    ['Rent received', t.rentReceived, 'Recorded rent payments only.'],
    ['Rent earned', t.earnedRent, 'Rent due through the reporting date.'],
    ['Operating costs', t.operatingCost, 'Includes scheduled landlord rent.'],
  ];
}

export function propertyComparison(row, forecast) {
  return forecast ? {
    income: money(row.forecastRent + row.forecastOtherEarned),
    cost: money(row.landlord + row.forecastUtilities + row.otherForecastCosts),
    result: row.forecastNet,
  } : {
    income: money(row.earnedRent + row.otherEarned),
    cost: row.operatingCost,
    result: row.operatingNet,
  };
}
