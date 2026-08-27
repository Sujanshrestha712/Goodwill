import { useEffect, useState } from 'react';
import api from '../../api.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';

export default function AdminInquiries() {
  useDocumentTitle('Admin · Inquiries');
  const [inquiries, setInquiries] = useState([]);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      setInquiries(await api.adminInquiries());
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, []);

  async function toggleRead(inq) {
    const updated = await api.setInquiryRead(inq.id, !inq.read);
    setInquiries((prev) => prev.map((i) => (i.id === inq.id ? updated : i)));
  }

  const unreadCount = inquiries.filter((i) => !i.read).length;

  return (
    <div>
      <h1 className="text-2xl font-extrabold mb-1">Inquiries</h1>
      <p className="text-slate-500 mb-5">
        Messages from the website's Contact form.{' '}
        {unreadCount > 0 && <span className="badge bg-accent-100 text-accent-700 ml-1">{unreadCount} unread</span>}
      </p>

      {loading ? (
        <div className="text-slate-400 py-10 text-center">Loading inquiries…</div>
      ) : inquiries.length === 0 ? (
        <div className="card p-10 text-center text-slate-400">No inquiries yet.</div>
      ) : (
        <div className="space-y-3">
          {inquiries.map((inq) => (
            <div key={inq.id} className={`card p-5 ${!inq.read ? 'border-accent-300 ring-1 ring-accent-100' : ''}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-800">{inq.name}</span>
                    {!inq.read && <span className="badge bg-accent-100 text-accent-700">New</span>}
                  </div>
                  <a href={`tel:${inq.phone}`} className="text-sm text-brand-700 hover:underline">{inq.phone}</a>
                  <div className="text-xs text-slate-400 mt-0.5">{new Date(inq.createdAt).toLocaleString()}</div>
                </div>
                <button onClick={() => toggleRead(inq)} className="text-xs text-slate-500 hover:text-brand-700">
                  Mark as {inq.read ? 'unread' : 'read'}
                </button>
              </div>
              <p className="mt-3 text-sm text-slate-700 whitespace-pre-wrap">{inq.message}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
