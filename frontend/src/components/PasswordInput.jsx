import { useState } from 'react';

// Password field with a show/hide toggle (hidden by default) so a typo is
// easier to catch before submitting. The extra data-*ignore attributes ask
// password managers not to inject their own icon in the same corner as ours
// (the exact "icon overlaps what you typed" problem seen on the phone field).
export default function PasswordInput({ value, onChange, className = '', placeholder, ...rest }) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <input
        type={visible ? 'text' : 'password'}
        className={`input pr-11 ${className}`}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        data-1p-ignore="true"
        data-lpignore="true"
        data-bwignore="true"
        {...rest}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        tabIndex={-1}
        aria-label={visible ? 'Hide password' : 'Show password'}
        className="absolute right-0 top-0 h-full w-11 grid place-items-center text-slate-400 hover:text-slate-600"
      >
        {visible ? (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M2 12A10 6 0 0 1 22 12A10 6 0 0 1 2 12Z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        ) : (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M2 12A10 6 0 0 1 22 12A10 6 0 0 1 2 12Z" />
            <circle cx="12" cy="12" r="3" />
            <line x1="3" y1="3" x2="21" y2="21" />
          </svg>
        )}
      </button>
    </div>
  );
}
