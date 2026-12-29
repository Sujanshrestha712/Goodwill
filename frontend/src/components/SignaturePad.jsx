import { useRef, useState } from 'react';
import { CheckIcon } from './Icons.jsx';

// Plain canvas + Pointer Events (covers mouse, touch and stylus uniformly,
// no extra dependency needed) — draws in a fixed internal resolution and
// scales pointer coordinates to match however CSS ends up sizing the canvas.
const CANVAS_W = 500;
const CANVAS_H = 180;

export default function SignaturePad({ onChange, className = '' }) {
  const canvasRef = useRef(null);
  const drawing = useRef(false);
  const [hasSignature, setHasSignature] = useState(false);

  function pointFromEvent(e) {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (canvas.width / rect.width),
      y: (e.clientY - rect.top) * (canvas.height / rect.height),
    };
  }

  function start(e) {
    e.preventDefault();
    drawing.current = true;
    const canvas = canvasRef.current;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext('2d');
    const { x, y } = pointFromEvent(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
  }

  function move(e) {
    if (!drawing.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const { x, y } = pointFromEvent(e);
    ctx.strokeStyle = '#1b2f6e';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineTo(x, y);
    ctx.stroke();
    if (!hasSignature) setHasSignature(true);
  }

  function end() {
    if (!drawing.current) return;
    drawing.current = false;
    onChange?.(canvasRef.current.toDataURL('image/png'));
  }

  function clear() {
    const canvas = canvasRef.current;
    canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    setHasSignature(false);
    onChange?.(null);
  }

  return (
    <div className={className}>
      <canvas
        ref={canvasRef}
        width={CANVAS_W}
        height={CANVAS_H}
        className="w-full h-40 bg-white rounded-xl border-2 border-dashed border-slate-300 touch-none cursor-crosshair"
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerLeave={end}
      />
      <div className="flex items-center justify-between mt-1.5">
        <span className="text-xs text-slate-400">{hasSignature ? <span className="inline-flex items-center gap-1 text-green-600"><CheckIcon size={12} /> Signed</span> : 'Customer signs above'}</span>
        <button type="button" onClick={clear} className="text-xs text-slate-400 hover:text-red-500">Clear</button>
      </div>
    </div>
  );
}
