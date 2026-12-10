import { useAuth } from '../../auth.jsx';
import { useToast } from '../../components/ui.jsx';
import ChangePassword from '../../components/ChangePassword.jsx';

// Admins: your account and password.
export default function Account() {
  const { me } = useAuth();
  const [toastNode, toast] = useToast();
  return (
    <div className="stack-page narrow">
      <h1>My account</h1>
      <div className="card">
        <div><b>{me.name}</b></div>
        <div className="mut sm">{me.email} · Admin</div>
      </div>
      <ChangePassword toast={toast} />
      {toastNode}
    </div>
  );
}
