import { useEffect, useRef, useState } from 'react';

export default function Range({ value, max, step, onCommit, disabled, label, formatValue }) {
  const [draft, setDraft] = useState(null);
  const pointer = useRef(false);
  const timer = useRef();
  const revision = useRef(0);
  const current = Math.max(0, Math.min(draft ?? value, max));

  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (disabled) {
      clearTimeout(timer.current);
      pointer.current = false;
      setDraft(null);
    }
  }, [disabled]);

  async function commit(valueToCommit) {
    const attempt = ++revision.current;
    try {
      await onCommit(valueToCommit);
    } finally {
      if (revision.current === attempt) setDraft(null);
    }
  }

  return <input
    className="range"
    type="range"
    aria-label={label}
    aria-valuetext={formatValue(current)}
    min="0"
    max={max}
    step={step}
    value={current}
    disabled={disabled}
    style={{ '--fill': (max ? current / max * 100 : 0) + '%' }}
    onPointerDown={() => {
      clearTimeout(timer.current);
      revision.current++;
      pointer.current = true;
    }}
    onChange={({ currentTarget }) => {
      const next = currentTarget.valueAsNumber;
      revision.current++;
      setDraft(next);
      if (!pointer.current) {
        clearTimeout(timer.current);
        timer.current = setTimeout(() => commit(next), 180);
      }
    }}
    onPointerUp={({ currentTarget }) => {
      if (!pointer.current) return;
      pointer.current = false;
      const next = currentTarget.valueAsNumber;
      setDraft(next);
      commit(next);
    }}
    onPointerCancel={() => {
      pointer.current = false;
      setDraft(null);
    }}
    onBlur={() => {
      if (pointer.current) {
        pointer.current = false;
        setDraft(null);
      }
    }}
  />;
}
