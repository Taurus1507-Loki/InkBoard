import React, { useEffect, useState } from 'react';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { Moon, PenTool, Sun, WifiOff } from 'lucide-react';
import { Dashboard } from '@/features/notebooks/Dashboard';
import { EditorWorkspace } from '@/features/canvas/EditorWorkspace';
import { useThemeStore } from './themeStore';

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message || 'Unexpected error' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="flex h-full flex-col items-center justify-center gap-4 bg-[var(--bg-app)] p-6 text-center"
        >
          <h1 className="text-xl font-semibold text-[var(--text-primary)]">
            Something went wrong
          </h1>
          <p className="max-w-md text-sm text-[var(--text-secondary)]">{this.state.message}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-md bg-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--accent-primary-hover)]"
          >
            Reload Workspace
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function TopShellBar() {
  const { theme, brandName, toggleTheme } = useThemeStore();
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return (
    <header
      className="flex h-12 shrink-0 items-center justify-between border-b px-4"
      style={{
        backgroundColor: 'var(--accent-bar-bg)',
        borderColor: 'var(--accent-bar-border)',
        color: 'var(--accent-bar-text)',
      }}
    >
      <div className="flex items-center gap-4">
        <Link
          to="/"
          className="flex items-center gap-2 rounded-md px-2 py-1 text-sm font-semibold tracking-tight text-white hover:bg-white/10"
        >
          <PenTool className="h-4 w-4 text-[var(--ink-amber)]" aria-hidden="true" />
          <span>{brandName}</span>
        </Link>
        <nav aria-label="Primary navigation" className="flex items-center gap-1 text-xs">
          <Link
            to="/"
            className="rounded-md px-2.5 py-1.5 font-medium text-white/90 hover:bg-white/15 hover:text-white"
          >
            Dashboard
          </Link>
          <Link
            to="/editor/scratchpad"
            className="rounded-md px-2.5 py-1.5 font-medium text-white/90 hover:bg-white/15 hover:text-white"
          >
            Open Canvas
          </Link>
        </nav>
      </div>

      <div className="flex items-center gap-2">
        <span
          data-testid="network-status"
          className="hidden items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-medium text-white/95 sm:inline-flex"
        >
          {!isOnline && <WifiOff className="h-3 w-3 text-amber-300" aria-hidden="true" />}
          {isOnline ? 'Local-First · Offline Ready' : 'Offline Mode · Local Storage Active'}
        </span>
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-white hover:bg-white/15"
        >
          {theme === 'dark' ? (
            <Sun className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Moon className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>
    </header>
  );
}

export function App() {
  return (
    <AppErrorBoundary>
      <BrowserRouter>
        <Routes>
          <Route
            path="/"
            element={
              <div className="flex h-full flex-col bg-[var(--bg-app)] text-[var(--text-primary)]">
                <TopShellBar />
                <Dashboard />
              </div>
            }
          />
          <Route path="/editor/:fileId" element={<EditorWorkspace />} />
        </Routes>
      </BrowserRouter>
    </AppErrorBoundary>
  );
}

export default App;
