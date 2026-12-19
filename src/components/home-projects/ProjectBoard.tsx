"use client";

import { useState } from "react";
import type { Project, ProjectTask } from "@/lib/database.types";
import {
  addProject, updateProject, deleteProject,
  addProjectTask, updateProjectTask, toggleProjectTask, deleteProjectTask,
} from "@/app/actions";
import AssigneeSelect from "@/components/AssigneeSelect";
import { daysUntil, formatDay } from "@/lib/format-date";

const STATUSES = ["planned", "in-progress", "done"] as const;
const STATUS_LABELS: Record<string, string> = {
  planned: "Planned",
  "in-progress": "In Progress",
  done: "Done",
};
const STATUS_COLORS: Record<string, string> = {
  planned: "bg-honey/10 border-honey/40",
  "in-progress": "bg-lavender/10 border-lavender/40",
  done: "bg-sage/10 border-sage/40",
};
const STATUS_HEADER: Record<string, string> = {
  planned: "text-honey",
  "in-progress": "text-lavender",
  done: "text-sage",
};

/** "Overdue by 3 days", "Due today", "Due in 4 days", "Due Sun 20 Dec". */
function dueLabel(due: string, today: string): { text: string; overdue: boolean } {
  const n = daysUntil(due, today);
  if (n < 0) return { text: `Overdue · was due ${formatDay(due, today)}`, overdue: true };
  if (n === 0) return { text: "Due today", overdue: false };
  if (n === 1) return { text: "Due tomorrow", overdue: false };
  if (n <= 7) return { text: `Due in ${n} days`, overdue: false };
  return { text: `Due ${formatDay(due, today)}`, overdue: false };
}

export default function ProjectBoard({
  projects,
  tasksByProject,
  today,
}: {
  projects: Project[];
  tasksByProject: Map<number, ProjectTask[]>;
  today: string;
}) {
  const [showAdd, setShowAdd] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingTaskId, setEditingTaskId] = useState<number | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const inputClass = "px-3 py-2 rounded-xl border-2 border-card-border bg-card focus:border-honey focus:outline-none transition-colors";

  const byStatus = new Map<string, Project[]>();
  for (const s of STATUSES) byStatus.set(s, []);
  for (const p of projects) {
    const list = byStatus.get(p.status) ?? [];
    list.push(p);
    byStatus.set(p.status, list);
  }
  // Soonest (and overdue) first, undated last.
  for (const list of byStatus.values()) {
    list.sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999"));
  }
  const [showDone, setShowDone] = useState(false);

  return (
    <div className="space-y-6">
      <button
        onClick={() => setShowAdd(!showAdd)}
        className="min-h-10 px-4 rounded-xl bg-honey text-white text-sm font-medium hover:opacity-90 shadow-sm transition-all active:scale-95"
      >
        + Add Project
      </button>

      {showAdd && (
        <form
          action={async (fd) => { await addProject(fd); setShowAdd(false); }}
          className="p-4 rounded-2xl border-2 border-honey/30 bg-honey/5 space-y-3 shadow-sm"
        >
          <input name="name" dir="auto" placeholder="Project name *" required className={`w-full ${inputClass}`} />
          <input name="description" dir="auto" placeholder="Description" className={`w-full ${inputClass}`} />
          <input name="notes" dir="auto" placeholder="Notes" className={`w-full ${inputClass}`} />
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs text-muted block mb-1">Due date</label>
              <input name="due_date" type="date" className={`w-full ${inputClass}`} />
            </div>
            <div>
              <label className="text-xs text-muted block mb-1">Status</label>
              <select name="status" defaultValue="planned" className={`w-full ${inputClass}`}>
                {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-muted block mb-1">Assignee</label>
              <AssigneeSelect className={`w-full ${inputClass}`} />
            </div>
          </div>
          <div className="flex gap-2">
            <button type="submit" className="px-4 py-2 rounded-xl bg-honey text-white text-sm font-medium hover:opacity-90 shadow-sm transition-all active:scale-95">Save</button>
            <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 rounded-xl border-2 border-card-border text-sm hover:bg-honey/10 transition-all active:scale-95">Cancel</button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {STATUSES.map((status) => (
          <div key={status} className={`rounded-2xl p-4 border-2 ${STATUS_COLORS[status]} shadow-sm`}>
            {status === "done" ? (
              <button
                type="button"
                onClick={() => setShowDone((v) => !v)}
                aria-expanded={showDone}
                className={`w-full flex items-center justify-between font-semibold min-h-8 md:mb-3 ${STATUS_HEADER[status]}`}
              >
                <span>{STATUS_LABELS[status]} ({byStatus.get(status)!.length})</span>
                <span className="md:hidden text-sm">{showDone ? "Hide" : "Show"}</span>
              </button>
            ) : (
              <h3 className={`font-semibold mb-3 ${STATUS_HEADER[status]}`}>
                {STATUS_LABELS[status]} ({byStatus.get(status)!.length})
              </h3>
            )}
            <div className={`space-y-3 ${status === "done" && !showDone ? "hidden md:block" : status === "done" ? "mt-3 md:mt-0" : ""}`}>
              {byStatus.get(status)!.map((project) => {
                const tasks = tasksByProject.get(project.id) ?? [];
                const doneCount = tasks.filter((t) => t.done).length;
                const isExpanded = expandedId === project.id;

                if (editingId === project.id) {
                  return (
                    <form
                      key={project.id}
                      action={async (fd) => { await updateProject(fd); setEditingId(null); }}
                      className="p-3 rounded-xl bg-card border-2 border-card-border space-y-2"
                    >
                      <input type="hidden" name="id" value={project.id} />
                      <input name="name" dir="auto" defaultValue={project.name} required className={`w-full ${inputClass}`} />
                      <input name="description" dir="auto" defaultValue={project.description ?? ""} placeholder="Description" className={`w-full ${inputClass}`} />
                      <input name="notes" dir="auto" defaultValue={project.notes ?? ""} placeholder="Notes" className={`w-full ${inputClass}`} />
                      <div>
                        <label className="text-xs text-muted block mb-1">Due date</label>
                        <input name="due_date" type="date" defaultValue={project.due_date ?? ""} className={`w-full ${inputClass}`} />
                      </div>
                      <select name="status" defaultValue={project.status} className={`w-full ${inputClass}`}>
                        {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
                      </select>
                      <AssigneeSelect defaultValue={project.assignee} className={`w-full ${inputClass}`} />
                      <div className="flex gap-2">
                        <button type="submit" className="px-4 py-2 text-sm rounded-xl bg-honey text-white font-medium hover:opacity-90 shadow-sm transition-all active:scale-95">Save</button>
                        <button type="button" onClick={() => setEditingId(null)} className="px-4 py-2 text-sm rounded-xl border-2 border-card-border transition-all active:scale-95">Cancel</button>
                        <button
                          type="submit"
                          formAction={async (fd) => { await deleteProject(fd); setEditingId(null); }}
                          formNoValidate
                          className="ms-auto px-4 py-2 text-sm rounded-xl border-2 border-rose/40 text-rose hover:bg-rose/10 transition-all active:scale-95"
                        >
                          Delete
                        </button>
                      </div>
                    </form>
                  );
                }

                return (
                  <div key={project.id} className="rounded-xl bg-card border-2 border-card-border shadow-sm">
                    <div className="p-3">
                      <div className="flex items-start gap-2">
                        <p dir="auto" className="flex-1 min-w-0 font-medium">{project.name}</p>
                        <button
                          onClick={() => setEditingId(project.id)}
                          aria-label={`Edit ${project.name}`}
                          className="shrink-0 -m-1 w-10 h-10 rounded-xl text-muted hover:bg-honey/10 transition-all active:scale-95"
                        >
                          ✎
                        </button>
                      </div>
                      {project.description && (
                        <p dir="auto" className="text-sm text-muted mt-1">{project.description}</p>
                      )}
                      {project.notes && (
                        <p dir="auto" className="text-xs text-muted mt-1 italic">{project.notes}</p>
                      )}
                      {project.due_date && status !== "done" && (() => {
                        const due = dueLabel(project.due_date, today);
                        return (
                          <p className={`text-xs mt-1 font-medium ${due.overdue ? "text-rose" : "text-honey"}`}>
                            {due.text}
                          </p>
                        );
                      })()}

                      {/* Tasks: progress + expand toggle */}
                      <button
                        onClick={() => setExpandedId(isExpanded ? null : project.id)}
                        aria-expanded={isExpanded}
                        className="w-full mt-2 py-1.5 text-start text-sm text-muted hover:text-foreground transition-colors"
                      >
                        <span className="flex items-center gap-2">
                          <span aria-hidden className={`transition-transform ${isExpanded ? "rotate-90" : ""}`}>›</span>
                          {tasks.length > 0 ? `${doneCount}/${tasks.length} tasks done` : "Add tasks"}
                        </span>
                        {tasks.length > 0 && (
                          <span className="block mt-1.5 h-1.5 rounded-full bg-card-border overflow-hidden">
                            <span
                              className="block h-full bg-sage rounded-full"
                              style={{ width: `${(doneCount / tasks.length) * 100}%` }}
                            />
                          </span>
                        )}
                      </button>
                    </div>

                    {/* Expanded tasks section */}
                    {isExpanded && (
                      <div className="border-t-2 border-card-border p-3 space-y-2">
                        {tasks.map((task) =>
                          editingTaskId === task.id ? (
                            <form
                              key={task.id}
                              action={async (fd) => { await updateProjectTask(fd); setEditingTaskId(null); }}
                              className="flex gap-2 flex-wrap py-1"
                            >
                              <input type="hidden" name="id" value={task.id} />
                              <input
                                name="name"
                                defaultValue={task.name}
                                required
                                className={`flex-1 min-w-0 ${inputClass}`}
                                autoFocus
                              />
                              <input
                                name="due_date"
                                type="date"
                                defaultValue={task.due_date ?? ""}
                                className={`w-40 ${inputClass}`}
                              />
                              <AssigneeSelect defaultValue={task.assignee} className={`${inputClass}`} />
                              <button type="submit" className="px-4 py-2 text-sm rounded-xl bg-honey text-white font-medium hover:opacity-90 shadow-sm transition-all active:scale-95">Save</button>
                              <button type="button" onClick={() => setEditingTaskId(null)} className="px-4 py-2 text-sm rounded-xl border-2 border-card-border transition-all active:scale-95">Cancel</button>
                              <button
                                type="submit"
                                formAction={async (fd) => { await deleteProjectTask(fd); setEditingTaskId(null); }}
                                formNoValidate
                                className="px-4 py-2 text-sm rounded-xl border-2 border-rose/40 text-rose hover:bg-rose/10 transition-all active:scale-95"
                              >
                                Delete
                              </button>
                            </form>
                          ) : (
                            <div key={task.id} className="flex items-center justify-between gap-2">
                              <form action={toggleProjectTask} className="flex items-center gap-2 flex-1 min-w-0">
                                <input type="hidden" name="id" value={task.id} />
                                <input type="hidden" name="done" value={String(task.done)} />
                                <button
                                  type="submit"
                                  aria-label={task.done ? `Mark ${task.name} not done` : `Mark ${task.name} done`}
                                  className={`w-6 h-6 m-2 -ms-0 rounded-md border-2 flex items-center justify-center shrink-0 text-xs transition-colors ${
                                    task.done
                                      ? "bg-sage border-sage text-white"
                                      : "border-card-border hover:border-sage"
                                  }`}
                                >
                                  {task.done && "✓"}
                                </button>
                                <span dir="auto" className={`text-sm min-w-0 ${task.done ? "line-through text-muted" : ""}`}>
                                  {task.name}
                                </span>
                                {task.assignee && (
                                  <span className="text-[10px] text-sage shrink-0">
                                    {task.assignee}
                                  </span>
                                )}
                                {task.due_date && (
                                  <span className="text-[10px] text-muted shrink-0">
                                    {formatDay(task.due_date, today)}
                                  </span>
                                )}
                              </form>
                              <div className="flex gap-1 shrink-0">
                                <button
                                  onClick={() => setEditingTaskId(task.id)}
                                  aria-label={`Edit ${task.name}`}
                                  className="w-9 h-9 rounded-lg text-muted hover:text-honey transition-colors"
                                >
                                  ✎
                                </button>
                              </div>
                            </div>
                          )
                        )}

                        {/* Add task form */}
                        <form action={addProjectTask} className="flex gap-2 mt-2 flex-wrap">
                          <input type="hidden" name="project_id" value={project.id} />
                          <input
                            name="name"
                            placeholder="New task *"
                            required
                            className={`flex-1 min-w-0 ${inputClass}`}
                          />
                          <input
                            name="due_date"
                            type="date"
                            className={`w-40 ${inputClass}`}
                          />
                          <AssigneeSelect className={`${inputClass}`} />
                          <button
                            type="submit"
                            aria-label="Add task"
                            className="min-w-10 px-3 py-2 text-sm rounded-xl bg-honey text-white font-medium hover:opacity-90 shadow-sm shrink-0 transition-all active:scale-95"
                          >
                            +
                          </button>
                        </form>
                      </div>
                    )}
                  </div>
                );
              })}
              {byStatus.get(status)!.length === 0 && (
                <p className="text-sm text-muted">No projects</p>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
