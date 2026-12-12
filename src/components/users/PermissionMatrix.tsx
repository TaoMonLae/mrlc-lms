import React from 'react';
import { Badge } from '@/components/ui/badge';
import { UserRole, Permission, PERMISSION_LABELS, ROLE_LABELS, ROLE_PERMISSIONS } from '@/src/lib/permissions';
import { Check, X } from 'lucide-react';

interface PermissionMatrixProps {
  showAllPermissions?: boolean;
  className?: string;
}

// Define the key permissions to show in the matrix
const KEY_PERMISSIONS: Permission[] = [
  'manage_users',
  'manage_students',
  'manage_teachers',
  'manage_classes',
  'manage_exams',
  'manage_fees',
  'manage_library',
  'manage_announcements',
  'manage_videos',
  'view_reports',
  'export_data',
  'manage_all',
];

export default function PermissionMatrix({ showAllPermissions = false, className = '' }: PermissionMatrixProps) {
  const permissionsToShow = showAllPermissions
    ? Object.keys(PERMISSION_LABELS) as Permission[]
    : KEY_PERMISSIONS;

  const hasPermission = (role: UserRole, permission: Permission): boolean => {
    const rolePermissions = ROLE_PERMISSIONS[role] || [];
    return rolePermissions.includes(permission) || rolePermissions.includes('manage_all');
  };

  return (
    <div className={`min-w-0 space-y-4 ${className}`}>
      <div className="text-sm text-muted-foreground">
        <p>A check means the role has the permission; a cross means it does not.</p>
      </div>

      <div className="max-w-full overflow-x-auto overscroll-x-contain">
        <table className="min-w-[900px] w-full border-collapse">
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className="sticky left-0 z-[1] text-left p-3 text-sm font-semibold text-foreground bg-muted">
                Role
              </th>
              {permissionsToShow.map(permission => (
                <th key={permission} scope="col" className="text-center align-bottom p-2 text-xs font-medium leading-4 text-muted-foreground bg-muted">
                  <div className="mx-auto w-24">
                    {PERMISSION_LABELS[permission]}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Object.entries(ROLE_LABELS).map(([roleKey, roleLabel]) => {
              const role = roleKey as UserRole;
              return (
                <tr key={role} className="group border-b border-border">
                  <th scope="row" className="sticky left-0 z-[1] bg-card p-3 text-left font-medium text-sm text-foreground group-hover:bg-muted">
                    <div className="flex items-center gap-2">
                      <span className="whitespace-nowrap">{roleLabel}</span>
                    </div>
                  </th>
                  {permissionsToShow.map(permission => {
                    const hasAccess = hasPermission(role, permission);
                    return (
                      <td key={permission} className="p-2 text-center group-hover:bg-muted/50">
                        {hasAccess ? (
                          <div className="flex items-center justify-center">
                            <Check className="h-4 w-4 text-success" aria-hidden="true" />
                            <span className="sr-only">Yes</span>
                          </div>
                        ) : (
                          <div className="flex items-center justify-center">
                            <X className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                            <span className="sr-only">No</span>
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap gap-2 text-xs">
        <Badge variant="outline" className="border-border text-success">
          <Check className="h-3 w-3 mr-1" /> Has Permission
        </Badge>
        <Badge variant="outline" className="bg-muted/50 text-foreground border-border">
          <X className="h-3 w-3 mr-1" /> No Permission
        </Badge>
      </div>
    </div>
  );
}
