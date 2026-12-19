import { Routes, Route, Navigate } from 'react-router-dom';
import Landing from './site/Landing.jsx';
import PathwayFinder from './site/PathwayFinder.jsx';
import Auth from './site/Auth.jsx';
import Dashboard from './dash/Dashboard.jsx';
import Overview from './dash/Overview.jsx';
import Learners from './dash/Learners.jsx';
import Academics from './dash/Academics.jsx';
import Reports from './dash/Reports.jsx';
import Fees from './dash/Fees.jsx';
import Timetable from './dash/Timetable.jsx';
import Analytics from './dash/Analytics.jsx';
import People from './dash/People.jsx';
import { useStore } from './lib/store.jsx';

function Protected({ children }) {
  const { session } = useStore();
  if (!session) return <Navigate to="/login" replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/pathway-finder" element={<PathwayFinder />} />
      <Route path="/login" element={<Auth mode="login" />} />
      <Route path="/register" element={<Auth mode="register" />} />
      <Route
        path="/app"
        element={
          <Protected>
            <Dashboard />
          </Protected>
        }
      >
        <Route index element={<Overview />} />
        <Route path="learners" element={<Learners />} />
        <Route path="academics" element={<Academics />} />
        <Route path="reports" element={<Reports />} />
        <Route path="fees" element={<Fees />} />
        <Route path="timetable" element={<Timetable />} />
        <Route path="analytics" element={<Analytics />} />
        <Route path="people" element={<People />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
