import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from './components/ui/toaster';
import { lazy, Suspense, useEffect } from 'react';
import Layout from './components/Layout';
import { useAuthStore } from './stores/authStore';
import { useNetworkStatus } from './hooks/useNetworkStatus';
import { syncOfflineMeetings } from './services/syncService';
import { LoadingSpinner } from './components/ui/loading-spinner';
import { ThemeProvider } from './components/ThemeProvider';
import { ErrorBoundary } from './components/error-boundary';

const Login         = lazy(() => import('./pages/Login'));
const Dashboard     = lazy(() => import('./pages/Dashboard'));
const Meetings      = lazy(() => import('./pages/Meetings'));
const NewMeeting    = lazy(() => import('./pages/NewMeeting').then(m => ({ default: m.NewMeeting })));
const MeetingDetail = lazy(() => import('./pages/MeetingDetail').then(m => ({ default: m.MeetingDetail })));
const Settings      = lazy(() => import('./pages/Settings').then(m => ({ default: m.Settings })));
const CalendarPage  = lazy(() => import('./pages/CalendarPage').then(m => ({ default: m.CalendarPage })));
const AuthCallback  = lazy(() => import('./pages/AuthCallback').then(m => ({ default: m.AuthCallback })));
const AcceptInvite  = lazy(() => import('./pages/AcceptInvite').then(m => ({ default: m.AcceptInvite })));

const PageLoader = () => (
  <div className="min-h-screen flex items-center justify-center bg-background">
    <LoadingSpinner />
  </div>
);

function App() {
  const { user, isLoading } = useAuthStore();
  const { isOnline } = useNetworkStatus();

  useEffect(() => {
    if (isOnline && user) {
      syncOfflineMeetings();
    }
  }, [isOnline, user]);

  if (isLoading) {
    return <PageLoader />;
  }

  return (
    <ThemeProvider>
      <ErrorBoundary>
        <BrowserRouter>
          <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path="/login" element={<Login />} />
              <Route path="/invite/:token" element={<AcceptInvite />} />
              <Route path="/" element={user ? <Layout /> : <Navigate to="/login" replace />}>
                <Route index element={<Dashboard />} />
                <Route path="meetings" element={<Meetings />} />
                <Route path="meetings/new" element={<NewMeeting />} />
                <Route path="meeting/:id" element={<MeetingDetail />} />
                <Route path="meetings/:id" element={<MeetingDetail />} />
                <Route path="settings" element={<Settings />} />
                <Route path="calendar" element={<CalendarPage />} />
                <Route path="auth/callback" element={<AuthCallback />} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
          <Toaster />
        </BrowserRouter>
      </ErrorBoundary>
    </ThemeProvider>
  );
}

export default App;
