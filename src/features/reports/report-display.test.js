import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultReportPeriod, propertyComparison, reportDate, reportSummary } from './report-display.js';

test('property reports start in the current month, forecasts in the upcoming rent cycle', () => {
  const today = '2026-12-10';
  assert.deepEqual(
    [defaultReportPeriod(today,'property').mode, defaultReportPeriod(today,'forecast').mode],
    ['month','upcomingFortnight'],
  );
  assert.equal(defaultReportPeriod(today,'property').month,'2026-12');
  assert.equal(defaultReportPeriod(today,'property').fy,2027);
  assert.match(reportDate('2026-07-01'), /^1 Jul(?:y)? 2026$/);
});

test('forecast figures never replace recorded payments or actual operating metrics', () => {
  const report = { forecastOverhead: 8, totals: {
    operatingNet: 42, rentReceived: 70, earnedRent: 90, operatingCost: 48,
    forecastNet: 120, forecastRent: 300, forecastOtherEarned: 20, landlord: 160,
    forecastUtilities: 24, otherForecastCosts: 8,
  } };
  assert.deepEqual(reportSummary(report,'property').map(([,value]) => value),[42,70,90,48]);
  assert.deepEqual(reportSummary(report,'forecast').map(([,value]) => value),[120,300,200,20]);
});

test('property comparisons use rent due and other charges, not receipts or portfolio overhead', () => {
  const row = {earnedRent:100,otherEarned:15,rentReceived:0,operatingCost:125,operatingNet:-10,
    forecastRent:280,forecastOtherEarned:10,landlord:180,forecastUtilities:25,otherForecastCosts:35,forecastNet:50};
  assert.deepEqual(propertyComparison(row,false),{income:115,cost:125,result:-10});
  assert.deepEqual(propertyComparison(row,true),{income:290,cost:240,result:50});
});
