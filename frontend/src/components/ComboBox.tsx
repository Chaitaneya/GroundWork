import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";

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
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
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
  const shown = open && rowCount > 0;

  // The list goes in the browser's top layer, so the dialog around it can't
  // cut it off. It opens upward when there's no room below.
  useLayoutEffect(() => {
    const menu = list.current;
    if (!shown || !menu) return;
    const place = () => {
      const box = input.current!.getBoundingClientRect();
      const below = innerHeight - box.bottom - 18;
      const above = box.top - 18;
      const up = below < 170 && above > below;
      Object.assign(menu.style, {
        left: `${box.left}px`,
        width: `${box.width}px`,
        top: up ? "auto" : `${box.bottom + 6}px`,
        bottom: up ? `${innerHeight - box.top + 6}px` : "auto",
        maxHeight: `${Math.min(240, up ? above : below)}px`,
      });
    };
    menu.showPopover();
    place();
    addEventListener("scroll", place, true);
    addEventListener("resize", place);
    return () => {
      removeEventListener("scroll", place, true);
      removeEventListener("resize", place);
      if (menu.matches(":popover-open")) menu.hidePopover();
    };
  }, [shown]);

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

  const option = (index: number, label: string, key: string | number) => (
    <li
      key={key}
      id={`${listId}-${index}`}
      role="option"
      aria-selected={highlighted === index}
      onMouseDown={(e) => e.preventDefault()} // keep focus in the input through the click
      onClick={() => commit(index)}
      onMouseEnter={() => setHighlighted(index)}
      className="flex min-h-10 cursor-pointer items-center rounded-[0.625rem] px-3 text-ui font-medium text-ink aria-selected:bg-well"
    >
      <span className="truncate">{label}</span>
    </li>
  );

  return (
    <div
      className={className}
      onBlur={(e) => {
        // Only close once focus leaves the whole thing, not on a click inside.
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) close();
      }}
    >
      <input
        ref={input}
        type="text"
        role="combobox"
        aria-expanded={shown}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={shown ? `${listId}-${highlighted}` : undefined}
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
        className="field"
      />
      <ul ref={list} id={listId} role="listbox" popover="manual" className="fixed inset-auto overflow-y-auto rounded-box bg-sheet p-1 shadow-[var(--shadow-float)]">
        {shown && filtered.map((item, i) => option(i, getLabel(item), getKey(item)))}
        {shown && showCreate && option(filtered.length, `Create “${trimmed}”`, "create")}
      </ul>
    </div>
  );
}
