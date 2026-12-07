import { useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router-dom';
import { ToastProvider } from './components/ui/Toast';
import { AppShell, type BreadcrumbItem } from './components/layout/AppShell';
import { DashboardPage } from './pages/DashboardPage';
import { UploadPage } from './pages/UploadPage';
import { InvoicesTablePage } from './pages/InvoicesTablePage';
import { InvoiceReviewPage } from './pages/InvoiceReviewPage';
import { FlaggedPage } from './pages/FlaggedPage';
import { DuplicatesPage } from './pages/DuplicatesPage';
import { SettingsPage } from './pages/SettingsPage';

function ShellPage({
  title,
  breadcrumbs,
  refreshKey,
  children,
}: {
  title: string;
  breadcrumbs?: BreadcrumbItem[];
  refreshKey: number;
  children: React.ReactNode;
}) {
  return (
    <AppShell pageTitle={title} breadcrumbs={breadcrumbs} refreshKey={refreshKey}>
      {children}
    </AppShell>
  );
}

function ReviewRouteWrapper({
  refreshKey,
  onChanged,
}: {
  refreshKey: number;
  onChanged: () => void;
}) {
  const { id } = useParams<{ id: string }>();
  return (
    <AppShell
      pageTitle="Invoice Review"
      breadcrumbs={[
        { label: 'Overview', to: '/' },
        { label: 'All Invoices', to: '/invoices' },
        { label: id || 'Review' },
      ]}
      refreshKey={refreshKey}
    >
      <InvoiceReviewPage onChanged={onChanged} />
    </AppShell>
  );
}

export function App() {
  const [refreshKey, setRefreshKey] = useState(0);
  const bumpRefresh = () => setRefreshKey((k) => k + 1);

  return (
    <ToastProvider>
      <BrowserRouter>
        <Routes>
          <Route
            path="/"
            element={
              <ShellPage title="Overview" refreshKey={refreshKey}>
                <DashboardPage />
              </ShellPage>
            }
          />
          <Route
            path="/invoices"
            element={
              <ShellPage
                title="All Invoices"
                breadcrumbs={[{ label: 'Overview', to: '/' }, { label: 'All Invoices' }]}
                refreshKey={refreshKey}
              >
                <InvoicesTablePage mode="all" />
              </ShellPage>
            }
          />
          <Route
            path="/pending"
            element={
              <ShellPage
                title="Pending Review"
                breadcrumbs={[{ label: 'Overview', to: '/' }, { label: 'Pending Review' }]}
                refreshKey={refreshKey}
              >
                <InvoicesTablePage mode="pending" />
              </ShellPage>
            }
          />
          <Route
            path="/verified"
            element={
              <ShellPage
                title="Verified Invoices"
                breadcrumbs={[{ label: 'Overview', to: '/' }, { label: 'Verified' }]}
                refreshKey={refreshKey}
              >
                <InvoicesTablePage mode="verified" />
              </ShellPage>
            }
          />
          <Route
            path="/flagged"
            element={
              <ShellPage
                title="Flagged Invoices"
                breadcrumbs={[{ label: 'Overview', to: '/' }, { label: 'Flagged' }]}
                refreshKey={refreshKey}
              >
                <FlaggedPage />
              </ShellPage>
            }
          />
          <Route
            path="/duplicates"
            element={
              <ShellPage
                title="Duplicate Invoices"
                breadcrumbs={[{ label: 'Overview', to: '/' }, { label: 'Duplicate Invoices' }]}
                refreshKey={refreshKey}
              >
                <DuplicatesPage onChanged={bumpRefresh} />
              </ShellPage>
            }
          />
          <Route
            path="/upload"
            element={
              <ShellPage
                title="Upload Invoice"
                breadcrumbs={[
                  { label: 'Overview', to: '/' },
                  { label: 'All Invoices', to: '/invoices' },
                  { label: 'Upload' },
                ]}
                refreshKey={refreshKey}
              >
                <UploadPage onUploaded={bumpRefresh} />
              </ShellPage>
            }
          />
          <Route
            path="/invoices/:id"
            element={<ReviewRouteWrapper refreshKey={refreshKey} onChanged={bumpRefresh} />}
          />
          <Route
            path="/settings"
            element={
              <ShellPage
                title="Settings"
                breadcrumbs={[{ label: 'Overview', to: '/' }, { label: 'Settings' }]}
                refreshKey={refreshKey}
              >
                <SettingsPage onSaved={bumpRefresh} />
              </ShellPage>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ToastProvider>
  );
}

export default App;
