import { Navigate } from 'react-router-dom';
import { api, useLoad } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Loading, useToast } from '../../components/ui.jsx';
import JobCard from '../../components/JobCard.jsx';

export default function WorkerJobs() {
  const { me } = useAuth();
  const state = useLoad(() => api('/jobs'));
  const [toastNode, toast] = useToast();
  if (me.worker_status !== 'verified') return <Navigate to="/w/onboarding" replace />;

  return (
    <div className="stack-page">
      <h1>Jobs</h1>
      <Loading state={state}>{(d) => d.jobs.length
        ? d.jobs.map((j) => <JobCard key={j.id} job={j} role="worker" workerIsNew={d.workerIsNew} rules={d.rules} onChange={state.reload} toast={toast} />)
        : <div className="empty">No job requests yet. Customers in your area will find you in the worker list.</div>}
      </Loading>
      {toastNode}
    </div>
  );
}
