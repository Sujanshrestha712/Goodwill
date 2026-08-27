// Shared –/qty/+ control — was previously copy-pasted between Services.jsx
// (cart quantity, pre-add) and Cart.jsx (in-cart quantity). Clamping rules
// differ between the two callers (a fresh selector vs. an existing cart
// line), so this only renders the control and leaves min/max policy to
// whatever onDecrement/onIncrement each caller passes in.
export default function QtyStepper({ qty, onDecrement, onIncrement, className = '' }) {
  return (
    <div className={`flex items-center rounded-full border border-slate-200 ${className}`}>
      <button type="button" onClick={onDecrement} aria-label="Decrease quantity" className="w-8 h-8 grid place-items-center text-slate-600 hover:text-brand-700">–</button>
      <span className="w-8 text-center font-semibold text-sm">{qty}</span>
      <button type="button" onClick={onIncrement} aria-label="Increase quantity" className="w-8 h-8 grid place-items-center text-slate-600 hover:text-brand-700">+</button>
    </div>
  );
}
