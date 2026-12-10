// Keep the familiar primary tabs visible on narrow screens; all other routes remain one menu tap away.
export const LEDGER_NAV=Object.freeze([
  ['today','Home'],['rooms','Rooms'],['cleaning','Cleaning'],['reservations','Reservations'],
  ['expenses','Expenses'],['reports','Reports'],['enquiries','Enquiries'],['communications','Emails'],
  ['reviews','Reviews'],['website-photos','Website photos'],['activity','Activity']
].map(Object.freeze));
export function ledgerNavPath(tab) {
  return tab==='today'?'/home':tab==='rent'?'/reports?view=transactions':`/${tab}`;
}
export const REPORT_VIEWS=Object.freeze([
  ['property','Property finances','/reports'],
  ['forecast','Forecast','/reports?view=forecast'],
  ['admins','Admin collections','/reports?view=admins'],
  ['transactions','Transactions','/reports?view=transactions'],
  ['statements','Tenant statements','/reports?view=statements'],
].map(Object.freeze));

export function reportView(search='') {
  const view=new URLSearchParams(search).get('view');
  return REPORT_VIEWS.some(([key])=>key===view) ? view : 'property';
}

export function ledgerTabTarget(key, index, amount) {
  if (amount <= 0) return null;
  if (key === 'Home') return 0;
  if (key === 'End') return amount-1;
  if (key === 'ArrowLeft') return (index+amount-1)%amount;
  if (key === 'ArrowRight') return (index+1)%amount;
  return null;
}
