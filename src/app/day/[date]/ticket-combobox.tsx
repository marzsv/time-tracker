"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Input } from "@/components/ui";

export interface TicketOption {
  id: string;
  /** Group header the ticket belongs to: "CNET · Launch Issues". */
  groupLabel: string;
  /** What the picker shows: "CNG-1683 · CNET | Clean up user assignment". */
  label: string;
  /** Ticket title, used to pre-fill the description. */
  title: string;
  /** Jira key ("CNG-1683") or null for manual tickets; opens the one-liner. */
  jiraKey: string | null;
}

/** Keeps the dropdown readable after a large Jira import. */
const MAX_VISIBLE_OPTIONS = 50;

const RECENT_GROUP_LABEL = "Recientes";

interface OptionRow {
  key: string;
  option: TicketOption;
}

interface RenderGroup {
  label: string;
  rows: OptionRow[];
}

function matchesQuery(option: TicketOption, query: string): boolean {
  const haystack = `${option.label} ${option.groupLabel}`.toLowerCase();

  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((token) => haystack.includes(token));
}

/**
 * Groups shown when the dropdown opens without a query: recently used tickets
 * first, then every ticket under its project · epic header.
 */
function buildBrowseGroups(
  tickets: TicketOption[],
  recentTicketIds: string[],
): RenderGroup[] {
  const byId = new Map(tickets.map((ticket) => [ticket.id, ticket]));
  const recent = recentTicketIds
    .map((id) => byId.get(id))
    .filter((ticket): ticket is TicketOption => Boolean(ticket));

  const groups: RenderGroup[] = [];

  if (recent.length > 0) {
    groups.push({
      label: RECENT_GROUP_LABEL,
      rows: recent.map((option) => ({ key: `recent-${option.id}`, option })),
    });
  }

  for (const ticket of tickets) {
    const group = groups.find((candidate) => candidate.label === ticket.groupLabel);

    if (group) {
      group.rows.push({ key: ticket.id, option: ticket });
    } else {
      groups.push({
        label: ticket.groupLabel,
        rows: [{ key: ticket.id, option: ticket }],
      });
    }
  }

  return groups;
}

/**
 * A searchable replacement for the native ticket <select>: type to filter by
 * key or title, arrow keys to move, Enter to pick. The selected ticket id
 * travels in a hidden input so the surrounding form does not change.
 */
export function TicketCombobox({
  name,
  tickets,
  recentTicketIds,
  value,
  onValueChange,
  autoFocus = false,
}: {
  name: string;
  tickets: TicketOption[];
  recentTicketIds: string[];
  value: string;
  onValueChange: (ticketId: string) => void;
  autoFocus?: boolean;
}) {
  const listboxId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  /** null means "not typing": the input shows the selected ticket's label. */
  const [query, setQuery] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  // Focus by hand instead of the autofocus attribute so the page does not
  // scroll down to the form when a day view loads.
  useEffect(() => {
    if (autoFocus) {
      inputRef.current?.focus({ preventScroll: true });
    }
  }, [autoFocus]);

  const selectedLabel =
    tickets.find((ticket) => ticket.id === value)?.label ?? "";

  const { groups, hiddenCount } = useMemo(() => {
    if (query === null || query.trim() === "") {
      return { groups: buildBrowseGroups(tickets, recentTicketIds), hiddenCount: 0 };
    }

    const matches = tickets.filter((ticket) => matchesQuery(ticket, query));
    const visible = matches.slice(0, MAX_VISIBLE_OPTIONS);

    return {
      groups:
        visible.length === 0
          ? []
          : [
              {
                label: `${matches.length} resultados`,
                rows: visible.map((option) => ({ key: option.id, option })),
              },
            ],
      hiddenCount: matches.length - visible.length,
    };
  }, [tickets, recentTicketIds, query]);

  const flatRows = groups.flatMap((group) => group.rows);
  const activeRow = flatRows[activeIndex];

  function close() {
    setOpen(false);
    setQuery(null);
    setActiveIndex(0);
  }

  function pick(option: TicketOption) {
    onValueChange(option.id);
    close();
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();

      if (!open) {
        setOpen(true);
        return;
      }

      const step = event.key === "ArrowDown" ? 1 : -1;
      const nextIndex =
        (activeIndex + step + flatRows.length) % Math.max(flatRows.length, 1);
      setActiveIndex(nextIndex);
      return;
    }

    if (event.key === "Enter" && open) {
      event.preventDefault();

      if (activeRow) {
        pick(activeRow.option);
      }
      return;
    }

    if (event.key === "Escape" && open) {
      event.preventDefault();
      close();
    }
  }

  return (
    <div
      className="relative"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          close();
        }
      }}
    >
      <input type="hidden" name={name} value={value} />

      <Input
        ref={inputRef}
        role="combobox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-autocomplete="list"
        aria-activedescendant={
          open && activeRow ? `${listboxId}-${activeRow.key}` : undefined
        }
        placeholder="Busca por clave o título…"
        value={query ?? selectedLabel}
        onClick={() => setOpen(true)}
        onChange={(event) => {
          const text = event.target.value;
          setQuery(text);
          setOpen(true);
          setActiveIndex(0);

          // Clearing the text also clears the selection, so the field can be
          // emptied without picking a replacement first.
          if (text === "") {
            onValueChange("");
          }
        }}
        onKeyDown={handleKeyDown}
      />

      {open ? (
        <ul
          id={listboxId}
          role="listbox"
          className="absolute z-10 mt-1 max-h-64 w-full overflow-y-auto rounded-md border border-black/15 bg-background py-1 shadow-lg dark:border-white/20"
        >
          {flatRows.length === 0 ? (
            <li className="px-3 py-2 text-sm opacity-60">
              Ningún ticket coincide.
            </li>
          ) : (
            groups.map((group) => (
              <li key={group.label}>
                <p className="px-3 pb-1 pt-2 text-xs font-medium opacity-60">
                  {group.label}
                </p>
                <ul>
                  {group.rows.map((row) => {
                    const isActive = activeRow?.key === row.key;

                    return (
                      <li
                        key={row.key}
                        id={`${listboxId}-${row.key}`}
                        role="option"
                        aria-selected={row.option.id === value}
                        className={`cursor-pointer px-3 py-1.5 text-sm ${
                          isActive ? "bg-black/5 dark:bg-white/10" : ""
                        }`}
                        onMouseDown={(event) => event.preventDefault()}
                        onMouseEnter={() =>
                          setActiveIndex(
                            flatRows.findIndex(
                              (candidate) => candidate.key === row.key,
                            ),
                          )
                        }
                        onClick={() => pick(row.option)}
                      >
                        <span className="block truncate">{row.option.label}</span>
                        <span className="block truncate text-xs opacity-60">
                          {row.option.groupLabel}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))
          )}

          {hiddenCount > 0 ? (
            <li className="px-3 py-2 text-xs opacity-60">
              … y {hiddenCount} más. Sigue escribiendo para acotar.
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}
