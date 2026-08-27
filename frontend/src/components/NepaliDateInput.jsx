import { forwardRef, useMemo } from 'react';
import { NepaliDatePicker } from 'nepali-datepicker-reactjs';
import { ADToBS, BSToAD } from 'bikram-sambat-js';
import 'nepali-datepicker-reactjs/dist/index.css';

// Drop-in replacement for <input type="date"> — same value/onChange contract
// (AD "YYYY-MM-DD" string in, synthetic change event out, exactly like a
// native date input) so every consumer (form state, min-date hint text,
// backend submission) keeps working unchanged. Only the calendar UI itself
// is Nepali/Bikram Sambat; everything is still stored/compared in AD.
// forwardRef targets the outer wrapper (the underlying picker doesn't forward
// refs itself) — enough for existing scroll-to-error-field code, which only
// needs scrollIntoView, not real focus.
const NepaliDateInput = forwardRef(function NepaliDateInput({ value, onChange, disabled, className = '', placeholder }, ref) {
  const bsValue = useMemo(() => {
    if (!value) return '';
    try {
      return ADToBS(value);
    } catch {
      return '';
    }
  }, [value]);

  function handleChange(bsDate) {
    if (!bsDate) return;
    try {
      onChange?.({ target: { value: BSToAD(bsDate) } });
    } catch {
      // Outside bikram-sambat-js's supported BS 1970-2100 range — not a
      // realistic case for a near-term pickup/delivery date, ignore.
    }
  }

  if (disabled) {
    return (
      <div ref={ref}>
        <input type="text" className={className} value="" disabled readOnly placeholder={placeholder} />
      </div>
    );
  }

  return (
    <div ref={ref}>
      <NepaliDatePicker
        inputClassName={className}
        value={bsValue}
        onChange={handleChange}
        options={{ calenderLocale: 'ne', valueLocale: 'en' }}
      />
    </div>
  );
});

export default NepaliDateInput;
