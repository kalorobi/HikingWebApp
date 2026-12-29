import { lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './services/auth/AuthContext';
import ProtectedRoute from './services/auth/ProtectedRoute';
import Home from './pages/Home';
import { NotFound } from './pages/NotFound';
import VisitorsLog from './services/VisitorsLog';
import LoadingOverlay from './components/common/LoadingOverlay';
import './base.css';

// Csak akkor töltődnek le, amikor a felhasználó tényleg megnyitja az adott oldalt
const Live = lazy(() => import('./pages/Live'));
const LiveQueryProvider = lazy(() => import('./services/query/liveQuery/LiveQueryProvider'));
const HikingRoute = lazy(() => import('./pages/HikingRoute'));
const DashBoard = lazy(() => import('./pages/DashBoard'));
const LivePlanRouter = lazy(() => import('./pages/LivePlanRouter'));
const GpxViewer = lazy(() => import('./pages/GpxViewer'));
const Login = lazy(() => import('./services/auth/Login'));
const GeoJsonCompare = lazy(() => import('./utils/GeojsonChecker'));

function App() {
  return (
    <AuthProvider>
      <Router>
        {import.meta.env.PROD && <VisitorsLog />}

        <Suspense fallback={<LoadingOverlay open />}>
          <Routes>
            <Route path="/" element={<Home />} />

            <Route
              path="/live/:user?"
              element={
                <LiveQueryProvider>
                  <Live />
                </LiveQueryProvider>
              }
            />

            <Route path="/login" element={<Login />} />

            <Route
              path="/gpxViewer"
              element={
                <ProtectedRoute>
                  <GpxViewer />
                </ProtectedRoute>
              }
            />

            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <DashBoard />
                </ProtectedRoute>
              }
            />

            <Route
              path="/hikingRoute/:mountain?"
              element={
                <ProtectedRoute>
                  <HikingRoute />
                </ProtectedRoute>
              }
            />

            <Route
              path="/livePlan/:mountain?/:routeId?"
              element={
                <ProtectedRoute>
                  <LivePlanRouter />
                </ProtectedRoute>
              }
            />

            {/* Csak fejlesztői módban kerül be a buildbe */}
            {import.meta.env.DEV && (
              <Route path="/test" element={<GeoJsonCompare />} />
            )}

            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </Router>
    </AuthProvider>
  );
}

export default App;