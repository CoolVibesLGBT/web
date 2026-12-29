import React from 'react'
import '@/i18n'
import { ThemeProvider } from '@/contexts/ThemeContext'
import { Provider as AtomProvider } from 'jotai'
import { AuthProvider, useAuth } from '@/contexts/AuthContext'
import { AppProvider } from '@/contexts/AppContext'
import { ToolbarContext } from '@/contexts/ToolbarContext'
import { SettingsContext } from '@/contexts/SettingsContext'
import { SocketProvider } from '@/contexts/SocketContext'
import { PushNotificationSetupContext } from '@/contexts/PushNotificationSetupContext'
import { SharedHistoryContext } from '@/contexts/SharedHistoryContext'

function AccountScope({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  // Explicitly discard per-account atoms, pending dialogs and editor history.
  return <AtomProvider key={user?.public_id ?? 'guest'}>{children}</AtomProvider>
}

const Providers = ({ children }: { children: React.ReactNode }) => (
  <SettingsContext>
    <ThemeProvider>
      <AppProvider>
        <AuthProvider>
          <AccountScope>
            <SocketProvider>
              <SharedHistoryContext>
                <ToolbarContext>
                  <PushNotificationSetupContext />
                  {children}
                </ToolbarContext>
              </SharedHistoryContext>
            </SocketProvider>
          </AccountScope>
        </AuthProvider>
      </AppProvider>
    </ThemeProvider>
  </SettingsContext>
)

export default Providers
