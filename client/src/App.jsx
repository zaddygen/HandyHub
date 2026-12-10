import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth, HOME, LOGIN_PAGE } from './auth.jsx';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import AdminLogin from './pages/AdminLogin.jsx';
import Profile from './pages/Profile.jsx';
import { ForgotPassword, ResetPassword } from './pages/ForgotPassword.jsx';
import Admins from './pages/admin/Admins.jsx';
import Appeals from './pages/admin/Appeals.jsx';
import Account from './pages/admin/Account.jsx';
import Register from './pages/Register.jsx';
import FindWorkers from './pages/customer/FindWorkers.jsx';
import WorkerProfile from './pages/customer/WorkerProfile.jsx';
import MyJobs from './pages/customer/MyJobs.jsx';
import MockCheckout from './pages/customer/MockCheckout.jsx';
import PaymentSuccess from './pages/customer/PaymentSuccess.jsx';
import WorkerJobs from './pages/worker/WorkerJobs.jsx';
import Wallet from './pages/worker/Wallet.jsx';
import Onboarding from './pages/worker/Onboarding.jsx';
import Verify from './pages/admin/Verify.jsx';
import Disputes from './pages/admin/Disputes.jsx';
import Customers from './pages/admin/Customers.jsx';
import Overview from './pages/admin/Overview.jsx';

// Only lets in users with the right role; everyone else goes to their own home page.
function RoleGate({ role }) {
  const { me } = useAuth();
  if (me === undefined) return <div className="center mut">Loading…</div>;
  if (!me) return <Navigate to={LOGIN_PAGE[role]} replace />;
  if (me.role !== role) return <Navigate to={HOME[me.role]} replace />;
  return <Layout />;
}

function Home() {
  const { me } = useAuth();
  if (me === undefined) return <div className="center mut">Loading…</div>;
  return <Navigate to={me ? HOME[me.role] : '/login'} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/admin" element={<AdminLogin />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />

      <Route path="/c" element={<RoleGate role="customer" />}>
        <Route path="find" element={<FindWorkers />} />
        <Route path="workers/:id" element={<WorkerProfile />} />
        <Route path="jobs" element={<MyJobs />} />
        <Route path="pay/:id" element={<MockCheckout />} />
        <Route path="payment-success" element={<PaymentSuccess />} />
        <Route path="profile" element={<Profile />} />
      </Route>

      <Route path="/w" element={<RoleGate role="worker" />}>
        <Route path="jobs" element={<WorkerJobs />} />
        <Route path="wallet" element={<Wallet />} />
        <Route path="onboarding" element={<Onboarding />} />
        <Route path="profile" element={<Profile />} />
      </Route>

      <Route path="/a" element={<RoleGate role="admin" />}>
        <Route path="verify" element={<Verify />} />
        <Route path="disputes" element={<Disputes />} />
        <Route path="customers" element={<Customers />} />
        <Route path="overview" element={<Overview />} />
        <Route path="admins" element={<Admins />} />
        <Route path="appeals" element={<Appeals />} />
        <Route path="account" element={<Account />} />
      </Route>

      <Route path="*" element={<Home />} />
    </Routes>
  );
}
