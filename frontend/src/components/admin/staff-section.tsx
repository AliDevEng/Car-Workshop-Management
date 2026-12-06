'use client';

import {
  ChevronDownIcon,
  RotateCcwIcon,
  ShieldCheckIcon,
  UserRoundXIcon,
  WrenchIcon,
} from 'lucide-react';
import { useState } from 'react';
import { USER_ROLE_LABELS, type User, type UserRole } from 'shared';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { CreateUserDialog } from '@/components/admin/create-user-dialog';
import { useCurrentUser } from '@/components/admin/current-user';
import { notifyError, notifySuccess } from '@/components/admin/notify';
import { AdminLoader } from '@/components/admin/admin-loader';
import { ErrorState } from '@/components/admin/states';
import { StatusBadge } from '@/components/admin/status-badge';
import { userAccountStatus } from '@/components/admin/status';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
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

  const RoleIcon = nextRole === 'ADMIN' ? ShieldCheckIcon : WrenchIcon;

  return (
    <div className="flex flex-col items-start gap-1.5 sm:items-end">
      <div className="flex flex-wrap gap-2 sm:justify-end">
        {user.isActive ? (
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={isLastActiveAdmin}
              onClick={() => {
                setPending('changeRole');
              }}
            >
              <RoleIcon aria-hidden="true" />
              {roleLabel}
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="border-destructive/40 text-destructive hover:bg-destructive/10"
              disabled={isLastActiveAdmin}
              onClick={() => {
                setPending('deactivate');
              }}
            >
              <UserRoundXIcon aria-hidden="true" />
              Inaktivera
            </Button>
          </>
        ) : (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setPending('reactivate');
            }}
          >
            <RotateCcwIcon aria-hidden="true" />
            Återaktivera
          </Button>
        )}
      </div>
      {isLastActiveAdmin ? (
        <p className="max-w-[40ch] text-xs text-muted-foreground sm:text-right">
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

function initialsOf(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter((part) => part !== '');
  const first = parts[0]?.charAt(0) ?? '';
  const last =
    parts.length > 1 ? (parts[parts.length - 1]?.charAt(0) ?? '') : '';
  return `${first}${last}`.toUpperCase() || '?';
}

/**
 * One account: identity on the left, role and status in the middle, actions
 * on the right. A single flex-wrap layout serves every width — it wraps under
 * the identity on a phone instead of forcing a sideways-scrolling table that
 * hides the actions.
 */
function StaffRow({
  user,
  isSelf,
  isLastActiveAdmin,
}: {
  readonly user: User;
  readonly isSelf: boolean;
  readonly isLastActiveAdmin: boolean;
}) {
  return (
    <li
      className={cn(
        'flex flex-wrap items-center gap-x-4 gap-y-3 rounded-sharp border border-border bg-card p-3 md:px-4',
        !user.isActive && 'bg-muted/50',
      )}
    >
      <div className="flex min-w-0 flex-1 basis-60 items-center gap-3">
        <span
          aria-hidden="true"
          className={cn(
            'grid size-10 shrink-0 place-items-center rounded-full text-sm font-semibold',
            user.isActive
              ? 'bg-cat-blue-soft text-cat-blue'
              : 'bg-muted text-muted-foreground',
          )}
        >
          {initialsOf(user.name)}
        </span>
        <div className="min-w-0">
          <p
            className={cn(
              'truncate font-medium',
              !user.isActive && 'text-muted-foreground',
            )}
          >
            {user.name}
            {isSelf ? (
              <span className="font-normal text-muted-foreground"> (du)</span>
            ) : null}
          </p>
          <p className="truncate text-xs text-muted-foreground">{user.email}</p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Badge tone={user.role === 'ADMIN' ? 'signal' : 'neutral'}>
          {user.role === 'ADMIN' ? (
            <ShieldCheckIcon aria-hidden="true" />
          ) : (
            <WrenchIcon aria-hidden="true" />
          )}
          {USER_ROLE_LABELS[user.role]}
        </Badge>
        <StatusBadge status={userAccountStatus(user.isActive)} />
      </div>
      <div className="w-full sm:ml-auto sm:w-auto">
        <UserActions
          user={user}
          isSelf={isSelf}
          isLastActiveAdmin={isLastActiveAdmin}
        />
      </div>
    </li>
  );
}

/**
 * F11.2 — staff accounts, for administrators. Rendered only for an `ADMIN`;
 * the API refuses every route here to anyone else in any case.
 *
 * Active accounts come first. Deactivated ones are never deleted (history
 * must show who did what), so over time they would bury the people who can
 * actually log in — they sit behind a toggle instead.
 */
export function StaffSection() {
  const currentUser = useCurrentUser();
  const users = useUsers();
  const [showInactive, setShowInactive] = useState(false);

  const all = users.data?.data ?? [];
  const active = all.filter((user) => user.isActive);
  const inactive = all.filter((user) => !user.isActive);
  const activeAdmins = active.filter((user) => user.role === 'ADMIN');

  const renderRow = (user: User) => (
    <StaffRow
      key={user.id}
      user={user}
      isSelf={user.id === currentUser.id}
      isLastActiveAdmin={
        activeAdmins.length === 1 && activeAdmins[0]?.id === user.id
      }
    />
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
        <AdminLoader label="Hämtar personal" className="min-h-64" />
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
          <ul className="flex flex-col gap-2">{active.map(renderRow)}</ul>
          {inactive.length > 0 ? (
            <div className="flex flex-col gap-2">
              <Button
                variant="ghost"
                size="sm"
                className="w-fit text-muted-foreground"
                aria-expanded={showInactive}
                aria-controls="staff-inactive"
                onClick={() => {
                  setShowInactive((open) => !open);
                }}
              >
                <ChevronDownIcon
                  aria-hidden="true"
                  className={cn(
                    'transition-transform',
                    showInactive && 'rotate-180',
                  )}
                />
                {showInactive ? 'Dölj' : 'Visa'} inaktiverade konton (
                {inactive.length})
              </Button>
              {showInactive ? (
                <ul id="staff-inactive" className="flex flex-col gap-2">
                  {inactive.map(renderRow)}
                </ul>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
