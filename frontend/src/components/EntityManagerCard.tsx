import { useState, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Plus, Pencil, Check, Trash2, X, AlertCircle } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ConfirmDialog from "@/components/ConfirmDialog";
import { toast } from "@/components/ui/toast-store";
import type { Category, PaymentMethod } from "@/api/types";

export type Entity = Category | PaymentMethod;

interface EntityManagerCardProps {
  title: string;
  description?: string;
  entities: Entity[];
  loading: boolean;
  onCreate: (name: string) => Promise<void>;
  onRename: (id: number, name: string) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
  i18n: {
    add: string;
    rename: string;
    delete: string;
    emptyHint: string;
    namePlaceholder: string;
  };
}

export default function EntityManagerCard({
  title,
  description,
  entities,
  loading,
  onCreate,
  onRename,
  onDelete,
  i18n,
}: EntityManagerCardProps) {
  const { t } = useTranslation();
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState("");
  const [error, setError] = useState<string>("");
  const [deleteTarget, setDeleteTarget] = useState<Entity | null>(null);

  const mapError = useCallback(
    (detail: string, count?: number): string => {
      if (detail.includes("in use") && count != null) {
        return t("settings.deleteBlockedInUse", { count });
      }
      if (
        detail === "Category already exists" ||
        detail === "Payment method already exists"
      ) {
        return t("errors.entityNameExists");
      }
      return detail;
    },
    [t]
  );

  const extractError = (err: unknown): { detail: string; count?: number } => {
    const body = (
      err as { response?: { data?: { detail?: unknown; count?: number } } }
    )?.response?.data;
    const detail = typeof body?.detail === "string" ? body.detail : "Error";
    const count = typeof body?.count === "number" ? body.count : undefined;
    return { detail, count };
  };

  const handleCreate = async () => {
    const name = newName.trim();
    if (!name) return;
    setCreating(true);
    setError("");
    try {
      await onCreate(name);
      setNewName("");
      toast({ title: t("settings.createdToast", { name }) });
    } catch (err: unknown) {
      const { detail, count } = extractError(err);
      setError(mapError(detail, count));
    } finally {
      setCreating(false);
    }
  };

  const startEdit = (entity: Entity) => {
    setEditingId(entity.id);
    setEditName(entity.name);
    setError("");
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditName("");
  };

  const commitRename = async (id: number) => {
    const name = editName.trim();
    if (!name) return;
    setError("");
    try {
      await onRename(id, name);
      setEditingId(null);
      setEditName("");
      toast({ title: t("settings.renamedToast", { name }) });
    } catch (err: unknown) {
      const { detail } = extractError(err);
      setError(mapError(detail));
    }
  };

  const handleDelete = async (id: number, name: string) => {
    setError("");
    try {
      await onDelete(id);
      toast({ title: t("settings.deletedToast", { name }) });
    } catch (err: unknown) {
      const { detail, count } = extractError(err);
      setError(mapError(detail, count));
      throw err;
    }
  };

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </CardHeader>
        <CardContent className="space-y-4">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-destructive-border bg-destructive-surface px-3 py-2 text-sm text-destructive"
            >
              <AlertCircle
                className="mt-0.5 size-4 shrink-0"
                aria-hidden="true"
              />
              <span>{error}</span>
            </div>
          )}

          <div className="flex gap-2">
            <Input
              placeholder={i18n.namePlaceholder}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleCreate();
                }
              }}
            />
            <Button
              type="button"
              variant="outline"
              onClick={handleCreate}
              disabled={creating || !newName.trim()}
            >
              <Plus className="size-4 text-primary" aria-hidden="true" />
              {i18n.add}
            </Button>
          </div>

          {loading ? (
            <div className="space-y-2" role="status" aria-live="polite">
              <div className="h-10 rounded-lg bg-muted/60 animate-pulse" />
              <div className="h-10 rounded-lg bg-muted/60 animate-pulse" />
            </div>
          ) : entities.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border px-4 py-5 text-center text-sm text-muted-foreground">
              {i18n.emptyHint}
            </p>
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {entities.map((entity) => (
                <li
                  key={entity.id}
                  className="flex items-center gap-2 px-3 py-2 transition-colors hover:bg-muted/35"
                >
                  {editingId === entity.id ? (
                    <>
                      <Input
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            commitRename(entity.id);
                          }
                          if (e.key === "Escape") {
                            e.preventDefault();
                            cancelEdit();
                          }
                        }}
                        className="h-8 bg-card"
                        autoFocus
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => commitRename(entity.id)}
                        aria-label={i18n.rename}
                      >
                        <Check
                          className="size-4 text-primary"
                          aria-hidden="true"
                        />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        onClick={cancelEdit}
                        aria-label={t("settings.cancel")}
                      >
                        <X className="size-4" aria-hidden="true" />
                      </Button>
                    </>
                  ) : (
                    <>
                      <span
                        className="min-w-0 flex-1 truncate text-sm text-foreground"
                        title={entity.name}
                      >
                        {entity.name}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => startEdit(entity)}
                        aria-label={i18n.rename}
                      >
                        <Pencil className="size-3.5" aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="text-muted-foreground hover:text-destructive"
                        onClick={() => setDeleteTarget(entity)}
                        aria-label={i18n.delete}
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      </Button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={deleteTarget != null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={t("settings.confirmDeleteTitle")}
        message={t("settings.confirmDeleteMessage", {
          name: deleteTarget?.name ?? "",
        })}
        confirmLabel={t("settings.confirmDeleteConfirm")}
        cancelLabel={t("settings.confirmDeleteCancel")}
        destructive
        onConfirm={async () => {
          if (deleteTarget) {
            await handleDelete(deleteTarget.id, deleteTarget.name);
            setDeleteTarget(null);
          }
        }}
      />
    </>
  );
}
