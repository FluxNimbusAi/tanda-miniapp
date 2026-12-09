'use client';

import { ListItem } from '@worldcoin/mini-apps-ui-kit-react';
import { MiniKit } from '@worldcoin/minikit-js';
import { useMiniKit } from '@worldcoin/minikit-js/minikit-provider';
import { useEffect, useState } from 'react';
/**
 * This component is an example of how to view the permissions of a user
 * It's critical you use Minikit commands on client components
 * Read More: https://docs.world.org/mini-apps/commands/permissions
 */

const ViewPermissionsInner = () => {
  const [permissions, setPermissions] = useState<Record<string, boolean>>({});
  const { isInstalled } = useMiniKit();

  useEffect(() => {
    const fetchPermissions = async () => {
      if (isInstalled) {
        try {
          // You can also fetch this by grabbing from user
          // MiniKit.user.permissions
          const result = await MiniKit.getPermissions();
          if (result.data.status !== 'success') {
            console.log('No permissions found for user');
            return;
          }
          setPermissions(result.data.permissions || {});
          console.log('permissions', result);
        } catch (error) {
          console.error('Failed to fetch permissions:', error);
        }
      } else {
        console.log('MiniKit is not installed');
      }
    };
    fetchPermissions();
  }, [isInstalled]);

  // BATON-D: the section does not exist without items (phone: empty Permissions
  // heading stranded after OpenInWorldApp self-hid inside WA).
  if (!Object.keys(permissions).length) return null;

  return (
    <div className="grid w-full gap-4">
      <p className="text-lg font-semibold">Permissions</p>
      {permissions &&
        Object.entries(permissions).map(([permission, value]) => (
          <ListItem
            key={permission}
            description={`Enabled: ${value}`}
            label={permission}
          />
        ))}
    </div>
  );
};

export const ViewPermissions = () => {
  const [inWorldApp, setInWorldApp] = useState(false);

  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      (window as Window & { WorldApp?: unknown }).WorldApp != null
    ) {
      setInWorldApp(true);
    }
  }, []);

  if (!inWorldApp) return null;
  return <ViewPermissionsInner />;
};
