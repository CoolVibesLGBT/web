import { normalizeLanguage } from '@/i18n/language';
import React, { createContext, useContext, useState, useEffect } from "react";
import { api } from "../services/api";
import { useTranslation } from 'react-i18next';


export interface LocalizedString {
  [langCode: string]: string;
}

export interface AttributeItem {
  id: string;
  name: LocalizedString;
  display_order: number;
}

export interface GroupedAttribute {
  category: string;
  attributes: AttributeItem[];
}

export interface InitialItem {
  id: string;
  name: LocalizedString;
  display_order: number;
  [key: string]: unknown;
}

export interface CheckInTagItem extends InitialItem {
  tag: string;
  icon?: string | null;
  thumb?: string | null;
  category?: string;
  is_visible?: boolean;
}

export interface ReportKind {
  key: string;
  name?: LocalizedString;
  display_order?: number;
  [key: string]: unknown;
}

export interface LanguageInfo {
  code: string;
  name: string;
  flag: string;
  [key: string]: unknown;
}

export interface InitialData {
  registration_captcha?: { enabled: boolean; site_key?: string };
  vapid_public_key: string;
  preferences: {
    interests?: unknown[];
    fantasies?: unknown[];
    attributes?: unknown[];
    gender_identities?: unknown[];
    sexual_orientations?: unknown[];
    sexual_roles?: unknown[];
    [key: string]: unknown;
  } | Record<string, unknown>;
  event_kinds: (InitialItem & { kind: string; description?: LocalizedString })[];
  report_kinds: ReportKind[];
  checkin_tag_types: CheckInTagItem[];
  countries: Record<string, InitialItem>;
  languages: Record<string, LanguageInfo>;
  status: string;
  attributes?: GroupedAttribute[];
  gender_identities?: InitialItem[];
  sexual_orientations?: InitialItem[];
  sexual_roles?: InitialItem[];
  fantasies?: InitialItem[];
  interests?: InitialItem[];
}

const EMPTY_INITIAL_DATA: InitialData = {
  vapid_public_key: '',
  preferences: {},
  event_kinds: [],
  report_kinds: [],
  checkin_tag_types: [],
  countries: {},
  languages: {},
  status: 'offline',
};

interface AppContextType {
  data: InitialData | null;
  refresh: () => Promise<void>;
  loading: boolean;
  error: boolean;
  defaultLanguage: string;
}

const AppContext = createContext<AppContextType>({
  data: null,
  refresh: async () => { },
  loading: true,
  error: false,
  defaultLanguage: "en",
});

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [data, setData] = useState<InitialData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const { i18n } = useTranslation('common');
  const defaultLanguage = normalizeLanguage(i18n.language);


  const refresh = async () => {
    setLoading(true);
    setError(false);
    try {
      const res = await api.fetchInitialSync() as InitialData;
      setData(res || null);
    } catch (err) {
      setError(true);
      console.error("Initial sync failed:", err);
      setData((prev) => prev ?? EMPTY_INITIAL_DATA);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
  }, []);

  return (
    <AppContext.Provider value={{
      data,
      refresh,
      loading,
      error,
      defaultLanguage,
    }}>
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => useContext(AppContext);
