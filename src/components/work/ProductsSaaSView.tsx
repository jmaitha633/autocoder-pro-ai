import { useState } from 'react';
import { Code2, Plus, Trash2 } from 'lucide-react';
import { summarizeLedger } from '../../lib/incomeMath';
import type { DigitalProductItem, ProductFeedbackEntry, WorkIncomeState } from '../../types/work';

interface ProductsSaaSViewProps {
  state: WorkIncomeState;
  onUpdate: (patch: Partial<WorkIncomeState>) => Promise<void>;
  onCreateIdeProject: (payload: {
    name: string;
    description: string;
    stack: string;
    defaultLanguage: string;
    template: 'web' | 'python_api' | 'blank';
  }) => Promise<string | null>;
  onOpenIdeProject: (projectId: string) => void;
}

export function ProductsSaaSView({
  state,
  onUpdate,
  onCreateIdeProject,
  onOpenIdeProject,
}: ProductsSaaSViewProps) {
  const [name, setName] = useState('');
  const [type, setType] = useState<DigitalProductItem['type']>('website_template');
  const [price, setPrice] = useState('');
  const [billing, setBilling] = useState<DigitalProductItem['billing']>('one_time');
  const [description, setDescription] = useState('');
  const [maintenanceNotes, setMaintenanceNotes] = useState('');

  const [fbProductId, setFbProductId] = useState('');
  const [fbAuthor, setFbAuthor] = useState('');
  const [fbRating, setFbRating] = useState('5');
  const [fbComment, setFbComment] = useState('');

  const summary = summarizeLedger(state.ledger);
  const productIncome = summary.byCategory.find((c) => c.category === 'digital_products');
  const maintIncome = summary.byCategory.find((c) => c.category === 'maintenance');

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const item: DigitalProductItem = {
      id: `prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim(),
      type,
      price: Math.max(0, Number(price) || 0),
      billing,
      currency: state.currency,
      status: 'draft',
      description: description.trim(),
      maintenanceNotes: maintenanceNotes.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    await onUpdate({ products: [item, ...state.products] });
    setName('');
    setPrice('');
    setDescription('');
    setMaintenanceNotes('');
  };

  const handleCreateProductProject = async (prod: DigitalProductItem) => {
    const id = await onCreateIdeProject({
      name: prod.name.slice(0, 60),
      description: prod.description || `${prod.type} product`,
      stack: 'HTML · CSS · JavaScript',
      defaultLanguage: 'javascript',
      template: 'web',
    });
    if (id) {
      await onUpdate({
        products: state.products.map((p) => (p.id === prod.id ? { ...p, linkedProjectId: id } : p)),
      });
      onOpenIdeProject(id);
    }
  };

  const handleAddFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fbComment.trim() || !fbProductId) return;
    const fb: ProductFeedbackEntry = {
      id: `fb-${Date.now()}`,
      productId: fbProductId,
      author: fbAuthor.trim() || 'Customer',
      rating: Math.min(5, Math.max(1, Number(fbRating) || 5)),
      comment: fbComment.trim(),
      date: new Date().toISOString().slice(0, 10),
    };
    await onUpdate({ productFeedback: [fb, ...state.productFeedback] });
    setFbAuthor('');
    setFbComment('');
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-4 dark:border-[#1E2736]">
        <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Digital Products &amp; SaaS Centre
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Catalogue reusable templates, components, SaaS apps, and maintenance plans. Zero fake sales or subscribers are shown — figures derive strictly from your Income Ledger. Payment providers are not connected until API credentials are configured securely.
        </p>
      </div>

      {/* Real sales summary */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          ['Catalogue Items', `${state.products.length}`, 'Draft, ready & listed'],
          ['Product Revenue (Received)', `${state.currency} ${(productIncome?.received || 0).toFixed(2)}`, 'From actual ledger'],
          ['Maintenance (Received)', `${state.currency} ${(maintIncome?.received || 0).toFixed(2)}`, 'From actual ledger'],
          ['Logged Feedback', `${state.productFeedback.length}`, 'Real user notes'],
        ].map(([label, val, note]) => (
          <div key={label} className="rounded-lg border border-slate-200 bg-white p-4 dark:border-[#1E2736] dark:bg-[#11161F]">
            <div className="text-[11px] font-medium text-slate-500">{label}</div>
            <div className="mt-1.5 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">{val}</div>
            <div className="mt-1 text-[11px] text-slate-500">{note}</div>
          </div>
        ))}
      </div>

      {/* Add Product Form */}
      <form onSubmit={handleAddProduct} className="rounded-lg border border-slate-200 bg-white p-4 space-y-3 dark:border-[#1E2736] dark:bg-[#11161F]">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Add Digital Product or SaaS Plan</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Product name" className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100" />
          <select value={type} onChange={(e) => setType(e.target.value as DigitalProductItem['type'])} className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100">
            <option value="website_template">Website Template</option>
            <option value="software_template">Business Software Template</option>
            <option value="component">Reusable Component Pack</option>
            <option value="saas_app">SaaS Application</option>
            <option value="maintenance_plan">Maintenance Plan</option>
          </select>
          <input type="number" min="0" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} placeholder={`Price (${state.currency})`} className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100" />
          <select value={billing} onChange={(e) => setBilling(e.target.value as DigitalProductItem['billing'])} className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100">
            <option value="one_time">One-time</option>
            <option value="monthly">Monthly</option>
            <option value="yearly">Yearly</option>
          </select>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description & deliverables" className="sm:col-span-6 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100" />
          <input value={maintenanceNotes} onChange={(e) => setMaintenanceNotes(e.target.value)} placeholder="Support / maintenance terms (optional)" className="sm:col-span-4 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100" />
          <button type="submit" disabled={!name.trim()} className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50">
            <Plus className="h-3.5 w-3.5" /> Add Product
          </button>
        </div>
      </form>

      {/* Product Catalogue */}
      {state.products.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500 dark:border-[#242F42]">
          No digital products or SaaS plans catalogued yet. Add one above to organize pricing, documentation, and build its codebase inside JKcode AI.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {state.products.map((prod) => (
            <div key={prod.id} className="rounded-lg border border-slate-200 bg-white p-4 space-y-3 dark:border-[#1E2736] dark:bg-[#11161F]">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{prod.name}</h3>
                  <div className="mt-0.5 text-[11px] text-slate-500 capitalize">
                    {prod.type.replace(/_/g, ' ')} ·{' '}
                    <span className="font-mono tabular-nums">
                      {prod.currency} {prod.price.toFixed(2)}
                    </span>{' '}
                    / {prod.billing.replace('_', ' ')}
                  </div>
                </div>
                <select
                  aria-label="Product status"
                  value={prod.status}
                  onChange={(e) =>
                    void onUpdate({
                      products: state.products.map((p) =>
                        p.id === prod.id ? { ...p, status: e.target.value as DigitalProductItem['status'] } : p
                      ),
                    })
                  }
                  className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] capitalize dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-200"
                >
                  <option value="draft">Draft</option>
                  <option value="ready">Ready</option>
                  <option value="listed">Listed</option>
                </select>
              </div>
              {prod.description && <p className="text-xs text-slate-600 dark:text-slate-400">{prod.description}</p>}
              {prod.maintenanceNotes && (
                <p className="text-[11px] text-slate-500">Support: {prod.maintenanceNotes}</p>
              )}
              <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-[#1A2230]">
                {prod.linkedProjectId ? (
                  <button
                    type="button"
                    onClick={() => onOpenIdeProject(prod.linkedProjectId!)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                  >
                    <Code2 className="h-3.5 w-3.5" /> Open Codebase
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleCreateProductProject(prod)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                  >
                    <Code2 className="h-3.5 w-3.5" /> Create IDE Project
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void onUpdate({ products: state.products.filter((p) => p.id !== prod.id) })}
                  aria-label={`Delete ${prod.name}`}
                  className="text-slate-400 hover:text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Customer Feedback Log */}
      {state.products.length > 0 && (
        <div className="space-y-3 border-t border-slate-200 pt-6 dark:border-[#1E2736]">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Customer Feedback Log</h3>
          <form onSubmit={handleAddFeedback} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
            <select value={fbProductId} onChange={(e) => setFbProductId(e.target.value)} className="sm:col-span-3 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100">
              <option value="">Select product...</option>
              {state.products.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            <input value={fbAuthor} onChange={(e) => setFbAuthor(e.target.value)} placeholder="Customer name" className="sm:col-span-2 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100" />
            <select value={fbRating} onChange={(e) => setFbRating(e.target.value)} className="sm:col-span-2 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100">
              {[5, 4, 3, 2, 1].map((r) => (
                <option key={r} value={r}>{r} / 5</option>
              ))}
            </select>
            <input required value={fbComment} onChange={(e) => setFbComment(e.target.value)} placeholder="Feedback comment..." className="sm:col-span-4 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100" />
            <button type="submit" disabled={!fbProductId || !fbComment.trim()} className="sm:col-span-1 rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50">Log</button>
          </form>
          {state.productFeedback.map((fb) => {
            const pName = state.products.find((p) => p.id === fb.productId)?.name || 'Product';
            return (
              <div key={fb.id} className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3 text-xs dark:border-[#1E2736] dark:bg-[#11161F]">
                <div>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{fb.author}</span>{' '}
                  <span className="text-slate-500">· {pName} · {fb.rating}/5 · {fb.date}</span>
                  <p className="mt-1 text-slate-600 dark:text-slate-400">{fb.comment}</p>
                </div>
                <button type="button" onClick={() => void onUpdate({ productFeedback: state.productFeedback.filter((x) => x.id !== fb.id) })} className="text-slate-400 hover:text-rose-600" aria-label="Delete feedback">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
