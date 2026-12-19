"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import type { Event, CalendarEntry } from "@/lib/database.types";
import { addEvent, updateEvent, deleteEvent } from "@/app/actions";
import EventForm from "./EventForm";
import { formatDay, relativeDay } from "@/lib/format-date";

function getDaysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate();
}

function getFirstDayOfWeek(year: number, month: number) {
  return new Date(year, month, 1).getDay();
}

function formatDate(year: number, month: number, day: number) {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const TYPE_DOT: Record<string, string> = {
  event: "bg-lavender",
  project: "bg-honey",
  task: "bg-peach",
  google: "bg-sky-500",
  test: "bg-rose",
};

const TYPE_BADGE: Record<string, string> = {
  event: "bg-lavender/20 text-lavender border-lavender/30",
  project: "bg-honey/20 text-honey border-honey/30",
  task: "bg-peach/20 text-peach border-peach/30",
  google: "bg-sky-500/20 text-sky-600 border-sky-500/30",
  test: "bg-rose/20 text-rose border-rose/30",
};

export default function CalendarView({
  events,
  entries,
  today: todayStr,
  memberName,
}: {
  events: Event[];
  entries: CalendarEntry[];
  today: string;
  memberName?: string;
}) {
  const today = new Date(todayStr + "T12:00:00");
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth());
  const [showForm, setShowForm] = useState(false);
  const [editingEvent, setEditingEvent] = useState<Event | null>(null);
  // Always a day selected (today on open), so the page answers "what's on"
  // without a tap. It used to open on a bare grid of dots.
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [openId, setOpenId] = useState<string | null>(null);

  const daysInMonth = getDaysInMonth(year, month);
  const firstDay = getFirstDayOfWeek(year, month);

  // Group entries by date
  const entriesByDate = useMemo(() => {
    const map = new Map<string, CalendarEntry[]>();
    for (const entry of entries) {
      const list = map.get(entry.date) ?? [];
      list.push(entry);
      map.set(entry.date, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => (a.time ?? "").localeCompare(b.time ?? ""));
    }
    return map;
  }, [entries]);

  // The next two weeks after the selected day, for the "Coming up" list.
  const upcoming = useMemo(() => {
    const out: { date: string; items: CalendarEntry[] }[] = [];
    const d = new Date(selectedDate + "T12:00:00Z");
    for (let i = 1; i <= 14; i++) {
      d.setUTCDate(d.getUTCDate() + 1);
      const key = d.toISOString().slice(0, 10);
      const items = entriesByDate.get(key);
      if (items?.length) out.push({ date: key, items });
    }
    return out;
  }, [entriesByDate, selectedDate]);

  // Get unique types for a date (for dot indicators)
  function getTypesForDate(dateStr: string): string[] {
    const dateEntries = entriesByDate.get(dateStr) ?? [];
    return [...new Set(dateEntries.map((e) => e.type))];
  }

  // Don't allow navigating more than ~30 days into the past
  const thirtyDaysAgo = new Date(today);
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  const minYear = thirtyDaysAgo.getFullYear();
  const minMonth = thirtyDaysAgo.getMonth();
  const canGoPrev = year > minYear || (year === minYear && month > minMonth);

  function prevMonth() {
    if (!canGoPrev) return;
    if (month === 0) { setMonth(11); setYear(year - 1); }
    else setMonth(month - 1);
  }

  function nextMonth() {
    if (month === 11) { setMonth(0); setYear(year + 1); }
    else setMonth(month + 1);
  }

  function selectDate(dateStr: string) {
    setSelectedDate(dateStr);
    setOpenId(null);
    setShowForm(false);
    setEditingEvent(null);
    const [y, m] = dateStr.split("-").map(Number);
    setYear(y);
    setMonth(m - 1);
  }

  const selectedEntries = entriesByDate.get(selectedDate) ?? [];

  return (
    <div className="space-y-4">
      {/* Month nav */}
      <div className="flex items-center justify-between">
        <button onClick={prevMonth} aria-label="Previous month" className={`w-11 h-11 rounded-xl border-2 border-lavender/40 transition-all active:scale-95 ${canGoPrev ? "hover:bg-lavender/20" : "opacity-40 cursor-not-allowed"}`}>
          &larr;
        </button>
        <h2 className="text-lg font-semibold">{MONTH_NAMES[month]} {year}</h2>
        <button onClick={nextMonth} aria-label="Next month" className="w-11 h-11 rounded-xl border-2 border-lavender/40 hover:bg-lavender/20 transition-all active:scale-95">
          &rarr;
        </button>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-lavender" /> Events</span>
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-honey" /> Projects</span>
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-peach" /> Tasks</span>
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-sky-500" /> Google</span>
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-rose" /> Tests</span>
      </div>

      {/* Grid */}
      <div className="grid grid-cols-7 gap-y-0.5 text-center text-sm rounded-2xl border-2 border-card-border bg-card p-2 sm:p-3 shadow-sm">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
          <div key={d} className="py-2 font-medium text-muted text-xs uppercase tracking-wide">{d}</div>
        ))}
        {Array.from({ length: firstDay }).map((_, i) => (
          <div key={`blank-${i}`} />
        ))}
        {Array.from({ length: daysInMonth }).map((_, i) => {
          const day = i + 1;
          const dateStr = formatDate(year, month, day);
          const types = getTypesForDate(dateStr);
          const isSelected = selectedDate === dateStr;
          const isToday = dateStr === todayStr;

          return (
            <button
              key={day}
              onClick={() => selectDate(dateStr)}
              aria-pressed={isSelected}
              aria-label={`${formatDay(dateStr, todayStr)}${types.length ? ", has items" : ""}`}
              className={`h-11 rounded-xl relative transition-all ${
                isSelected
                  ? "bg-lavender text-white font-bold shadow-sm"
                  : isToday
                  ? "bg-lavender/30 font-bold ring-2 ring-lavender"
                  : "hover:bg-lavender/10"
              }`}
            >
              {day}
              {types.length > 0 && (
                <span className="absolute bottom-1 left-1/2 -translate-x-1/2 flex gap-0.5">
                  {types.map((type) => (
                    <span key={type} className={`w-1.5 h-1.5 rounded-full ${isSelected ? "bg-white" : TYPE_DOT[type]}`} />
                  ))}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Selected day */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-semibold">
            {relativeDay(selectedDate, todayStr)}
            {relativeDay(selectedDate, todayStr) !== formatDay(selectedDate, todayStr) && (
              <span className="ms-2 text-sm font-normal text-muted">{formatDay(selectedDate, todayStr)}</span>
            )}
          </h3>
          {!showForm && (
            <button
              onClick={() => { setShowForm(true); setEditingEvent(null); }}
              className="min-h-10 px-4 rounded-xl bg-lavender text-white text-sm font-medium hover:opacity-90 shadow-sm transition-all active:scale-95"
            >
              + Add Event
            </button>
          )}
        </div>

        {showForm && !editingEvent && (
          <ScrollIntoView>
            <EventForm
              defaultDate={selectedDate}
              action={addEvent}
              onCancel={() => setShowForm(false)}
              memberName={memberName}
            />
          </ScrollIntoView>
        )}

        {selectedEntries.length === 0 && !showForm && (
          <p className="text-muted text-sm">Nothing scheduled.</p>
        )}

        {selectedEntries.map((entry) => {
          // Look the event up by id, not by start date: a repeating event's later
          // occurrences have a different date and used to vanish from the list.
          const ev = entry.type === "event" ? events.find((e) => e.id === entry.source_id) : undefined;
          if (entry.type === "event" && !ev) return null;

          if (ev && editingEvent?.id === ev.id) {
            return (
              <ScrollIntoView key={entry.id}>
                <EventForm
                  event={ev}
                  action={updateEvent}
                  onDelete={deleteEvent}
                  onCancel={() => setEditingEvent(null)}
                  memberName={memberName}
                />
              </ScrollIntoView>
            );
          }

          const open = openId === entry.id;
          const time = ev?.start_time
            ? `${ev.start_time.slice(0, 5)}${ev.end_time ? ` – ${ev.end_time.slice(0, 5)}` : ""}`
            : entry.time
              ? entry.time.slice(0, 5)
              : entry.type === "event" || entry.type === "google"
                ? "All day"
                : null;

          return (
            <div key={entry.id} className="rounded-2xl border-2 border-card-border bg-card shadow-sm">
              <button
                type="button"
                onClick={() => setOpenId(open ? null : entry.id)}
                aria-expanded={open}
                className="w-full flex items-center gap-3 p-3 text-start"
              >
                <span className={`w-1.5 self-stretch rounded-full shrink-0 ${TYPE_DOT[entry.type]}`} aria-hidden />
                <span className="w-14 shrink-0 text-xs text-muted tabular-nums">{time}</span>
                <span className="min-w-0 flex-1">
                  <span dir="auto" className={`block font-medium ${open ? "" : "truncate"}`}>
                    {entry.repeat && entry.repeat !== "none" && (
                      <span className="text-muted me-1" title={`Repeats ${entry.repeat}`}>↻</span>
                    )}
                    {entry.title}
                  </span>
                </span>
                <span className={`text-[10px] px-2 py-0.5 rounded-full border font-medium shrink-0 ${TYPE_BADGE[entry.type]}`}>
                  {entry.type}
                </span>
              </button>
              {open && (
                <div className="px-4 pb-3 -mt-1 space-y-2 text-sm">
                  {ev?.description && <p dir="auto" className="text-muted whitespace-pre-line">{ev.description}</p>}
                  {entry.type === "google" && entry.memberName && (
                    <p className="text-xs text-muted">From {entry.memberName}&apos;s Google calendar (read-only)</p>
                  )}
                  {ev?.invitees && ev.invitees.length > 0 && (
                    <p className="text-xs text-muted">With {ev.invitees.join(", ")}</p>
                  )}
                  {entry.type === "project" && <a href="/home-projects" className="text-xs text-honey underline">Open in Home Projects</a>}
                  {entry.type === "test" && <a href="/school-tests" className="text-xs text-rose underline">Open in School Tests</a>}
                  {ev && (
                    <button
                      onClick={() => { setEditingEvent(ev); setShowForm(false); }}
                      className="min-h-10 px-4 rounded-xl border-2 border-card-border text-sm hover:bg-lavender/10 transition-all active:scale-95"
                    >
                      Edit
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Coming up */}
      {upcoming.length > 0 && (
        <div className="space-y-2 pt-2">
          <h3 className="font-semibold text-sm text-muted uppercase tracking-wide">Coming up</h3>
          <ul className="rounded-2xl border-2 border-card-border bg-card divide-y divide-card-border shadow-sm">
            {upcoming.map(({ date, items }) => (
              <li key={date}>
                <button
                  type="button"
                  onClick={() => selectDate(date)}
                  className="w-full flex gap-3 p-3 text-start hover:bg-lavender/10"
                >
                  <span className="w-24 shrink-0 text-xs font-medium text-muted pt-0.5">{relativeDay(date, todayStr)}</span>
                  <span className="min-w-0 flex-1 space-y-0.5">
                    {items.map((it) => (
                      <span key={it.id} className="flex items-center gap-2 text-sm">
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${TYPE_DOT[it.type]}`} />
                        <span dir="auto" className="truncate">{it.title}</span>
                      </span>
                    ))}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Scrolls its content into view when it appears, so a form opened below the fold is seen. */
function ScrollIntoView({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);
  return <div ref={ref} className="scroll-mt-20">{children}</div>;
}
