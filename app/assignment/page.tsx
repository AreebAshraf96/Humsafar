'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';

type ServiceRequest = {
  id: number;
  requester: string;
  category: string;
  description: string;
  status: 'Pending' | 'In Progress' | 'Completed';
  created_at: string;
};

const statusOptions: ServiceRequest['status'][] = ['Pending', 'In Progress', 'Completed'];

export default function AssignmentPage() {
  const [requests, setRequests] = useState<ServiceRequest[]>([]);
  const [requester, setRequester] = useState('');
  const [category, setCategory] = useState('Ride assistance');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadRequests = useCallback(async () => {
    try {
      const response = await fetch('/api/assignment/requests', { cache: 'no-store' });
      const data = await response.json() as { requests?: ServiceRequest[]; error?: string };
      if (!response.ok) throw new Error(data.error || 'Could not load requests.');
      setRequests(data.requests || []);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load requests.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadRequests(); }, [loadRequests]);

  async function submitRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/assignment/requests', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requester, category, description }),
      });
      const data = await response.json() as { request: ServiceRequest; error?: string };
      if (!response.ok) throw new Error(data.error || 'Could not submit the request.');
      setDescription('');
      setNotice(`Request #${data.request.id} submitted with Pending status.`);
      await loadRequests();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not submit the request.');
    } finally {
      setBusy(false);
    }
  }

  async function changeStatus(request: ServiceRequest, status: ServiceRequest['status']) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/assignment/requests', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: request.id, status }),
      });
      const data = await response.json() as { request: ServiceRequest; error?: string };
      if (!response.ok) throw new Error(data.error || 'Could not update the request.');
      setNotice(`Request #${request.id} updated to ${status}.`);
      await loadRequests();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update the request.');
    } finally {
      setBusy(false);
    }
  }

  return <main className="container" style={{ maxWidth: 900, padding: '48px 20px' }}>
    <a href="/" className="subtle">← Humsafar home</a>
    <header style={{ margin: '24px 0' }}>
      <p className="eyebrow">HUMSAFAR · DOCKER COURSEWORK DEMO</p>
      <h1>Ride assistance requests</h1>
      <p className="muted">Submit a request, view the request list, and update its status. This isolated demo stores sample records in a SQLite database on a Docker named volume.</p>
    </header>

    <div className="banner" role="note"><strong>Coursework demo</strong><p>Use sample details only. These records are local demo data and are not sent to Humsafar accounts or Supabase.</p></div>
    {error && <p className="banner error" role="alert">{error}</p>}
    {notice && <p className="banner" role="status">{notice}</p>}

    <section className="formcard" style={{ padding: 24, margin: '20px 0' }}>
      <h2>Submit a request</h2>
      <form onSubmit={submitRequest} className="detailstack">
        <label className="field">Your name
          <input value={requester} onChange={e => setRequester(e.target.value)} maxLength={80} required placeholder="Demo passenger" />
        </label>
        <label className="field">Request type
          <select value={category} onChange={e => setCategory(e.target.value)}>
            <option>Ride assistance</option>
            <option>Pickup change</option>
            <option>Accessibility support</option>
            <option>Other</option>
          </select>
        </label>
        <label className="field">Request details
          <textarea value={description} onChange={e => setDescription(e.target.value)} maxLength={1000} required rows={3} placeholder="Describe the ride assistance you need." />
        </label>
        <button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Submit request'}</button>
      </form>
    </section>

    <section style={{ marginTop: 32 }}>
      <div className="actions" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <h2>Submitted requests</h2>
        <button className="outline" onClick={() => void loadRequests()} disabled={busy}>Refresh list</button>
      </div>
      {loading ? <p className="muted">Loading requests…</p> : requests.length === 0 ? <p className="muted">No requests yet. Submit a sample request above.</p> :
        <div className="detailstack">{requests.map(request => <article className="formcard" key={request.id} style={{ padding: 20 }}>
          <div className="actions" style={{ justifyContent: 'space-between', alignItems: 'start' }}>
            <div><h3>Request #{request.id}: {request.category}</h3><p className="muted">Submitted by {request.requester} · {new Date(request.created_at).toLocaleString()}</p></div>
            <strong className="status">{request.status}</strong>
          </div>
          <p>{request.description}</p>
          <label className="field" style={{ maxWidth: 260 }}>Update status
            <select value={request.status} disabled={busy} onChange={e => void changeStatus(request, e.target.value as ServiceRequest['status'])}>
              {statusOptions.map(status => <option key={status}>{status}</option>)}
            </select>
          </label>
        </article>)}</div>}
    </section>
  </main>;
}
