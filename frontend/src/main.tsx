import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { App } from './App'
import { AuthProvider } from './auth'
import { AppearanceProvider } from './appearance'
import { ToastProvider } from './ui/ui'
import { startRouter } from './router'

// antes de montar: passa a tratar os cliques em links do painel
startRouter()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastProvider>
      <AuthProvider>
        <AppearanceProvider>
          <App />
        </AppearanceProvider>
      </AuthProvider>
    </ToastProvider>
  </StrictMode>,
)
