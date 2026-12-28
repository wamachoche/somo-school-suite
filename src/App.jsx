import { Component, lazy, Suspense, useLayoutEffect } from 'react';
import { Routes, Route, Navigate, Link, useLocation } from 'react-router-dom';
import Landing from './site/Landing.jsx';
import PathwayFinder from './site/PathwayFinder.jsx';
import Auth from './site/Auth.jsx';
import Legal from './site/Legal.jsx';
import ForgotPassword from './site/ForgotPassword.jsx';
import ResetPassword from './site/ResetPassword.jsx';
import VerifyEmail from './site/VerifyEmail.jsx';
import Dashboard from './dash/Dashboard.jsx';
import { useStore } from './lib/store.jsx';
import { can, REQUESTABLE_AREAS } from './lib/rules.js';
import { routeChanged } from './lib/motion.js';
import FloatingWhatsApp from './lib/FloatingWhatsApp.jsx';

// Each dashboard page loads on its own. The first visit stays small.
const Access = lazy(() => import('./dash/Access.jsx'));
const Overview = lazy(() => import('./dash/Overview.jsx'));
const Learners = lazy(() => import('./dash/Learners.jsx'));
const Academics = lazy(() => import('./dash/Academics.jsx'));
const Reports = lazy(() => import('./dash/Reports.jsx'));
const Fees = lazy(() => import('./dash/Fees.jsx'));
const Timetable = lazy(() => import('./dash/Timetable.jsx'));
const Analytics = lazy(() => import('./dash/Analytics.jsx'));
const People = lazy(() => import('./dash/People.jsx'));
const Staff = lazy(() => import('./dash/Staff.jsx'));
const Attendance = lazy(() => import('./dash/Attendance.jsx'));
const Users = lazy(() => import('./dash/Users.jsx'));
const AI = lazy(() => import('./dash/AI.jsx'));
const Files = lazy(() => import('./dash/Files.jsx'));
const Library = lazy(() => import('./dash/Library.jsx'));
const Inventory = lazy(() => import('./dash/Inventory.jsx'));
const Transport = lazy(() => import('./dash/Transport.jsx'));
const Boarding = lazy(() => import('./dash/Boarding.jsx'));
const Meals = lazy(() => import('./dash/Meals.jsx'));
const Medical = lazy(() => import('./dash/Medical.jsx'));
const Discipline = lazy(() => import('./dash/Discipline.jsx'));
const SuperAdmin = lazy(() => import('./dash/SuperAdmin.jsx'));
const Payments = lazy(() => import('./dash/Payments.jsx'));
const SMS = lazy(() => import('./dash/SMS.jsx'));

class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="page">
          <div className="panel">
            <div className="panel-body">
              <h2>This page stopped working.</h2>
              <p style={{ margin: '0.6rem 0 1rem', color: 'var(--ink-2)' }}>
                Your saved records are still in this browser. Reload to open the
                page again.
              </p>
              <div className="row">
                <button className="btn btn-ink" onClick={() => window.location.reload()}>
                  Reload the page
                </button>
                <Link className="btn" to="/app">Back to overview</Link>
              </div>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function RequireRole({ area, children }) {
  const { session, authChecked, schoolReady, grantedAreas } = useStore();
  if (!authChecked) return <Loading />;
  if (!session) return <Navigate to="/login" replace />;
  // Wait for the real school before the dashboard draws anything.
  if (!session.demo && !schoolReady) return <Loading />;
  const extra = !!REQUESTABLE_AREAS[area] && grantedAreas.includes(area);
  if (!can(session.role, area) && !extra) return <NoAccess area={area} />;
  return children;
}

function NoAccess({ area }) {
  return (
    <div className="page">
      <div className="panel">
        <div className="panel-body">
          <span className="label">Not allowed</span>
          <h2 style={{ margin: '0.5rem 0' }}>You cannot open this page.</h2>
          <p style={{ color: 'var(--ink-2)', marginBottom: '1rem' }}>
            The {area} page is not part of your role. Ask the school admin if you
            need access.
          </p>
          <Link className="btn btn-ink" to="/app">Back to overview</Link>
        </div>
      </div>
    </div>
  );
}

function Loading() {
  return (
    <div className="page">
      <div className="skeleton" role="status" aria-live="polite">
        <span className="visually-hidden">Loading page</span>
        <div className="sk-line lg" />
        <div className="sk-grid">
          <div className="sk-box" />
          <div className="sk-box" />
          <div className="sk-box" />
          <div className="sk-box" />
        </div>
        <div className="sk-line" />
        <div className="sk-line" />
      </div>
    </div>
  );
}

// Tells the motion script about every change of address, for the page curtain.
function MotionRoot() {
  const { pathname, hash } = useLocation();
  useLayoutEffect(() => {
    routeChanged(pathname, hash);
  }, [pathname, hash]);
  return null;
}

export default function App() {
  return (
    <ErrorBoundary>
      <MotionRoot />
      <FloatingWhatsApp />
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/pathway-finder" element={<PathwayFinder />} />
          <Route path="/login" element={<Auth mode="login" />} />
          <Route path="/register" element={<Auth mode="register" />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="/privacy" element={<Legal page="privacy" />} />
          <Route path="/terms" element={<Legal page="terms" />} />
          <Route path="/security" element={<Legal page="security" />} />
          <Route
            path="/app"
            element={
              <RequireRole area="overview">
                <Dashboard />
              </RequireRole>
            }
          >
            <Route index element={<Overview />} />
            <Route path="learners" element={<RequireRole area="learners"><Learners /></RequireRole>} />
            <Route path="academics" element={<RequireRole area="academics"><Academics /></RequireRole>} />
            <Route path="reports" element={<RequireRole area="reports"><Reports /></RequireRole>} />
            <Route path="fees" element={<RequireRole area="fees"><Fees /></RequireRole>} />
            <Route path="timetable" element={<RequireRole area="timetable"><Timetable /></RequireRole>} />
            <Route path="analytics" element={<RequireRole area="analytics"><Analytics /></RequireRole>} />
            <Route path="people" element={<RequireRole area="people"><People /></RequireRole>} />
            <Route path="staff" element={<RequireRole area="staff"><Staff /></RequireRole>} />
            <Route path="attendance" element={<RequireRole area="attendance"><Attendance /></RequireRole>} />
            <Route path="users" element={<RequireRole area="settings"><Users /></RequireRole>} />
            <Route path="assistant" element={<RequireRole area="overview"><AI /></RequireRole>} />
            <Route path="files" element={<RequireRole area="settings"><Files /></RequireRole>} />
            <Route path="library" element={<RequireRole area="library"><Library /></RequireRole>} />
            <Route path="inventory" element={<RequireRole area="inventory"><Inventory /></RequireRole>} />
            <Route path="transport" element={<RequireRole area="transport"><Transport /></RequireRole>} />
            <Route path="boarding" element={<RequireRole area="boarding"><Boarding /></RequireRole>} />
            <Route path="meals" element={<RequireRole area="meals"><Meals /></RequireRole>} />
            <Route path="medical" element={<RequireRole area="medical"><Medical /></RequireRole>} />
            <Route path="discipline" element={<RequireRole area="discipline"><Discipline /></RequireRole>} />
            <Route path="console" element={<RequireRole area="console"><SuperAdmin /></RequireRole>} />
            <Route path="payments" element={<RequireRole area="payments"><Payments /></RequireRole>} />
            <Route path="access" element={<RequireRole area="access"><Access /></RequireRole>} />
            <Route path="sms" element={<RequireRole area="sms"><SMS /></RequireRole>} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}

function NotFound() {
  return (
    <div className="auth-page">
      <main className="auth-panel">
        <div className="auth-card">
          <span className="label">Error 404</span>
          <h2 style={{ margin: '0.5rem 0' }}>That page does not exist.</h2>
          <p className="lead">The link may be old, or the address has a typo.</p>
          <div className="row" style={{ marginTop: '1.2rem' }}>
            <Link className="btn btn-ink" to="/">Go to the website</Link>
            <Link className="btn" to="/app">Open the workspace</Link>
          </div>
        </div>
      </main>
    </div>
  );
}
