import { useEffect, useState } from 'react';
import {
  getDriveSyncState,
  subscribeDriveSyncState,
  type DriveSyncState,
} from './driveSync';

export function useDriveSync(): DriveSyncState {
  const [state, setState] = useState<DriveSyncState>(() => getDriveSyncState());

  useEffect(() => {
    return subscribeDriveSyncState(setState);
  }, []);

  return state;
}
