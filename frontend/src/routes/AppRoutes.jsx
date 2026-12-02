import { lazy, Suspense } from 'react';
import { Routes, Route } from 'react-router-dom';

import ProtectedRoute     from '../components/auth/ProtectedRoute';
import CupLoading         from '../components/ui/CupLoading';

import HomePage           from '../pages/home/HomePage';
import LoginPage          from '../pages/auth/LoginPage';
import RegisterPage       from '../pages/auth/RegisterPage';
import VerifyEmailPage    from '../pages/auth/VerifyEmailPage';
import ForgotPasswordPage from '../pages/auth/ForgetPasswordPage';
import ResetPasswordPage  from '../pages/auth/ResetPasswordPage';
import OAuthCallbackPage  from '../pages/auth/OAuthCallbackPage';

import ProfileSetupPage   from '../pages/profile/ProfileSetupPage';
import ProfileEditPage    from '../pages/profile/ProfileEditPage';
import ProfileViewPage    from '../pages/profile/ProfileViewPage';
import ProfileViewersPage from '../pages/profile/ProfileViewersPage';
import LikedByPage        from '../pages/profile/LikedByPage';
import BlockedUsersPage   from '../pages/profile/BlockedUsersPage';

import BrowsePage         from '../pages/browse/BrowsePage';
import SearchPage         from '../pages/search/SearchPage';
import ChatPage          from '../pages/chat/ChatPage';
import MatchesPage        from '../pages/matches/MatchesPage';
import NotificationsPage  from '../pages/notifications/NotificationsPage';
import NotFoundPage       from '../pages/NotFoundPage';

// Leaflet and its cluster plugin are only needed on /map: keep them out of the main bundle.
const MapPage = lazy(() => import('../pages/map/MapPage'));

function AppRoutes() {
  return (
    <Routes>
      {/* Public */}
      <Route path="/"                element={<HomePage />} />
      <Route path="/login"           element={<LoginPage />} />
      <Route path="/register"        element={<RegisterPage />} />
      <Route path="/verify-email"    element={<VerifyEmailPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password"  element={<ResetPasswordPage />} />
      <Route path="/oauth/callback"  element={<OAuthCallbackPage />} />

      {/* Protected */}
      <Route path="/profile/setup"    element={<ProtectedRoute><ProfileSetupPage /></ProtectedRoute>} />
      <Route path="/profile/settings" element={<ProtectedRoute><ProfileEditPage /></ProtectedRoute>} />
      <Route path="/profile/viewers"  element={<ProtectedRoute><ProfileViewersPage /></ProtectedRoute>} />
      <Route path="/profile/liked-by" element={<ProtectedRoute><LikedByPage /></ProtectedRoute>} />
      <Route path="/profile/blocked"  element={<ProtectedRoute><BlockedUsersPage /></ProtectedRoute>} />
      <Route path="/profile/:id"      element={<ProtectedRoute><ProfileViewPage /></ProtectedRoute>} />

      <Route path="/browse"         element={<ProtectedRoute><BrowsePage /></ProtectedRoute>} />
      <Route path="/search"         element={<ProtectedRoute><SearchPage /></ProtectedRoute>} />
      <Route path="/map"            element={<ProtectedRoute><Suspense fallback={<CupLoading>Loading map…</CupLoading>}><MapPage /></Suspense></ProtectedRoute>} />
      <Route path="/chat"           element={<ProtectedRoute><ChatPage /></ProtectedRoute>} />
      <Route path="/chat/:userId"   element={<ProtectedRoute><ChatPage /></ProtectedRoute>} />
      <Route path="/matches"        element={<ProtectedRoute><MatchesPage /></ProtectedRoute>} />
      <Route path="/dates"          element={<ProtectedRoute><MatchesPage /></ProtectedRoute>} />
      <Route path="/notifications"  element={<ProtectedRoute><NotificationsPage /></ProtectedRoute>} />

      {/* Anything else */}
      <Route path="*"               element={<NotFoundPage />} />
    </Routes>
  );
}

export default AppRoutes;
