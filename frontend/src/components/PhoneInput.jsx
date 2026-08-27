import { forwardRef } from 'react';

// Nepal-only phone input: a fixed "+977" badge next to a plain digits-only
// box. Previously the country code lived inside the same free-text field the
// customer typed into, so a perfectly valid number like "+977 9849249494"
// (with the space many people naturally type) silently failed the backend's
// strict "+977XXXXXXXXXX" check. Splitting the boxes makes that mistake
// impossible — the customer only ever types their raw 10-digit number.
//
// onChange fires with a { target: { value } } shape like a normal input
// event (value = "+977" + digits, no space), so it drops straight into the
// existing set('phone')-style handlers used across the app unchanged.
const PhoneInput = forwardRef(function PhoneInput(
  { value, onChange, className = '', placeholder = '98XXXXXXXX', ...rest },
  ref
) {
  const local = String(value || '').replace(/^\+977/, '').replace(/\D/g, '').slice(0, 10);

  function handleChange(e) {
    const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
    onChange({ target: { value: '+977' + digits } });
  }

  return (
    <div className="flex gap-2">
      <div className="input w-20 shrink-0 grid place-items-center font-semibold text-slate-600 bg-slate-50 select-none">
        +977
      </div>
      <input
        ref={ref}
        type="tel"
        inputMode="numeric"
        autoComplete="tel-national"
        className={`input flex-1 pr-10${className}`}
        value={local}
        onChange={handleChange}
        placeholder={placeholder}
        {...rest}
      />
    </div>
  );
});

export default PhoneInput;
