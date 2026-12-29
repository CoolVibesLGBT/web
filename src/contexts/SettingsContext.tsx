/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import type { JSX } from 'react';

import * as React from 'react';
import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';
import { INITIAL_SETTINGS } from '../appSettings';
import type { SettingName } from '../appSettings';

type SettingsContextShape = {
  setOption: (name: SettingName, value: boolean) => void;
  settings: Record<SettingName, boolean>;
  showBottomBar: boolean;
  setShowBottomBar: (show: boolean) => void;
};

const Context: React.Context<SettingsContextShape> = createContext<SettingsContextShape>({
  setOption: (_name: SettingName, _value: boolean) => {
    return;
  },
  settings: INITIAL_SETTINGS,
  showBottomBar: true as boolean,
  setShowBottomBar: (_show: boolean) => {
    return;
  },
});

export const SettingsContext = ({
  children,
}: {
  children: ReactNode;
}): JSX.Element => {
  const [settings, setSettings] = useState(INITIAL_SETTINGS);
  const [showBottomBar, setShowBottomBar] = useState(true);

  const setOption = useCallback((setting: SettingName, value: boolean) => {
    setSettings((options) => {
      const newSettings = {
        ...options,
        [setting]: value,
      };
      localStorage.setItem('appSettings', JSON.stringify(newSettings));
      return newSettings;
    });
  }, []);

  // Load settings from localStorage on mount
  React.useEffect(() => {
    const savedSettings = localStorage.getItem('appSettings');
    if (savedSettings) {
      try {
        setSettings({ ...INITIAL_SETTINGS, ...JSON.parse(savedSettings) });
      } catch (e) {
        console.error('Failed to parse settings from localStorage', e);
      }
    }
  }, []);

  const contextValue = useMemo(() => {
    return { setOption, settings, showBottomBar, setShowBottomBar };
  }, [setOption, settings, showBottomBar]);

  return <Context.Provider value={contextValue}>{children}</Context.Provider>;
};

export const useSettings = (): SettingsContextShape => {
  return useContext(Context);
};
