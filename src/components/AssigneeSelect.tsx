import { FAMILY_MEMBERS } from "@/lib/family";

export default function AssigneeSelect({
  name = "assignee",
  defaultValue,
  className,
}: {
  name?: string;
  defaultValue?: string | null;
  className?: string;
}) {
  return (
    <select
      name={name}
      defaultValue={defaultValue ?? ""}
      className={className}
    >
      <option value="">No assignee</option>
      {FAMILY_MEMBERS.map((member) => (
        <option key={member} value={member}>
          {member}
        </option>
      ))}
    </select>
  );
}
