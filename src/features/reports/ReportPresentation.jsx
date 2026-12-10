import { csvRows } from './finance-utils.js';
import { reportMoney } from './report-display.js';

export function downloadReport(rows, filename) {
  const url = URL.createObjectURL(new Blob([csvRows(rows)], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ReportNumbers({ items, compact = false }) {
  return <dl className={compact ? 'report-numbers compact' : 'report-numbers'}>
    {items.map(([label, value, note, kind]) => <div key={label} className={kind === 'result' ? 'report-main-number' : undefined}>
      <dt>{label}</dt>
      <dd className={value < 0 ? 'report-negative' : undefined}>{reportMoney(value)}</dd>
      {note && <dd className="report-number-note">{note}</dd>}
    </div>)}
  </dl>;
}

export function ReportTable({ title, columns, rows }) {
  return <div className="report-table-scroll" role="region" aria-label={title} tabIndex={0}>
    <table aria-label={title}><thead><tr>{columns.map(column => <th scope="col" key={column}>{column}</th>)}</tr></thead>
    <tbody>{rows.map(([key, label, ...values]) => <tr key={key}><th scope="row">{label}</th>
      {values.map((value, i) => <td key={columns[i + 1]}>{value}</td>)}
    </tr>)}</tbody></table>
  </div>;
}
