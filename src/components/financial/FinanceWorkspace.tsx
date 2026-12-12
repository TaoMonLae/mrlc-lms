import { Link, Outlet, useLocation, useNavigate } from 'react-router';
import { usePermissions } from '../../lib/permissions';
import type { Permission } from '../../../shared/permissions';
import './finance.css';

type Destination = { to: string; title: string; permission: Permission };
const modules: Destination[] = [
  { to: '/financial', title: 'Overview', permission: 'view_financial_reports' },
  { to: '/fees', title: 'Fees', permission: 'manage_fees' },
  { to: '/fee-structures', title: 'Fee structures', permission: 'view_fee_structures' },
  { to: '/expenses', title: 'Expenses', permission: 'view_expenses' },
  { to: '/budgets', title: 'Budgets', permission: 'view_budgets' },
  { to: '/vendors', title: 'Vendors', permission: 'view_vendors' },
];
const resources: Destination[] = [
  { to: '/financial/reports/monthly', title: 'Monthly report', permission: 'view_financial_reports' },
  { to: '/financial/reports/income-expense', title: 'Income & expense', permission: 'view_financial_reports' },
  { to: '/financial/reports/budget-vs-actual', title: 'Budget variance', permission: 'view_financial_reports' },
  { to: '/financial/procedures', title: 'Finance guide', permission: 'view_financial_reports' },
  { to: '/donations', title: 'Donations', permission: 'view_donations' },
];

export default function FinanceWorkspace() {
  const { hasPermission } = usePermissions();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const visible = (link: Destination) => hasPermission(link.permission);
  const pages = modules.filter(visible);
  const extras = resources.filter(visible);
  const current = ['/fee-assignments', '/fee-discounts'].includes(pathname) ? '/fee-structures' : pathname;
  const active = [...extras, ...pages].find(({ to }) => current === to || current.startsWith(to + '/'))?.to;
  const options = (links: Destination[]) => links.map(link => <option key={link.to} value={link.to}>{link.title}</option>);

  return <div className="finance-workspace mx-auto w-full min-w-0 max-w-7xl">
    <nav aria-label="Finance workspace" className="mb-5 flex items-center gap-1 border-b border-border print:hidden">
      {pages.map(link => <Link key={link.to} to={link.to} aria-current={active === link.to ? 'page' : undefined}
        className="hidden border-b-2 border-transparent px-3 py-3 text-sm font-medium text-muted-foreground outline-offset-[-3px] hover:bg-muted hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:text-primary xl:block">
        {link.title}
      </Link>)}
      <select aria-label="Finance section" className="mb-2 h-10 w-full rounded-md border border-input bg-card px-3 text-sm font-medium xl:hidden"
        value={active ?? ''} onChange={event => navigate(event.target.value)}>
        <option value="" disabled>Finance</option>
        {options(pages)}
        {options(extras)}
      </select>
      {extras.length > 0 && <select aria-label="Reports and resources" className="ml-auto hidden h-9 rounded-md border border-input bg-card px-2 text-sm xl:block"
        value={extras.some(link => link.to === active) ? active : ''} onChange={event => navigate(event.target.value)}>
        <option value="" disabled>Reports &amp; more</option>
        {options(extras)}
      </select>}
    </nav>
    <Outlet />
  </div>;
}
