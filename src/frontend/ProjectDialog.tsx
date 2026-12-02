import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useTranslation } from "@termix-ssh/plugin-sdk/frontend";
import {
  FormFooter,
  InlineView,
  Input,
  Select2,
} from "@termix-ssh/plugin-sdk/ui";
import { hostLabel, parseTagInput } from "./filtering";
import { errorMessage, type HostInfo, type Project } from "./types";
import type { ProjectInput } from "./types";

function Field({
  id,
  label,
  hint,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={id}
        className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground"
      >
        {label}
      </label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/**
 * Create or edit a project. `project` null with `open` true creates one;
 * a project edits it.
 */
export function ProjectDialog({
  open,
  project,
  hosts,
  defaultHostId,
  onClose,
  onSave,
}: {
  open: boolean;
  project: Project | null;
  hosts: HostInfo[];
  /** The host a new project starts on, e.g. the one the panel shows. */
  defaultHostId?: number;
  onClose: () => void;
  onSave: (input: ProjectInput) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [hostId, setHostId] = useState("");
  const [path, setPath] = useState("");
  const [tags, setTags] = useState("");
  const [command, setCommand] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(project?.name ?? "");
    setHostId(
      project
        ? String(project.hostId)
        : defaultHostId !== undefined &&
            hosts.some((host) => host.id === defaultHostId)
          ? String(defaultHostId)
          : hosts[0]
            ? String(hosts[0].id)
            : "",
    );
    setPath(project?.path ?? "");
    setTags(project?.tags.join(", ") ?? "");
    setCommand(project?.command ?? "");
  }, [open, project, hosts, defaultHostId]);

  async function save() {
    if (!name.trim()) return void toast.error(t("dialog.nameRequired"));
    if (!hostId) return void toast.error(t("dialog.hostRequired"));
    if (!path.trim()) return void toast.error(t("dialog.pathRequired"));
    setSaving(true);
    try {
      await onSave({
        hostId: Number(hostId),
        name: name.trim(),
        path: path.trim(),
        tags: parseTagInput(tags),
        command: command.trim() || null,
      });
      onClose();
    } catch (error) {
      toast.error(errorMessage(error) || t("dialog.saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  // A project whose host is gone keeps its id selectable, so saving other
  // changes does not silently move it.
  const missingHost =
    project && !hosts.some((host) => host.id === project.hostId);

  return (
    <InlineView
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={t(project ? "dialog.editTitle" : "dialog.newTitle")}
      footer={
        <FormFooter
          onCancel={onClose}
          onSave={() => void save()}
          saving={saving}
        />
      }
    >
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <Field id="pm-name" label={t("dialog.name")}>
          <Input
            id="pm-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("dialog.namePlaceholder")}
            autoFocus
          />
        </Field>
        <Field id="pm-host" label={t("dialog.host")}>
          <Select2
            id="pm-host"
            value={hostId}
            onChange={(e) => setHostId(e.target.value)}
            placeholder={t("dialog.hostPlaceholder")}
            aria-label={t("dialog.host")}
          >
            {missingHost && (
              <option value={String(project.hostId)}>
                {t("panel.hostMissing")}
              </option>
            )}
            {hosts.map((host) => (
              <option key={host.id} value={String(host.id)}>
                {hostLabel(host)}
              </option>
            ))}
          </Select2>
        </Field>
        <Field
          id="pm-path"
          label={t("dialog.path")}
          hint={t("dialog.pathHint")}
        >
          <Input
            id="pm-path"
            value={path}
            onChange={(e) => setPath(e.target.value)}
            placeholder="/home/dev/repos/my-project"
            className="font-mono"
          />
        </Field>
        <Field
          id="pm-tags"
          label={t("dialog.tags")}
          hint={t("dialog.tagsHint")}
        >
          <Input
            id="pm-tags"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            placeholder={t("dialog.tagsPlaceholder")}
          />
        </Field>
        <Field
          id="pm-command"
          label={t("dialog.command")}
          hint={t("dialog.commandHint")}
        >
          <Input
            id="pm-command"
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            placeholder="claude"
            className="font-mono"
          />
        </Field>
        {/* Enter in any field saves. */}
        <button type="submit" hidden />
      </form>
    </InlineView>
  );
}
