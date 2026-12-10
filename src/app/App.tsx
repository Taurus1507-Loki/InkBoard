import React from 'react';
import { BrowserRouter, Link, Route, Routes, useParams } from 'react-router-dom';
import { BookOpen, Moon, PenTool, Sun } from 'lucide-react';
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
            Drawing Canvas
          </Link>
        </nav>
      </div>

      <div className="flex items-center gap-2">
        <span className="hidden rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-medium text-white/95 sm:inline-block">
          Local-First · Offline Ready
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

function DashboardRoute() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 p-6">
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold text-[var(--text-primary)]">
              Local Workspace
            </h1>
            <p className="text-sm text-[var(--text-secondary)]">
              Handwritten digital notebook, infinite engineering whiteboard, deterministic
              diagram-as-code, and Markdown technical docs — stored locally in your browser.
            </p>
          </div>
          <Link
            to="/editor/scratchpad"
            className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--accent-primary-hover)]"
          >
            <BookOpen className="h-4 w-4" aria-hidden="true" />
            Open Canvas
          </Link>
        </div>
      </section>

      <section
        aria-label="Theme ink palette preview"
        className="grid gap-4 sm:grid-cols-3"
      >
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
          <div className="flex items-center gap-2">
            <span
              className="h-3.5 w-3.5 rounded-full"
              style={{ backgroundColor: 'var(--ink-amber)' }}
            />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Charcoal &amp; Amber Ink
            </h2>
          </div>
          <p className="mt-2 text-xs text-[var(--text-secondary)]">
            High-contrast charcoal writing surface paired with amber, lime, and warm cream vector
            ink presets.
          </p>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
          <div className="flex items-center gap-2">
            <span
              className="h-3.5 w-3.5 rounded-full"
              style={{ backgroundColor: 'var(--ink-lime)' }}
            />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              100% Local &amp; Non-AI
            </h2>
          </div>
          <p className="mt-2 text-xs text-[var(--text-secondary)]">
            No accounts, no AI services, and no network required after installation. All data is
            stored as editable structured records.
          </p>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
          <div className="flex items-center gap-2">
            <span
              className="h-3.5 w-3.5 rounded-full"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Phase 0 Foundation Ready
            </h2>
          </div>
          <p className="mt-2 text-xs text-[var(--text-secondary)]">
            Canonical schema, IndexedDB database, strict TypeScript build, and automated test
            suites are active.
          </p>
        </div>
      </section>
    </main>
  );
}

function EditorPlaceholderRoute() {
  const { fileId } = useParams();
  return (
    <main className="flex flex-1 flex-col items-center justify-center bg-[var(--bg-canvas)] p-6 text-center">
      <div className="max-w-md space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <h1 className="text-lg font-semibold text-[var(--text-primary)]">
          Editor Workspace ({fileId ?? 'untitled'})
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Phase 0 shell route verified. The interactive Konva ink canvas engine activates in V0.1.
        </p>
      </div>
    </main>
  );
}

export function App() {
  return (
    <AppErrorBoundary>
      <BrowserRouter>
        <div className="flex h-full flex-col bg-[var(--bg-app)] text-[var(--text-primary)]">
          <TopShellBar />
          <Routes>
            <Route path="/" element={<DashboardRoute />} />
            <Route path="/editor/:fileId" element={<EditorPlaceholderRoute />} />
          </Routes>
        </div>
      </BrowserRouter>
    </AppErrorBoundary>
  );
}

export default App;
