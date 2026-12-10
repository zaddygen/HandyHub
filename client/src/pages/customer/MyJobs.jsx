import { useEffect } from 'react';
import { api, useLoad } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Loading, useToast } from '../../components/ui.jsx';
import JobCard from '../../components/JobCard.jsx';
import StrikeBanner from './StrikeBanner.jsx';

export default function MyJobs() {
  const { refresh } = useAuth();
  const state = useLoad(() => api('/jobs'));
  const [toastNode, toast] = useToast();
  useEffect(() => { refresh(); }, [refresh]); // picks up new warnings or limits

  return (
    <div className="stack-page">
      <h1>My jobs</h1>
      <StrikeBanner />
      <Loading state={state}>{(d) => d.jobs.length
        ? d.jobs.map((j) => <JobCard key={j.id} job={j} role="customer" rules={d.rules} onChange={state.reload} toast={toast} />)
        : <div className="empty">No jobs yet. Find a worker to request your first repair.</div>}
      </Loading>
      {toastNode}
    </div>
  );
}
