import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import ErrorBoundary from './components/ErrorBoundary';
import { ToastProvider } from './components/Toast';
import UpdatePrompt from './components/UpdatePrompt';
import { AuthProvider } from './hooks/useAuth';
import './index.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {/* Outermost, so a crash inside a provider still renders the fallback. */}
    <ErrorBoundary>
      <ToastProvider>
        {/* Inside ToastProvider so it can raise the "new version" toast. */}
        <UpdatePrompt />
        <AuthProvider>
          <App />
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  </StrictMode>
);
