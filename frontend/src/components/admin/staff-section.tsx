'use client';

import { useState } from 'react';
import { USER_ROLE_LABELS, type User, type UserRole } from 'shared';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { CreateUserDialog } from '@/components/admin/create-user-dialog';
import { useCurrentUser } from '@/components/admin/current-user';
import { notifyError, notifySuccess } from '@/components/admin/notify';
import { ReadOnlyTable } from '@/components/admin/read-only-table';
import { ErrorState, TableSkeleton } from '@/components/admin/states';
import { StatusBadge } from '@/components/admin/status-badge';
import { userAccountStatus } from '@/components/admin/status';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api';
import { useSetUserActive, useUpdateUser, useUsers } from '@/lib/api/users';

const LAST_ADMIN_NOTE =
  'Den sista aktiva administratören kan inte inaktiveras eller bli mekaniker.';

type PendingAction = 'deactivate' | 'reactivate' | 'changeRole' | null;

/**
 * One row's actions. A component of its own because each mutation hook is
 * bound to one user id.
 *
 * F11.2.3: the last active admin's controls are disabled with the reason
 * written next to them. The API refuses the change regardless — this only
 * makes the refusal something the admin reads before clicking, not after.
 */
function UserActions({
  user,
  isLastActiveAdmin,
  isSelf,
}: {
  readonly user: User;
  readonly isLastActiveAdmin: boolean;
  readonly isSelf: boolean;
}) {
  const [pending, setPending] = useState<PendingAction>(null);
  const setActive = useSetUserActive(user.id);
  const updateUser = useUpdateUser(user.id);

  const nextRole: UserRole = user.role === 'ADMIN' ? 'MECHANIC' : 'ADMIN';
  const roleLabel = `Gör till ${USER_ROLE_LABELS[nextRole].toLowerCase()}`;

  async function confirm(): Promise<void> {
    try {
      if (pending === 'changeRole') {
        await updateUser.mutateAsync({ role: nextRole });
        notifySuccess(
          `${user.name} är nu ${USER_ROLE_LABELS[nextRole].toLowerCase()}.`,
        );
      } else if (pending === 'deactivate') {
        await setActive.mutateAsync(false);
        notifySuccess(`${user.name} har inaktiverats.`);
      } else if (pending === 'reactivate') {
        await setActive.mutateAsync(true);
        notifySuccess(`${user.name} har återaktiverats.`);
      }
      setPending(null);
    } catch (error) {
      setPending(null);
      notifyError(error);
    }
  }

  const dialog =
    pending === 'changeRole'
      ? {
          title: `${roleLabel}?`,
          description:
            nextRole === 'ADMIN'
              ? `${user.name} får tillgång till konton och inställningar.`
              : `${user.name} förlorar tillgången till konton och inställningar.`,
          confirmLabel: roleLabel,
          destructive: nextRole === 'MECHANIC',
        }
      : pending === 'deactivate'
        ? {
            title: `Inaktivera ${user.name}?`,
            description: isSelf
              ? 'Du loggas ut direkt och kan inte logga in igen förrän en annan administratör återaktiverar kontot.'
              : `${user.name} loggas ut direkt och kan inte logga in igen. Kontot och dess historik finns kvar och kan återaktiveras.`,
            confirmLabel: 'Inaktivera konto',
            destructive: true,
          }
        : {
            title: `Återaktivera ${user.name}?`,
            description: `${user.name} kan logga in igen med sitt tidigare lösenord.`,
            confirmLabel: 'Återaktivera konto',
            destructive: false,
          };

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex flex-wrap justify-end gap-2">
        {user.isActive ? (
          <>
            <Button
              variant="ghost"
              size="sm"
              disabled={isLastActiveAdmin}
              onClick={() => {
                setPending('changeRole');
              }}
            >
              {roleLabel}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={isLastActiveAdmin}
              onClick={() => {
                setPending('deactivate');
              }}
            >
              Inaktivera
            </Button>
          </>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setPending('reactivate');
            }}
          >
            Återaktivera
          </Button>
        )}
      </div>
      {isLastActiveAdmin ? (
        <p className="max-w-[32ch] text-right text-xs text-muted-foreground">
          {LAST_ADMIN_NOTE}
        </p>
      ) : null}

      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPending(null);
          }
        }}
        title={dialog.title}
        description={dialog.description}
        confirmLabel={dialog.confirmLabel}
        destructive={dialog.destructive}
        isPending={setActive.isPending || updateUser.isPending}
        onConfirm={() => {
          void confirm();
        }}
      />
    </div>
  );
}

/**
 * F11.2 — staff accounts, for administrators. Rendered only for an `ADMIN`;
 * the API refuses every route here to anyone else in any case.
 */
export function StaffSection() {
  const currentUser = useCurrentUser();
  const users = useUsers();

  const activeAdmins = (users.data?.data ?? []).filter(
    (user) => user.role === 'ADMIN' && user.isActive,
  );

  return (
    <section
      aria-labelledby="staff-heading"
      className="flex flex-col gap-4 rounded-soft border border-border bg-card p-4 md:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="staff-heading" className="text-lg font-semibold">
            Personal
          </h2>
          <p className="mt-1 max-w-[60ch] text-sm text-muted-foreground">
            Konton som kan logga in i adminpanelen. Ett konto tas aldrig bort,
            det inaktiveras, så att historiken visar vem som gjorde vad.
          </p>
        </div>
        <CreateUserDialog />
      </div>

      {users.isPending ? (
        <TableSkeleton rows={3} columns={3} />
      ) : users.isError ? (
        <ErrorState
          message="Kontona kunde inte hämtas."
          {...(users.error instanceof ApiError &&
          users.error.requestId !== undefined
            ? { requestId: users.error.requestId }
            : {})}
          onRetry={() => {
            void users.refetch();
          }}
        />
      ) : (
        <>
          {/*
           * Cards below `md`: four columns do not fit a phone, and a table
           * that scrolls sideways hides the actions — the one part of a row
           * an admin opened this screen for.
           */}
          <ul className="flex flex-col gap-3 md:hidden">
            {users.data.data.map((user) => (
              <li
                key={user.id}
                className="flex flex-col gap-3 rounded-sharp border border-border p-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {user.name}
                      {user.id === currentUser.id ? (
                        <span className="font-normal text-muted-foreground">
                          {' '}
                          (du)
                        </span>
                      ) : null}
                    </p>
                    <p className="break-all text-xs text-muted-foreground">
                      {user.email}
                    </p>
                    <p className="mt-1 text-sm">
                      {USER_ROLE_LABELS[user.role]}
                    </p>
                  </div>
                  <StatusBadge status={userAccountStatus(user.isActive)} />
                </div>
                <UserActions
                  user={user}
                  isSelf={user.id === currentUser.id}
                  isLastActiveAdmin={
                    activeAdmins.length === 1 && activeAdmins[0]?.id === user.id
                  }
                />
              </li>
            ))}
          </ul>
          <div className="hidden md:block">
            <ReadOnlyTable
              caption="Personal"
              rows={users.data.data}
              rowKey={(user) => user.id}
              empty={null}
              columns={[
                {
                  header: 'Person',
                  cell: (user) => (
                    <div className="min-w-0">
                      <p className="font-medium">
                        {user.name}
                        {user.id === currentUser.id ? (
                          <span className="font-normal text-muted-foreground">
                            {' '}
                            (du)
                          </span>
                        ) : null}
                      </p>
                      <p className="break-all text-xs text-muted-foreground">
                        {user.email}
                      </p>
                    </div>
                  ),
                },
                {
                  header: 'Roll',
                  cell: (user) => USER_ROLE_LABELS[user.role],
                },
                {
                  header: 'Status',
                  cell: (user) => (
                    <StatusBadge status={userAccountStatus(user.isActive)} />
                  ),
                },
                {
                  header: 'Åtgärder',
                  numeric: true,
                  cell: (user) => (
                    <UserActions
                      user={user}
                      isSelf={user.id === currentUser.id}
                      isLastActiveAdmin={
                        activeAdmins.length === 1 &&
                        activeAdmins[0]?.id === user.id
                      }
                    />
                  ),
                },
              ]}
            />
          </div>
        </>
      )}
    </section>
  );
}
