"use client";

import { useState } from "react";
import type { SchoolTest } from "@/lib/database.types";
import { addSchoolTest, updateSchoolTest, deleteSchoolTest } from "@/app/actions";
import { KIDS } from "@/lib/family";
import { daysUntil as daysBetween, formatDay } from "@/lib/format-date";

/** A test found in someone's Google Calendar that isn't tracked in the app. */
export interface GoogleTest {
  id: string;
  title: string;
  date: string;
  kid: string | null;
  /** Whose Google calendar it came from. */
  owner: string;
}

interface Prefill {
  kid: string;
  subject: string;
  date: string;
}

export default function SchoolTestsView({
  tests,
  googleTests = [],
  memberName,
  memberRole,
  today,
}: {
  tests: SchoolTest[];
  googleTests?: GoogleTest[];
  memberName: string;
  memberRole: "parent" | "kid";
  today: string;
}) {
  const isParent = memberRole === "parent";
  const tabs = isParent ? ["All", ...KIDS] : [memberName];
  const [activeTab, setActiveTab] = useState(isParent ? "All" : memberName);
  const [showAdd, setShowAdd] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [prefill, setPrefill] = useState<Prefill | null>(null);

  const inputClass =
    "px-3 py-2 rounded-xl border-2 border-card-border bg-card focus:border-rose focus:outline-none transition-colors";

  const filtered = tests.filter((t) =>
    activeTab === "All" ? true : t.kid_name === activeTab
  );

  const upcoming = filtered.filter((t) => t.test_date >= today);
  const fromGoogle = googleTests.filter((g) => activeTab === "All" || g.kid === activeTab);
  const past = filtered.filter((t) => t.test_date < today);

  const [showPast, setShowPast] = useState(false);

  return (
    <div className="space-y-4">
      {/* Tab bar */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {tabs.map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`min-h-10 px-4 rounded-xl text-sm font-medium transition-all active:scale-95 whitespace-nowrap ${
              activeTab === tab
                ? "bg-rose text-white shadow-sm"
                : "border-2 border-rose/30 text-rose hover:bg-rose/10"
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Add button */}
      <button
        onClick={() => { setPrefill(null); setShowAdd(!showAdd); }}
        className="min-h-10 px-4 rounded-xl bg-rose text-white text-sm font-medium hover:opacity-90 shadow-sm transition-all active:scale-95"
      >
        + Add Test
      </button>

      {/* Add form */}
      {showAdd && (
        <form
          key={prefill ? `${prefill.kid}|${prefill.date}|${prefill.subject}` : "blank"}
          action={async (fd) => {
            await addSchoolTest(fd);
            setShowAdd(false);
            setPrefill(null);
          }}
          className="p-4 rounded-2xl border-2 border-rose/30 bg-rose/5 space-y-3 shadow-sm"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {isParent ? (
              <select name="kid_name" required defaultValue={prefill?.kid ?? ""} className={inputClass}>
                <option value="">Select kid *</option>
                {KIDS.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            ) : (
              <input type="hidden" name="kid_name" value={memberName} />
            )}
            <input
              name="subject"
              placeholder="Subject *"
              required
              dir="auto"
              defaultValue={prefill?.subject}
              className={inputClass}
            />
            <div>
              <label className="text-xs text-muted block mb-1">Test date *</label>
              <input
                name="test_date"
                type="date"
                required
                defaultValue={prefill?.date}
                className={`w-full ${inputClass}`}
              />
            </div>
            <input name="notes" placeholder="Notes" dir="auto" className={inputClass} />
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-rose text-white text-sm font-medium hover:opacity-90 shadow-sm transition-all active:scale-95"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => { setShowAdd(false); setPrefill(null); }}
              className="px-4 py-2 rounded-xl border-2 border-card-border text-sm hover:bg-rose/10 transition-all active:scale-95"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Upcoming tests */}
      {upcoming.length === 0 && fromGoogle.length === 0 && !showAdd && (
        <p className="text-muted">No upcoming tests.</p>
      )}

      {fromGoogle.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-sm font-semibold text-muted">In Google Calendar, not tracked here yet</h2>
          {fromGoogle.map((g) => (
            <div key={g.id} className="flex items-center gap-3 p-3 rounded-2xl border-2 border-dashed border-sky-500/40 bg-card shadow-sm">
              <div className="min-w-0 flex-1">
                <p dir="auto" className="font-medium">{g.title}</p>
                <p className="text-xs text-muted mt-0.5">
                  {dueText(g.date, today)} · from {g.owner}&apos;s Google calendar
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPrefill({ kid: g.kid ?? "", subject: g.title, date: g.date });
                  setShowAdd(true);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="shrink-0 min-h-10 px-3 rounded-xl border-2 border-rose/40 text-rose text-sm font-medium hover:bg-rose/10 active:scale-95"
              >
                Track
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-2">
        {upcoming.map((test) =>
          editingId === test.id ? (
            <EditTestForm
              key={test.id}
              test={test}
              inputClass={inputClass}
              onDone={() => setEditingId(null)}
            />
          ) : (
            <TestCard
              key={test.id}
              test={test}
              today={today}
              onEdit={() => setEditingId(test.id)}
            />
          )
        )}
      </div>

      {/* Past tests */}
      {past.length > 0 && (
        <div>
          <button
            onClick={() => setShowPast(!showPast)}
            className="py-2 text-sm text-muted hover:text-foreground transition-colors"
          >
            {showPast ? "▾" : "▸"} Past tests ({past.length})
          </button>
          {showPast && (
            <div className="space-y-2 mt-2">
              {past.map((test) =>
                editingId === test.id ? (
                  <EditTestForm
                    key={test.id}
                    test={test}
                    inputClass={inputClass}
                    onDone={() => setEditingId(null)}
                  />
                ) : (
                  <TestCard
                    key={test.id}
                    test={test}
                    today={today}
                    onEdit={() => setEditingId(test.id)}
                    isPast
                  />
                )
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** "Today", "Tomorrow", "In 5 days · Thu 24 Dec", "Sun 20 Dec". */
function dueText(date: string, today: string): string {
  const n = daysBetween(date, today);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n > 1 && n <= 14) return `In ${n} days · ${formatDay(date, today)}`;
  return formatDay(date, today);
}

function TestCard({
  test,
  onEdit,
  isPast,
  today,
}: {
  test: SchoolTest;
  onEdit: () => void;
  isPast?: boolean;
  today: string;
}) {
  const soon = !isPast && daysBetween(test.test_date, today) <= 3;

  return (
    <div
      className={`flex items-start justify-between gap-3 p-3 rounded-2xl border-2 shadow-sm ${
        isPast
          ? "border-card-border bg-card opacity-70"
          : soon
            ? "border-rose/40 bg-card"
            : "border-card-border bg-card"
      }`}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span dir="auto" className="font-medium">{test.subject}</span>
          <span className="text-xs px-2.5 py-0.5 rounded-full bg-rose/20 text-rose font-medium">
            {test.kid_name}
          </span>
          {test.grade && (
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-sage/20 text-sage font-medium">
              Grade: {test.grade}
            </span>
          )}
        </div>
        <div className={`text-xs mt-1 ${soon ? "text-rose font-medium" : "text-muted"}`}>
          {isPast ? formatDay(test.test_date, today) : dueText(test.test_date, today)}
        </div>
        {test.notes && <p dir="auto" className="text-sm text-muted mt-1">{test.notes}</p>}
      </div>
      <button
        onClick={onEdit}
        aria-label={`Edit ${test.subject}`}
        className="shrink-0 w-10 h-10 -m-1 rounded-xl text-muted hover:bg-rose/10 transition-all active:scale-95"
      >
        ✎
      </button>
    </div>
  );
}

function EditTestForm({
  test,
  inputClass,
  onDone,
}: {
  test: SchoolTest;
  inputClass: string;
  onDone: () => void;
}) {
  return (
    <form
      action={async (fd) => {
        await updateSchoolTest(fd);
        onDone();
      }}
      className="p-4 rounded-2xl border-2 border-rose/30 bg-rose/5 space-y-3 shadow-sm"
    >
      <input type="hidden" name="id" value={test.id} />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <input
          name="subject"
          defaultValue={test.subject}
          required
          dir="auto"
          className={inputClass}
        />
        <div>
          <label className="text-xs text-muted block mb-1">Test date *</label>
          <input
            name="test_date"
            type="date"
            defaultValue={test.test_date}
            required
            className={`w-full ${inputClass}`}
          />
        </div>
        <input
          name="notes"
          defaultValue={test.notes ?? ""}
          placeholder="Notes"
          dir="auto"
          className={inputClass}
        />
        <input
          name="grade"
          defaultValue={test.grade ?? ""}
          placeholder="Grade"
          className={inputClass}
        />
      </div>
      <div className="flex gap-2">
        <button
          type="submit"
          className="px-4 py-2 rounded-xl bg-rose text-white text-sm font-medium hover:opacity-90 shadow-sm transition-all active:scale-95"
        >
          Update
        </button>
        <button
          type="button"
          onClick={onDone}
          className="px-4 py-2 rounded-xl border-2 border-card-border text-sm hover:bg-rose/10 transition-all active:scale-95"
        >
          Cancel
        </button>
        <button
          type="submit"
          formAction={async (fd) => {
            await deleteSchoolTest(fd);
            onDone();
          }}
          formNoValidate
          className="ms-auto px-4 py-2 rounded-xl border-2 border-rose/40 text-rose text-sm hover:bg-rose/10 transition-all active:scale-95"
        >
          Delete
        </button>
      </div>
    </form>
  );
}
