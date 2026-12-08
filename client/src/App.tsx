import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { Home } from './pages/Home';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { Hotels } from './pages/Hotels';
import { HotelDetail } from './pages/HotelDetail';
import CommunityPage from './pages/CommunityPage';
import NotFoundPage from './pages/NotFoundPage';
import ProfilePage from './pages/ProfilePage';
import HostDashboard from './pages/HostDashboard';
import AdminSecurity from './pages/admin/AdminSecurity';
import BecomeHostPage from './pages/BecomeHostPage';
import { AdminLayout } from './pages/admin/AdminLayout';
import { AdminDashboard } from './pages/admin/AdminDashboard';
import { AdminHotels } from './pages/admin/AdminHotels';
import { AdminHotelEdit } from './pages/admin/AdminHotelEdit';
import { AdminUsers } from './pages/admin/AdminUsers';
import { AdminClaims } from './pages/admin/AdminClaims';
import { AdminDatabase } from './pages/admin/AdminDatabase';
import { AdminLogin } from './pages/admin/AdminLogin';
import { MobileBottomNav } from './components/MobileBottomNav';
import { AuthModal } from './components/AuthModal';
import { CookieConsent } from './components/CookieConsent';
import { SessionTimeout } from './components/SessionTimeout';
import { TermsPage } from './pages/TermsPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { SavedStaysPage } from './pages/SavedStaysPage';
import { TripPlannerPage } from './pages/TripPlannerPage';
import { RouteStage } from './components/MotionLayer';

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <div className="app-container">
          <SessionTimeout />
          <AuthModal />
          <CookieConsent />
          <Routes>
            {/* Auth pages render without header/footer */}
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/admin/login" element={<AdminLogin />} />

            {/* Admin panel — separate layout (Protected internally) */}
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<AdminDashboard />} />
              <Route path="hotels" element={<AdminHotels />} />
              <Route path="hotels/:id/edit" element={<AdminHotelEdit />} />
              <Route path="hotels/new" element={<AdminHotelEdit />} />
              <Route path="claims" element={<AdminClaims />} />
              <Route path="users" element={<AdminUsers />} />
              <Route path="database" element={<AdminDatabase />} />
              <Route path="security" element={<AdminSecurity />} />
            </Route>

            {/* Main public layout */}
            <Route
              path="*"
              element={
                <>
                  <Header />
                  <main>
                    <RouteStage>
                    <Routes>
                      <Route path="/" element={<Home />} />
                      <Route path="/community" element={<CommunityPage />} />
                      <Route path="/profile" element={<ProfilePage />} />
                      <Route path="/profile/:userId" element={<ProfilePage />} />
                      <Route path="/dashboard" element={<HostDashboard />} />
                      <Route path="/become-host" element={<BecomeHostPage />} />

                      <Route path="/terms" element={<TermsPage />} />
                      <Route path="/privacy" element={<PrivacyPage />} />
                      <Route path="/hotels" element={<Hotels />} />
                      <Route path="/hotels/:id" element={<HotelDetail />} />
                      <Route path="/saved" element={<SavedStaysPage />} />
                      <Route path="/trip" element={<TripPlannerPage />} />
                      <Route path="*" element={<NotFoundPage />} />
                    </Routes>
                    </RouteStage>
                  </main>
                  <Footer />
                  <MobileBottomNav />
                </>
              }
            />
          </Routes>
        </div>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
