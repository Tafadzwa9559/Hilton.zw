import { useEffect } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { PublicLayout } from '../layouts/PublicLayout';
import { StudentLayout } from '../layouts/StudentLayout';
import { AdminLayout } from '../layouts/AdminLayout';
import {
  AdminRoute,
  GuestRoute,
  ProtectedRoute,
} from '../components/auth/RouteGuards';
import { LandingPage } from '../pages/public/LandingPage';
import { NotFoundPage } from '../pages/public/NotFoundPage';
import { RegisterPage } from '../pages/auth/RegisterPage';
import { LoginPage } from '../pages/auth/LoginPage';
import { AdminLoginPage } from '../pages/auth/AdminLoginPage';
import { ResetPasswordPage } from '../pages/auth/ResetPasswordPage';
import { SuperAdminSetupPage } from '../pages/auth/SuperAdminSetupPage';
import { StudentDashboardPage } from '../pages/student/StudentDashboardPage';
import { CourseLearningPage } from '../pages/student/CourseLearningPage';
import { StudentProfilePage } from '../pages/student/StudentProfilePage';
import { AdminDashboardPage } from '../pages/admin/AdminDashboardPage';
import { AdminStudentsPage } from '../pages/admin/AdminStudentsPage';
import { AdminCoursesPage } from '../pages/admin/AdminCoursesPage';
import { AdminProgressPage } from '../pages/admin/AdminProgressPage';

function ScrollToTop() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (!hash) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, [pathname, hash]);

  return null;
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <Routes>
        {/* Public & Auth Routes */}
        <Route element={<PublicLayout />}>
          <Route path="/" element={<LandingPage />} />
          <Route
            path="/register"
            element={
              <GuestRoute>
                <RegisterPage />
              </GuestRoute>
            }
          />
          <Route
            path="/login"
            element={
              <GuestRoute>
                <LoginPage />
              </GuestRoute>
            }
          />
          <Route path="/admin/login" element={<AdminLoginPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/setup/super-admin" element={<SuperAdminSetupPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>

        {/* Protected Student Routes */}
        <Route
          element={
            <ProtectedRoute>
              <StudentLayout />
            </ProtectedRoute>
          }
        >
          <Route path="/dashboard" element={<StudentDashboardPage />} />
          <Route path="/learn" element={<CourseLearningPage />} />
          <Route path="/profile" element={<StudentProfilePage />} />
        </Route>

        {/* Protected Administrator Routes */}
        <Route
          element={
            <AdminRoute>
              <AdminLayout />
            </AdminRoute>
          }
        >
          <Route path="/admin" element={<AdminDashboardPage />} />
          <Route path="/admin/students" element={<AdminStudentsPage />} />
          <Route path="/admin/courses" element={<AdminCoursesPage />} />
          <Route path="/admin/progress" element={<AdminProgressPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
