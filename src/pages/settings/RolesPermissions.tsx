import { Badge } from '@/components/ui/badge';
import PermissionMatrix from '../../components/users/PermissionMatrix';
import {
  ROLE_DESCRIPTIONS, ROLE_LABELS, ROLE_PERMISSIONS, USER_ROLES,
} from '../../lib/permissions';
import { SettingsPanelHeader } from './SettingsPanel';

export default function RolesPermissions() {
  return (
    <div>
      <SettingsPanelHeader title="Roles and permissions" description="What each role can see and do. The same rules control the menus, pages and server, so this list is always current. Change a person’s role on their user record." />

      <div className="space-y-6 px-5 py-6 sm:px-7">
      <div className="grid grid-cols-1 border-l border-t border-border md:grid-cols-2 xl:grid-cols-3">
        {USER_ROLES.map((role) => {
          const permissions = ROLE_PERMISSIONS[role];
          const fullAccess = permissions.includes('manage_all');
          return (
            <section key={role} className="border-b border-r border-border bg-card p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h3 className="font-semibold text-foreground">{ROLE_LABELS[role]}</h3>
                <Badge variant={fullAccess ? 'default' : 'secondary'}>
                  {fullAccess ? 'Full access' : permissions.length === 0 ? 'Family Portal only' : `${permissions.length} permissions`}
                </Badge>
              </div>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{ROLE_DESCRIPTIONS[role]}</p>
              {role === 'TEACHER' && (
                <p className="mt-3 border-t border-border pt-3 text-xs leading-5 text-muted-foreground">
                  Full-time, part-time and volunteer are employment types, not roles. A teacher sees the classes and subjects they are assigned to.
                </p>
              )}
            </section>
          );
        })}
      </div>

      <section aria-labelledby="access-matrix" className="min-w-0">
        <h3 id="access-matrix" className="text-base font-semibold text-foreground">Access matrix</h3>
        <p className="mb-4 mt-1 text-sm text-muted-foreground">Every permission by role. Scroll sideways to see all columns.</p>
        <PermissionMatrix showAllPermissions />
      </section>
      </div>
    </div>
  );
}
