import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { BusinessDeal, ClientCommunication, ClientRecord, WorkIncomeState } from '../../types/work';

interface ClientsBusinessViewProps {
  state: WorkIncomeState;
  onUpdate: (patch: Partial<WorkIncomeState>) => Promise<void>;
}

export function ClientsBusinessView({ state, onUpdate }: ClientsBusinessViewProps) {
  const [tab, setTab] = useState<'clients' | 'deals' | 'comms'>('clients');

  // Client form
  const [cName, setCName] = useState('');
  const [cCompany, setCCompany] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cStatus, setCStatus] = useState<ClientRecord['status']>('lead');

  // Deal / invoice / proposal / support / maintenance form
  const [dKind, setDKind] = useState<BusinessDeal['kind']>('proposal');
  const [dClient, setDClient] = useState('');
  const [dTitle, setDTitle] = useState('');
  const [dAmount, setDAmount] = useState('');
  const [dDue, setDDue] = useState('');

  // Communication form
  const [cmClient, setCmClient] = useState('');
  const [cmChannel, setCmChannel] = useState<ClientCommunication['channel']>('email');
  const [cmSummary, setCmSummary] = useState('');

  const addClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim()) return;
    const item: ClientRecord = {
      id: `cli-${Date.now()}`,
      name: cName.trim(),
      company: cCompany.trim(),
      email: cEmail.trim(),
      phone: cPhone.trim(),
      status: cStatus,
      notes: '',
      createdAt: new Date().toISOString(),
    };
    await onUpdate({ clients: [item, ...state.clients] });
    setCName('');
    setCCompany('');
    setCEmail('');
    setCPhone('');
  };

  const addDeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dTitle.trim()) return;
    const item: BusinessDeal = {
      id: `deal-${Date.now()}`,
      clientName: dClient.trim() || 'Client',
      kind: dKind,
      title: dTitle.trim(),
      amount: Math.max(0, Number(dAmount) || 0),
      currency: state.currency,
      status: dKind === 'invoice' ? 'pending' : 'open',
      dueDate: dDue,
      notes: '',
      createdAt: new Date().toISOString(),
    };
    await onUpdate({ deals: [item, ...state.deals] });
    setDClient('');
    setDTitle('');
    setDAmount('');
    setDDue('');
  };

  const addComm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cmSummary.trim()) return;
    const item: ClientCommunication = {
      id: `comm-${Date.now()}`,
      clientName: cmClient.trim() || 'Client',
      channel: cmChannel,
      summary: cmSummary.trim(),
      date: new Date().toISOString().slice(0, 10),
    };
    await onUpdate({ communications: [item, ...state.communications] });
    setCmClient('');
    setCmSummary('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-[#1E2736]">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Clients &amp; Business Management
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Track real clients, leads, proposals, invoices, payment statuses, deadlines, support requests, maintenance contracts, and communication history.
          </p>
        </div>
        <div className="flex items-center rounded-md bg-slate-100 p-0.5 text-xs dark:bg-[#171D28]">
          {(
            [
              ['clients', `Clients (${state.clients.length})`],
              ['deals', `Proposals & Invoices (${state.deals.length})`],
              ['comms', `History (${state.communications.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded px-3 py-1 font-medium whitespace-nowrap ${
                tab === id ? 'bg-white text-slate-900 shadow-xs dark:bg-[#243044] dark:text-white' : 'text-slate-500'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'clients' && (
        <div className="space-y-4">
          <form onSubmit={addClient} className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-6 dark:border-[#1E2736] dark:bg-[#11161F]">
            <input required value={cName} onChange={(e) => setCName(e.target.value)} placeholder="Contact name" className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100" />
            <input value={cCompany} onChange={(e) => setCCompany(e.target.value)} placeholder="Company / Org" className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100" />
            <input type="email" value={cEmail} onChange={(e) => setCEmail(e.target.value)} placeholder="Email" className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100" />
            <input value={cPhone} onChange={(e) => setCPhone(e.target.value)} placeholder="Phone" className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100" />
            <select value={cStatus} onChange={(e) => setCStatus(e.target.value as ClientRecord['status'])} className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100">
              <option value="lead">Lead</option>
              <option value="active">Active</option>
              <option value="past">Past</option>
            </select>
            <button type="submit" className="inline-flex items-center justify-center gap-1 rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700">
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          </form>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-[#1E2736] dark:bg-[#11161F]">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-medium text-slate-500 dark:border-[#1E2736]">
                  <th className="px-3 py-2.5">Name</th>
                  <th className="px-3 py-2.5">Company</th>
                  <th className="px-3 py-2.5">Email</th>
                  <th className="px-3 py-2.5">Phone</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1A2230]">
                {state.clients.length === 0 ? (
                  <tr><td colSpan={6} className="px-3 py-8 text-center text-slate-500">No clients recorded yet.</td></tr>
                ) : (
                  state.clients.map((c) => (
                    <tr key={c.id}>
                      <td className="px-3 py-2.5 font-medium text-slate-900 dark:text-slate-100">{c.name}</td>
                      <td className="px-3 py-2.5 text-slate-600 dark:text-slate-400">{c.company || '—'}</td>
                      <td className="px-3 py-2.5 text-slate-600 dark:text-slate-400">{c.email || '—'}</td>
                      <td className="px-3 py-2.5 font-mono text-slate-600 dark:text-slate-400">{c.phone || '—'}</td>
                      <td className="px-3 py-2.5 capitalize text-slate-700 dark:text-slate-300">{c.status}</td>
                      <td className="px-3 py-2.5 text-right">
                        <button type="button" onClick={() => void onUpdate({ clients: state.clients.filter((x) => x.id !== c.id) })} className="text-slate-400 hover:text-rose-600" aria-label={`Delete ${c.name}`}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'deals' && (
        <div className="space-y-4">
          <form onSubmit={addDeal} className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-6 dark:border-[#1E2736] dark:bg-[#11161F]">
            <select value={dKind} onChange={(e) => setDKind(e.target.value as BusinessDeal['kind'])} className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100">
              <option value="lead">Lead / Opportunity</option>
              <option value="proposal">Proposal / Quote</option>
              <option value="invoice">Invoice</option>
              <option value="support">Support Request</option>
              <option value="maintenance">Maintenance Contract</option>
            </select>
            <input value={dClient} onChange={(e) => setDClient(e.target.value)} placeholder="Client name" className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100" />
            <input required value={dTitle} onChange={(e) => setDTitle(e.target.value)} placeholder="Title / Summary" className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100" />
            <input type="number" min="0" step="0.01" value={dAmount} onChange={(e) => setDAmount(e.target.value)} placeholder={`Amount (${state.currency})`} className="rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100" />
            <input type="date" value={dDue} onChange={(e) => setDDue(e.target.value)} className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100" />
            <button type="submit" className="inline-flex items-center justify-center gap-1 rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700">
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          </form>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-[#1E2736] dark:bg-[#11161F]">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-medium text-slate-500 dark:border-[#1E2736]">
                  <th className="px-3 py-2.5">Type</th>
                  <th className="px-3 py-2.5">Client</th>
                  <th className="px-3 py-2.5">Title</th>
                  <th className="px-3 py-2.5">Due</th>
                  <th className="px-3 py-2.5 text-right">Amount</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1A2230]">
                {state.deals.length === 0 ? (
                  <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-500">No leads, proposals, invoices, or support tickets yet.</td></tr>
                ) : (
                  state.deals.map((d) => (
                    <tr key={d.id}>
                      <td className="px-3 py-2.5 capitalize text-slate-600 dark:text-slate-400">{d.kind}</td>
                      <td className="px-3 py-2.5 text-slate-800 dark:text-slate-200">{d.clientName}</td>
                      <td className="px-3 py-2.5 font-medium text-slate-900 dark:text-slate-100">{d.title}</td>
                      <td className="px-3 py-2.5 font-mono text-slate-500">{d.dueDate || '—'}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">{d.currency} {d.amount.toFixed(2)}</td>
                      <td className="px-3 py-2.5">
                        <select
                          aria-label="Deal status"
                          value={d.status}
                          onChange={(e) =>
                            void onUpdate({
                              deals: state.deals.map((x) =>
                                x.id === d.id ? { ...x, status: e.target.value as BusinessDeal['status'] } : x
                              ),
                            })
                          }
                          className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] capitalize dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-200"
                        >
                          <option value="open">Open</option>
                          <option value="sent">Sent</option>
                          <option value="pending">Pending</option>
                          <option value="paid">Paid</option>
                          <option value="overdue">Overdue</option>
                          <option value="closed">Closed</option>
                        </select>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <button type="button" onClick={() => void onUpdate({ deals: state.deals.filter((x) => x.id !== d.id) })} className="text-slate-400 hover:text-rose-600" aria-label={`Delete ${d.title}`}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'comms' && (
        <div className="space-y-4">
          <form onSubmit={addComm} className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-12 dark:border-[#1E2736] dark:bg-[#11161F]">
            <input value={cmClient} onChange={(e) => setCmClient(e.target.value)} placeholder="Client name" className="sm:col-span-3 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100" />
            <select value={cmChannel} onChange={(e) => setCmChannel(e.target.value as ClientCommunication['channel'])} className="sm:col-span-2 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100">
              <option value="email">Email</option>
              <option value="call">Phone Call</option>
              <option value="chat">Chat</option>
              <option value="meeting">Meeting</option>
            </select>
            <input required value={cmSummary} onChange={(e) => setCmSummary(e.target.value)} placeholder="Summary of discussion or next step" className="sm:col-span-5 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100" />
            <button type="submit" className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700">
              <Plus className="h-3.5 w-3.5" /> Log Note
            </button>
          </form>
          {state.communications.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500 dark:border-[#242F42]">
              No communication notes logged yet.
            </div>
          ) : (
            <div className="space-y-2">
              {state.communications.map((cm) => (
                <div key={cm.id} className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3.5 text-xs dark:border-[#1E2736] dark:bg-[#11161F]">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {cm.clientName} <span className="font-normal text-slate-500">· {cm.channel} · {cm.date}</span>
                    </div>
                    <p className="mt-1 text-slate-600 dark:text-slate-400">{cm.summary}</p>
                  </div>
                  <button type="button" onClick={() => void onUpdate({ communications: state.communications.filter((x) => x.id !== cm.id) })} className="text-slate-400 hover:text-rose-600" aria-label="Delete communication note">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
