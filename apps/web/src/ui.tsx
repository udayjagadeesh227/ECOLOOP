import type { ReactNode } from 'react';
import { ArrowRight, Inbox, Recycle, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';

export function Brand() {
  return <Link className="brand" to="/" aria-label="EcoLoop home"><span className="brand-mark"><Recycle size={23} strokeWidth={2.15}/></span><span>Eco<span className="brand-loop">Loop</span></span></Link>;
}
export function Empty({ children }: { children?: ReactNode }) {
  return <div className="empty"><Inbox size={19} aria-hidden="true"/><span>{children ?? 'No records yet.'}</span></div>;
}
export function Badge({ status }: {status: string}) {
  return <span className={'badge badge-' + status.toLowerCase()}>{status.replaceAll('_',' ').toLowerCase()}</span>;
}
export function SectionLink({ section, children }: { section: string; children: ReactNode }) {
  return <Link className="text-link" to={{ search: new URLSearchParams({section}).toString() }}>{children}<ArrowRight size={15}/></Link>;
}
export function Metric({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: ReactNode }) {
  return <article className="metric"><span className="icon-tile"><Icon size={18}/></span><span>{label}</span><strong>{value}</strong></article>;
}
export function DataTable({caption, headings, rows}: {
  caption: string; headings: string[]; rows: {id: string; cells: ReactNode[]}[];
}) {
  return <div className="table-wrap"><table>
    <caption className="sr-only">{caption}</caption>
    <thead><tr>{headings.map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
    <tbody>{rows.map(row => <tr key={row.id}>
      <th scope="row">{row.cells[0]}</th>
      {row.cells.slice(1).map((cell, i) => <td key={headings[i+1]}>
        <span className="mobile-label" aria-hidden="true">{headings[i+1]}</span>
        <div>{cell}</div>
      </td>)}
    </tr>)}</tbody>
  </table></div>;
}
