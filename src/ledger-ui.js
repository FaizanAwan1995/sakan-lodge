// Keep the familiar primary tabs visible on narrow screens; all other routes remain one menu tap away.
export const LEDGER_NAV=Object.freeze([
  ['today','Home'],['rooms','Rooms'],['cleaning','Cleaning'],['reservations','Reservations'],
  ['expenses','Expenses'],['reports','Reports'],['enquiries','Enquiries'],['communications','Emails'],
  ['reviews','Reviews'],['website-photos','Website photos'],['activity','Activity']
].map(Object.freeze));
export function ledgerNavPath(tab) {
  return tab==='today'?'/home':tab==='rent'?'/reports?view=transactions':`/${tab}`;
}
export function reportView(search='') {
  const view=new URLSearchParams(search).get('view');
  return view==='admins'||view==='transactions'?view:'property';
}
