import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth, LOGIN_PAGE } from '../auth.jsx';
import Logo from './Logo.jsx';
import Avatar from './Avatar.jsx';

const MENUS = {
  customer: [['/c/find', 'Find workers'], ['/c/jobs', 'My jobs'], ['/c/profile', 'Profile']],
  worker: [['/w/jobs', 'Jobs'], ['/w/wallet', 'Wallet and badges'], ['/w/profile', 'Profile']],
  workerPending: [['/w/onboarding', 'Get verified'], ['/w/profile', 'Profile']],
  admin: [['/a/verify', 'Verify workers'], ['/a/disputes', 'Disputes'], ['/a/appeals', 'Review appeals'],['/a/customers', 'Customers'], ['/a/overview', 'Overview'], ['/a/admins', 'Admins'], ['/a/account', 'My account']],
};

const ROLE_LABEL = { customer: 'Customer', worker: 'Worker', admin: 'Admin' };

export default function Layout() {
  const { me, logout } = useAuth();
  const nav = useNavigate();
  const menu = me.role === 'worker' && me.worker_status !== 'verified' ? MENUS.workerPending : MENUS[me.role];

  return (
    <>
      <header className="top">
        <div className="top-in">
          <div className="brand"><Logo /><span>HandyHub</span></div>
          <div className="who">
            <span className="who-name">
              {me.role !== 'admin' && <Avatar name={me.name} photo={me.photo} size={34} />}
              <span><b>{me.name}</b><span className="mut"> · {ROLE_LABEL[me.role]}{me.barangay ? ` · Brgy. ${me.barangay}` : ''}</span></span>
            </span>
            <button className="btn" onClick={async () => { const page = LOGIN_PAGE[me.role]; await logout(); nav(page); }}>Log out</button>
          </div>
        </div>
        <nav className="menu" aria-label="Main menu">
          {menu.map(([to, label]) => <NavLink key={to} to={to}>{label}</NavLink>)}
        </nav>
      </header>
      <main className="page"><Outlet /></main>
    </>
  );
}
