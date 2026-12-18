import React, { useEffect, useState } from 'react';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { Box, Download, Moon, PenTool, Smartphone, Sun, WifiOff, X } from 'lucide-react';
import { Dashboard } from '@/features/notebooks/Dashboard';
import { EditorWorkspace } from '@/features/canvas/EditorWorkspace';
import { useThemeStore } from './themeStore';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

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
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [showMobileTip, setShowMobileTip] = useState(false);
  const [isStandalone] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia?.('(display-mode: standalone)').matches ||
        Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone)
      : false,
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => setInstallEvent(null);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const handleInstallClick = async () => {
    if (installEvent) {
      await installEvent.prompt();
      await installEvent.userChoice;
      setInstallEvent(null);
    } else {
      setShowMobileTip((v) => !v);
    }
  };

  return (
    <header
      className="relative flex h-12 shrink-0 items-center justify-between gap-2 border-b px-3 sm:px-4"
      style={{
        backgroundColor: 'var(--accent-bar-bg)',
        borderColor: 'var(--accent-bar-border)',
        color: 'var(--accent-bar-text)',
      }}
    >
      <div className="flex min-w-0 items-center gap-2 sm:gap-4">
        <Link
          to="/"
          className="flex shrink-0 items-center gap-1.5 rounded-md px-1 py-1 text-sm font-semibold tracking-tight text-white hover:bg-white/10 sm:gap-2 sm:px-1.5"
        >
          <PenTool className="h-4 w-4 text-[var(--ink-amber)]" aria-hidden="true" />
          <span className="hidden truncate sm:inline">{brandName}</span>
          <span className="truncate sm:hidden">InkBoard</span>
        </Link>
        <nav aria-label="Primary navigation" className="flex items-center gap-1 text-xs">
          <Link
            to="/"
            className="hidden rounded-md px-2.5 py-1.5 font-medium text-white/90 hover:bg-white/15 hover:text-white sm:inline-block"
          >
            Dashboard
          </Link>
          <Link
            to="/editor/scratchpad"
            className="shrink-0 rounded-md px-2 py-1.5 font-medium text-white/90 hover:bg-white/15 hover:text-white sm:px-2.5"
          >
            Open Canvas
          </Link>
          <Link
            to="/editor/scratchpad?view=stage3d"
            data-testid="top-nav-3d-stage"
            className="inline-flex shrink-0 items-center gap-1 rounded-md bg-amber-400/20 px-2 py-1.5 font-semibold text-amber-200 ring-1 ring-amber-300/40 hover:bg-amber-400/30 hover:text-white sm:px-2.5"
          >
            <Box className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
            <span>3D Stage</span>
          </Link>
        </nav>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <span
          data-testid="network-status"
          className="inline-flex items-center gap-1 rounded-full bg-white/15 px-1.5 py-0.5 text-[10px] font-medium text-white/95 sm:px-2.5 sm:text-[11px]"
        >
          {!isOnline && <WifiOff className="h-3 w-3 text-amber-300" aria-hidden="true" />}
          <span className="md:hidden">v0.6.1</span>
          <span className="hidden md:inline">
            {isOnline ? 'v0.6.1 · Offline Ready' : 'v0.6.1 · Offline Mode'}
          </span>
        </span>
        {!isStandalone && (
          <button
            type="button"
            data-testid="install-pwa-btn"
            onClick={() => void handleInstallClick()}
            title="Install InkBoard Studio as an offline app on your tablet, phone, or PC"
            className="inline-flex h-8 items-center gap-1 rounded-md bg-white/15 px-2 text-xs font-medium text-white hover:bg-white/25"
          >
            {installEvent ? (
              <Download className="h-3.5 w-3.5 text-[var(--ink-lime)]" aria-hidden="true" />
            ) : (
              <Smartphone className="h-3.5 w-3.5 text-[var(--ink-amber)]" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{installEvent ? 'Install App' : 'Tablet / Phone'}</span>
          </button>
        )}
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

      {showMobileTip && (
        <div
          role="dialog"
          aria-label="Install on tablet or phone"
          className="absolute right-3 top-14 z-50 w-80 max-w-[calc(100vw-24px)] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4 text-xs text-[var(--text-primary)] shadow-2xl"
        >
          <div className="mb-2 flex items-center justify-between font-semibold">
            <span className="inline-flex items-center gap-1.5">
              <Smartphone className="h-4 w-4 text-[var(--ink-amber)]" />
              Install on Tablet &amp; Phone (Offline)
            </span>
            <button
              type="button"
              onClick={() => setShowMobileTip(false)}
              aria-label="Close install guide"
              className="rounded p-0.5 hover:bg-[var(--bg-surface-hover)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <ul className="space-y-1.5 text-[var(--text-secondary)]">
            <li>
              <strong className="text-[var(--text-primary)]">Android (Chrome/Edge):</strong> Open
              the HTTPS app link, tap <strong>⋮ Menu → Install app</strong> (or Add to Home screen).
            </li>
            <li>
              <strong className="text-[var(--text-primary)]">iPad / iPhone (Safari):</strong> Open
              the HTTPS app link, tap the <strong>Share</strong> icon →{' '}
              <strong>Add to Home Screen</strong>.
            </li>
            <li>
              <strong className="text-[var(--text-primary)]">Stylus tip:</strong> Inside the editor,
              tap <strong>Touch: Pan</strong> in the top bar so your stylus draws while your finger
              pans cleanly.
            </li>
          </ul>
        </div>
      )}
    </header>
  );
}

export function App() {
  return (
    <AppErrorBoundary>
      <BrowserRouter basename={import.meta.env.BASE_URL}>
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
