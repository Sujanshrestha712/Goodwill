import { useEffect, useState } from 'react';
import api, { npr } from '../../api.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { QuickServiceIcon } from '../../components/Icons.jsx';

const blank = { name: '', category: '', priceType: 'fixed', priceNPR: '', priceMin: '', priceMax: '', unit: 'piece', image: '', active: true, quickService: false };

export default function AdminItems() {
  useDocumentTitle('Admin · Catalog');
  const [items, setItems] = useState([]);
  const [editing, setEditing] = useState(null); // null | 'new' | item.id
  const [form, setForm] = useState(blank);
  const [error, setError] = useState('');

  async function load() {
    setItems(await api.adminItems());
  }
  useEffect(() => { load(); }, []);

  function startNew() { setForm(blank); setEditing('new'); setError(''); }
  function startEdit(item) {
    setForm({
      ...blank,
      ...item,
      priceMin: item.priceMin ?? '',
      priceMax: item.priceMax ?? '',
    });
    setEditing(item.id);
    setError('');
  }
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function save() {
    setError('');
    try {
      if (!form.name || !form.category) return setError('Name and category are required.');
      if (form.priceType === 'range') {
        if (form.priceMin === '' || form.priceMax === '') return setError('Enter both a minimum and maximum price.');
        if (Number(form.priceMax) <= Number(form.priceMin)) return setError('Maximum price must be greater than minimum price.');
      } else if (form.priceNPR === '') {
        return setError('Price is required.');
      }
      if (editing === 'new') await api.createItem(form);
      else await api.updateItem(editing, form);
      setEditing(null);
      await load();
    } catch (e) {
      setError(e.message);
    }
  }

  async function del(id) {
    if (!confirm('Delete this item? This cannot be undone.')) return;
    await api.deleteItem(id);
    await load();
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-2xl font-extrabold">Catalog & Prices</h1>
          <p className="text-slate-500">Add, edit or remove service items. Prices in NPR.</p>
        </div>
        <button onClick={startNew} className="btn-primary">+ Add Item</button>
      </div>

      {editing && (
        <div className="card p-6 mb-5">
          <h2 className="font-bold mb-4">{editing === 'new' ? 'New Item' : 'Edit Item'}</h2>
          {error && <div className="text-red-500 text-sm mb-3">{error}</div>}
          <div className="grid sm:grid-cols-2 gap-4">
            <div><label htmlFor="item-name" className="label">Name</label><input id="item-name" className="input" value={form.name} onChange={set('name')} /></div>
            <div><label htmlFor="item-category" className="label">Category</label><input id="item-category" className="input" value={form.category} onChange={set('category')} placeholder="e.g. Formal Wear" /></div>
          </div>

          <div className="mt-4">
            <label className="label">Pricing</label>
            <div className="flex gap-2 mb-2">
              <label className={`flex-1 flex items-center justify-center gap-2 rounded-xl border-2 px-3 py-2 text-sm font-semibold cursor-pointer transition ${form.priceType !== 'range' ? 'border-brand-600 bg-brand-50' : 'border-slate-200 hover:border-slate-300'}`}>
                <input type="radio" name="priceType" checked={form.priceType !== 'range'} onChange={() => setForm((f) => ({ ...f, priceType: 'fixed' }))} className="accent-brand-700" />
                Fixed price
              </label>
              <label className={`flex-1 flex items-center justify-center gap-2 rounded-xl border-2 px-3 py-2 text-sm font-semibold cursor-pointer transition ${form.priceType === 'range' ? 'border-brand-600 bg-brand-50' : 'border-slate-200 hover:border-slate-300'}`}>
                <input type="radio" name="priceType" checked={form.priceType === 'range'} onChange={() => setForm((f) => ({ ...f, priceType: 'range' }))} className="accent-brand-700" />
                Range (priced at delivery)
              </label>
            </div>

            {form.priceType === 'range' ? (
              <div className="grid grid-cols-2 gap-4">
                <div><label htmlFor="item-price-min" className="label text-xs">Min price (NPR)</label><input id="item-price-min" type="number" className="input" value={form.priceMin} onChange={set('priceMin')} /></div>
                <div><label htmlFor="item-price-max" className="label text-xs">Max price (NPR)</label><input id="item-price-max" type="number" className="input" value={form.priceMax} onChange={set('priceMax')} /></div>
                <p className="col-span-2 text-xs text-slate-400 -mt-1">
                  Shown to customers as a range (e.g. "Rs. {form.priceMin || 'X'}–{form.priceMax || 'Y'}"). The real
                  price is set per-order once the item is actually handled — the customer pays that item in cash at delivery, once the real price is set.
                </p>
              </div>
            ) : (
              <input aria-label="Price (NPR)" type="number" className="input" value={form.priceNPR} onChange={set('priceNPR')} placeholder="Price (NPR)" />
            )}
          </div>

          <div className="mt-4"><label htmlFor="item-unit" className="label">Unit</label><input id="item-unit" className="input" value={form.unit} onChange={set('unit')} placeholder="piece / set / panel" /></div>
          <div className="mt-4"><label htmlFor="item-image" className="label">Image URL</label><input id="item-image" className="input" value={form.image} onChange={set('image')} placeholder="https://…" /></div>

          <label className="flex items-center gap-2 mt-3 text-sm">
            <input type="checkbox" checked={form.active !== false} onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))} className="accent-brand-700" />
            Active (visible to customers)
          </label>
          <label className="flex items-center gap-2 mt-2 text-sm">
            <input type="checkbox" checked={form.quickService === true} onChange={(e) => setForm((f) => ({ ...f, quickService: e.target.checked }))} className="accent-accent-500" />
            <QuickServiceIcon size={14} className="text-accent-500 fill-current" /> Quick Service eligible (24hr turnaround)
          </label>
          <div className="flex gap-2 mt-4">
            <button onClick={save} className="btn-primary">Save</button>
            <button onClick={() => setEditing(null)} className="btn-ghost">Cancel</button>
          </div>
        </div>
      )}

      <div className="card overflow-x-auto">
        <table className="w-full text-sm min-w-[600px]">
          <thead className="bg-brand-50 text-brand-700 text-left">
            <tr><th className="p-3">Item</th><th className="p-3">Category</th><th className="p-3">Price</th><th className="p-3">Status</th><th className="p-3 text-right">Actions</th></tr>
          </thead>
          <tbody className="divide-y">
            {items.map((i) => (
              <tr key={i.id} className="hover:bg-slate-50">
                <td className="p-3 flex items-center gap-3">
                  <img src={i.image} alt="" className="w-10 h-10 rounded-lg object-cover bg-slate-100" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
                  <span className="font-medium">{i.name}</span>
                  {i.quickService && <QuickServiceIcon size={14} className="text-accent-500 fill-current" aria-hidden={undefined} aria-label="Quick Service eligible" />}
                </td>
                <td className="p-3">{i.category}</td>
                <td className="p-3 font-semibold">
                  {i.priceType === 'range' ? (
                    <span>{npr(i.priceMin)}–{npr(i.priceMax)}</span>
                  ) : (
                    npr(i.priceNPR)
                  )}
                  <span className="text-xs text-slate-400">/{i.unit}</span>
                </td>
                <td className="p-3">{i.active !== false ? <span className="badge bg-green-100 text-green-700">Active</span> : <span className="badge bg-slate-100 text-slate-500">Hidden</span>}</td>
                <td className="p-3 text-right space-x-2">
                  <button onClick={() => startEdit(i)} className="text-brand-600 hover:underline">Edit</button>
                  <button onClick={() => del(i.id)} className="text-red-500 hover:underline">Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
