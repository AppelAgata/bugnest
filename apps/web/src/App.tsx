import { useEffect, useState, type ReactNode } from "react";
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from "react-router";
import { api } from "./api";
import { AuthProvider, useAuth } from "./auth";
import { AcceptInvitePage } from "./pages/AcceptInvitePage";
import { LoginPage, RegisterPage } from "./pages/AuthPages";
import { ReportPage } from "./pages/ReportPage";
import { SharedReportPage } from "./pages/SharedReportPage";
import { WorkspacePage } from "./pages/WorkspacePage";
import { WorkspacesPage } from "./pages/WorkspacesPage";

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Layout>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/invite/:token" element={<AcceptInvitePage />} />
            <Route path="/s/:token" element={<SharedReportPage />} />
            <Route path="/" element={<RequireUser><WorkspacesPage /></RequireUser>} />
            <Route path="/w/:workspaceId" element={<RequireUser><WorkspacePage /></RequireUser>} />
            <Route path="/reports/:reportId" element={<RequireUser><ReportPage /></RequireUser>} />
            <Route path="*" element={<p>Page not found. <Link to="/">Go home</Link></p>} />
          </Routes>
        </Layout>
      </AuthProvider>
    </BrowserRouter>
  );
}

function RequireUser({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <p>Loading…</p>;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  return children;
}

function Layout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  return (
    <>
      <header className="topbar">
        <Link to="/" className="brand">
          BugNest
        </Link>
        {user && (
          <nav aria-label="Account" className="row">
            <span data-testid="current-user">{user.name}</span>
            <button className="secondary" onClick={logout}>
              Log out
            </button>
          </nav>
        )}
      </header>
      <main>{children}</main>
      <ApiStatus />
    </>
  );
}

function ApiStatus() {
  const [text, setText] = useState("Checking API…");
  useEffect(() => {
    api.health().then(
      (h) => setText(`API: ${h.status}, database: ${h.database} (v${h.version})`),
      () => setText("API: unreachable"),
    );
  }, []);
  return (
    <footer className="muted" data-testid="api-status">
      {text}
    </footer>
  );
}
