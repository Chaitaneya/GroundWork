import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";

interface ComboBoxProps<T> {
  items: T[];
  getLabel: (item: T) => string;
  getKey: (item: T) => string | number;
  value: string;
  onChange: (text: string) => void;
  onSelect: (item: T) => void;
  onCreate: (name: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

/** Type to filter existing items, or type a name nothing matches and create
 *  it inline — the one interaction the Subject and Topic pickers share.
 *  With an empty `items` array (a brand-new subject with no topics yet) this
 *  degrades automatically to create-only mode; no special-casing needed by
 *  callers. */
export default function ComboBox<T>({
  items,
  getLabel,
  getKey,
  value,
  onChange,
  onSelect,
  onCreate,
  placeholder,
  disabled,
  className = "",
}: ComboBoxProps<T>) {
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const trimmed = value.trim();
  const filtered = useMemo(() => {
    if (!trimmed) return items;
    const needle = trimmed.toLowerCase();
    return items.filter((item) => getLabel(item).toLowerCase().includes(needle));
  }, [items, trimmed, getLabel]);

  // Only offer "create" when nothing already matches that exact name —
  // otherwise typing "Operating Sys" while "Operating Systems" exists would
  // hide the real option behind a pointless duplicate offer.
  const exactMatch = trimmed !== "" && items.some((item) => getLabel(item).toLowerCase() === trimmed.toLowerCase());
  const showCreate = trimmed !== "" && !exactMatch;

  const rowCount = filtered.length + (showCreate ? 1 : 0);

  function close() {
    setOpen(false);
    setHighlighted(0);
  }

  function commit(index: number) {
    if (index < filtered.length) {
      onSelect(filtered[index]);
    } else if (showCreate) {
      onCreate(trimmed);
    }
    close();
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      setOpen(true);
      return;
    }
    if (!open) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlighted((h) => Math.min(h + 1, Math.max(rowCount - 1, 0)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlighted((h) => Math.max(h - 1, 0));
    } else if (e.key === "Enter") {
      if (rowCount === 0) return;
      e.preventDefault();
      commit(highlighted);
    } else if (e.key === "Escape") {
      if (open) {
        e.preventDefault();
        e.stopPropagation(); // don't also close the parent dialog
        close();
      }
    }
  }

  return (
    <div
      ref={wrapRef}
      className={`relative ${className}`}
      onBlur={(e) => {
        // Only close once focus actually leaves the whole combobox (a click
        // on an option first fires blur on the input, then focus never
        // lands inside — the relatedTarget check tells them apart).
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) close();
      }}
    >
      <input
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        disabled={disabled}
        placeholder={placeholder}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setHighlighted(0);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        className="w-full rounded-[10px] border border-edge bg-lamp px-3 py-2.5 text-[14px] text-ink placeholder:text-dust/70 focus:border-blue/60 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
      />
      {open && rowCount > 0 && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-20 mt-1.5 max-h-52 w-full overflow-y-auto rounded-[10px] border border-edge bg-lamp p-1"
          style={{ boxShadow: "var(--sh-3)" }}
        >
          {filtered.map((item, i) => (
            <li
              key={getKey(item)}
              role="option"
              aria-selected={highlighted === i}
              onMouseDown={(e) => e.preventDefault()} // keep focus in the input through the click
              onClick={() => commit(i)}
              onMouseEnter={() => setHighlighted(i)}
              className={`cursor-pointer rounded-[7px] px-2.5 py-1.5 text-[13.5px] ${
                highlighted === i ? "bg-blue/10 text-blue" : "text-chalk"
              }`}
            >
              {getLabel(item)}
            </li>
          ))}
          {showCreate && (
            <li
              role="option"
              aria-selected={highlighted === filtered.length}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => commit(filtered.length)}
              onMouseEnter={() => setHighlighted(filtered.length)}
              className={`cursor-pointer rounded-[7px] px-2.5 py-1.5 text-[13.5px] font-medium ${
                highlighted === filtered.length ? "bg-blue/10 text-blue" : "text-blue/90"
              }`}
            >
              Create "{trimmed}"
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
