import {
  Archive,
  ArchiveRestore,
  Check,
  ChevronDown,
  Loader2,
  Pencil,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { ApiError } from "../../api/client";
import { useAppState } from "../../context/AppStateContext";
import type { GroupMember } from "../../types/domain";
import { UserAvatar } from "../ui/UserAvatar";

const MAX_NAME_LENGTH = 40;

interface ManagedMembersSectionProps {
  groupId: string;
  members: GroupMember[];
  isAdmin: boolean;
  onFeedback: (message: string) => void;
}

/** Badge reutilizable para marcar perfiles que no usan la app. */
export function NoAccountBadge() {
  return (
    <span className="inline-flex items-center rounded-full border border-border bg-canvas-deep px-2 py-0.5 text-[10px] font-bold text-ink-muted">
      Sin cuenta
    </span>
  );
}

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof ApiError ? err.message : fallback;
}

/**
 * Miembros sin cuenta del grupo (personas que juegan pero no usan la app).
 * Cualquier miembro puede agregarlos; solo admins renombran, archivan o eliminan.
 */
export function ManagedMembersSection({
  groupId,
  members,
  isAdmin,
  onFeedback,
}: ManagedMembersSectionProps) {
  const { createManagedMember, updateManagedMember, removeGroupMember } =
    useAppState();

  const active = members.filter((m) => m.isManaged && !m.archived);
  const archived = members.filter((m) => m.isManaged && m.archived);

  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const run = async (id: string, fn: () => Promise<void>, fallback: string) => {
    setBusyId(id);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(errorMessage(err, fallback));
    } finally {
      setBusyId(null);
    }
  };

  const handleAdd = (e: FormEvent) => {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    void run(
      "__new__",
      async () => {
        await createManagedMember(groupId, name);
        setNewName("");
        setAdding(false);
        onFeedback(`Agregaste a "${name}" como miembro sin cuenta.`);
      },
      "No se pudo agregar el miembro.",
    );
  };

  const handleRename = (e: FormEvent, member: GroupMember) => {
    e.preventDefault();
    const name = editName.trim();
    if (!name || name === member.user.displayName) {
      setEditingId(null);
      return;
    }
    void run(
      member.user.id,
      async () => {
        await updateManagedMember(groupId, member.user.id, {
          displayName: name,
        });
        setEditingId(null);
      },
      "No se pudo renombrar.",
    );
  };

  const inputClass =
    "min-h-10 min-w-0 flex-1 rounded-xl border border-border bg-surface px-3 text-base sm:text-sm text-ink placeholder:text-ink-subtle focus:border-forest-600 focus:outline-none focus:ring-2 focus:ring-forest-600/15";
  const iconButtonClass =
    "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-ink-subtle hover:border-border-strong hover:text-ink transition disabled:opacity-50";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-ink-subtle">
            Miembros sin cuenta
          </h3>
          <p className="text-[11px] text-ink-subtle">
            Personas que juegan con ustedes pero no usan la app. Se pueden
            anotar en partidas; no votan ni confirman juntadas.
          </p>
        </div>
        {!adding && (
          <button
            type="button"
            onClick={() => {
              setAdding(true);
              setError(null);
            }}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-bold text-ink hover:border-border-strong transition"
          >
            <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
            Agregar miembro sin cuenta
          </button>
        )}
      </div>

      {adding && (
        <form onSubmit={handleAdd} className="flex items-center gap-2">
          <label htmlFor="managed-member-name" className="sr-only">
            Nombre del miembro sin cuenta
          </label>
          <input
            id="managed-member-name"
            autoFocus
            value={newName}
            maxLength={MAX_NAME_LENGTH}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Ej: Abuela Marta"
            className={inputClass}
          />
          <button
            type="submit"
            disabled={!newName.trim() || busyId === "__new__"}
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-forest-600 px-3.5 text-xs font-bold text-white hover:bg-forest-700 transition disabled:opacity-50"
          >
            {busyId === "__new__" ? (
              <Loader2
                className="h-3.5 w-3.5 animate-spin"
                aria-hidden="true"
              />
            ) : (
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Agregar
          </button>
          <button
            type="button"
            onClick={() => {
              setAdding(false);
              setNewName("");
            }}
            aria-label="Cancelar"
            className={iconButtonClass}
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </form>
      )}

      {error && (
        <p role="alert" className="text-xs font-semibold text-terracotta-700">
          {error}
        </p>
      )}

      {active.length > 0 && (
        <ul className="divide-y divide-border rounded-2xl border border-border bg-canvas/40">
          {active.map((member) => {
            const busy = busyId === member.user.id;
            const isEditing = editingId === member.user.id;
            return (
              <li
                key={member.user.id}
                className="flex flex-wrap items-center justify-between gap-3 p-3.5"
              >
                {isEditing ? (
                  <form
                    onSubmit={(e) => handleRename(e, member)}
                    className="flex w-full items-center gap-2"
                  >
                    <label
                      htmlFor={`rename-${member.user.id}`}
                      className="sr-only"
                    >
                      Nuevo nombre
                    </label>
                    <input
                      id={`rename-${member.user.id}`}
                      autoFocus
                      value={editName}
                      maxLength={MAX_NAME_LENGTH}
                      onChange={(e) => setEditName(e.target.value)}
                      className={inputClass}
                    />
                    <button
                      type="submit"
                      disabled={!editName.trim() || busy}
                      aria-label="Guardar nombre"
                      className={iconButtonClass}
                    >
                      {busy ? (
                        <Loader2
                          className="h-3.5 w-3.5 animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      aria-label="Cancelar"
                      className={iconButtonClass}
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </form>
                ) : (
                  <>
                    <div className="flex min-w-0 items-center gap-3">
                      <UserAvatar
                        user={member.user}
                        className="h-10 w-10 text-xs shadow-2xs"
                      />
                      <div className="flex min-w-0 items-center gap-2">
                        <p className="truncate text-sm font-bold text-ink">
                          {member.user.displayName}
                        </p>
                        <NoAccountBadge />
                      </div>
                    </div>
                    {isAdmin && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setEditingId(member.user.id);
                            setEditName(member.user.displayName);
                            setError(null);
                          }}
                          aria-label={`Renombrar a ${member.user.displayName}`}
                          title="Renombrar"
                          className={iconButtonClass}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void run(
                              member.user.id,
                              () =>
                                updateManagedMember(groupId, member.user.id, {
                                  archived: true,
                                }),
                              "No se pudo archivar.",
                            )
                          }
                          aria-label={`Archivar a ${member.user.displayName}`}
                          title="Archivar (se conserva en el historial)"
                          className={iconButtonClass}
                        >
                          <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void run(
                              member.user.id,
                              () => removeGroupMember(groupId, member.user.id),
                              "No se pudo eliminar.",
                            )
                          }
                          aria-label={`Eliminar a ${member.user.displayName}`}
                          title="Eliminar (solo si no tiene partidas)"
                          className={`${iconButtonClass} hover:border-terracotta-200 hover:bg-terracotta-50 hover:text-terracotta-600`}
                        >
                          {busy ? (
                            <Loader2
                              className="h-3.5 w-3.5 animate-spin"
                              aria-hidden="true"
                            />
                          ) : (
                            <Trash2
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {active.length === 0 && !adding && (
        <p className="rounded-2xl border border-dashed border-border px-4 py-3 text-xs text-ink-muted">
          Todavía no hay miembros sin cuenta. También podés agregarlos al
          registrar una partida.
        </p>
      )}

      {archived.length > 0 && (
        <div>
          <button
            type="button"
            aria-expanded={showArchived}
            onClick={() => setShowArchived((v) => !v)}
            className="inline-flex min-h-8 items-center gap-1 text-xs font-bold text-ink-muted hover:text-ink"
          >
            <ChevronDown
              className={`h-3.5 w-3.5 transition ${showArchived ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
            Archivados ({archived.length})
          </button>
          {showArchived && (
            <ul className="mt-2 divide-y divide-border rounded-2xl border border-border bg-canvas/40">
              {archived.map((member) => (
                <li
                  key={member.user.id}
                  className="flex items-center justify-between gap-3 p-3"
                >
                  <span className="truncate text-sm text-ink-muted">
                    {member.user.displayName}
                  </span>
                  {isAdmin && (
                    <button
                      type="button"
                      disabled={busyId === member.user.id}
                      aria-label={`Restaurar a ${member.user.displayName}`}
                      onClick={() =>
                        void run(
                          member.user.id,
                          () =>
                            updateManagedMember(groupId, member.user.id, {
                              archived: false,
                            }),
                          "No se pudo restaurar.",
                        )
                      }
                      className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg border border-border bg-surface px-2.5 text-[11px] font-bold text-ink-muted hover:text-ink transition disabled:opacity-50"
                    >
                      <ArchiveRestore className="h-3 w-3" aria-hidden="true" />
                      Restaurar
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
