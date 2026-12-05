import React, { Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { ProtectedRoute } from "./ProtectedRoute";
import { AppShell } from "../components/layout/AppShell";
import { LoadingSpinner } from "../components/common/LoadingSpinner";

const lazyPage = <T extends Record<string, any>>(
  loader: () => Promise<T>,
  exportName: keyof T
) =>
  React.lazy(() =>
    loader().then((mod) => ({ default: mod[exportName] as React.ComponentType<any> }))
  );

// Public Website & Auth Pages (Code-split)
const PublicHome = lazyPage(() => import("../pages/PublicHome"), "PublicHome");
const Login = lazyPage(() => import("../pages/Login"), "Login");
const Unauthorized = lazyPage(() => import("../pages/Unauthorized"), "Unauthorized");
const ConfigError = lazyPage(() => import("../pages/ConfigError"), "ConfigError");
const NotFound = lazyPage(() => import("../pages/NotFound"), "NotFound");

// Protected ERP Pages (Code-split per route for fast initial load)
const Dashboard = lazyPage(() => import("../pages/Dashboard"), "Dashboard");
const Students = lazyPage(() => import("../pages/Students"), "Students");
const Enquiries = lazyPage(() => import("../pages/Enquiries"), "Enquiries");
const Teachers = lazyPage(() => import("../pages/Teachers"), "Teachers");
const Batches = lazyPage(() => import("../pages/Batches"), "Batches");
const Attendance = lazyPage(() => import("../pages/Attendance"), "Attendance");
const Fees = lazyPage(() => import("../pages/Fees"), "Fees");
const Academics = lazyPage(() => import("../pages/Academics"), "Academics");
const Timetable = lazyPage(() => import("../pages/Timetable"), "Timetable");
const HomeworkMaterials = lazyPage(() => import("../pages/HomeworkMaterials"), "HomeworkMaterials");
const Announcements = lazyPage(() => import("../pages/Announcements"), "Announcements");
const Reports = lazyPage(() => import("../pages/Reports"), "Reports");
const Settings = lazyPage(() => import("../pages/Settings"), "Settings");
const Portal = lazyPage(() => import("../pages/Portal"), "Portal");
const FinanceDashboard = lazyPage(() => import("../pages/FinanceDashboard"), "FinanceDashboard");
const Expenses = lazyPage(() => import("../pages/Expenses"), "Expenses");
const TeacherPayroll = lazyPage(() => import("../pages/TeacherPayroll"), "TeacherPayroll");
const ClassDiary = lazyPage(() => import("../pages/ClassDiary"), "ClassDiary");
const PlatformAdmin = lazyPage(() => import("../pages/PlatformAdmin"), "PlatformAdmin");
const DataMigration = lazyPage(() => import("../pages/DataMigration"), "DataMigration");
const MenuPage = lazyPage(() => import("../pages/MenuPage"), "MenuPage");

const RouteFallback: React.FC = () => (
  <div className="min-h-[60vh] flex items-center justify-center p-6">
    <LoadingSpinner label="Loading module..." size="lg" />
  </div>
);

export const AppRoutes: React.FC = () => {
  const { isAuthenticated, role, user, signOut } = useAuth();

  const workspacePath =
    role === "student"
      ? "/portal"
      : role === "accountant"
      ? "/finance"
      : role === "super_admin"
      ? "/platform"
      : "/dashboard";

  const wrapWithShell = (title: string, component: React.ReactNode) => (
    <AppShell
      pageTitle={title}
      userRole={role}
      userName={user?.full_name || "Institute User"}
      onSignOut={signOut}
    >
      <Suspense fallback={<RouteFallback />}>{component}</Suspense>
    </AppShell>
  );

  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#f5f7fb]">
          <LoadingSpinner label="Loading Pradeep Classes..." size="lg" />
        </div>
      }
    >
      <Routes>
        {/* Public SEO Website Routes */}
        <Route
          path="/"
          element={
            isAuthenticated ? (
              <Navigate to={workspacePath} replace />
            ) : (
              <PublicHome initialSection="home" />
            )
          }
        />
        <Route path="/home" element={<PublicHome initialSection="home" />} />
        <Route path="/courses" element={<PublicHome initialSection="courses" />} />
        <Route path="/contact" element={<PublicHome initialSection="contact" />} />

        {/* Auth & Utility Routes */}
        <Route path="/login" element={<Login />} />
        <Route path="/unauthorized" element={<Unauthorized />} />
        <Route path="/config-error" element={<ConfigError />} />

        {/* Super Admin Platform Console */}
        <Route
          path="/platform"
          element={
            <ProtectedRoute allowedRoles={["super_admin"]}>
              {wrapWithShell("Platform Master Console", <PlatformAdmin />)}
            </ProtectedRoute>
          }
        />

        {/* Overview / Dashboard */}
        <Route
          path="/dashboard"
          element={
            role === "student" ? (
              <Navigate to="/portal" replace />
            ) : role === "accountant" ? (
              <Navigate to="/finance" replace />
            ) : (
              <ProtectedRoute allowedRoles={["super_admin", "owner", "admin", "teacher"]}>
                {wrapWithShell("Overview", <Dashboard />)}
              </ProtectedRoute>
            )
          }
        />

        {/* Students Directory */}
        <Route
          path="/students"
          element={
            <ProtectedRoute allowedRoles={["super_admin", "owner", "admin"]}>
              {wrapWithShell("Students", <Students />)}
            </ProtectedRoute>
          }
        />

        {/* Public Admission Enquiries CRM */}
        <Route
          path="/enquiries"
          element={
            <ProtectedRoute allowedRoles={["super_admin", "owner", "admin"]}>
              {wrapWithShell("Admission Enquiries", <Enquiries />)}
            </ProtectedRoute>
          }
        />

        {/* Teachers Directory */}
        <Route
          path="/teachers"
          element={
            <ProtectedRoute allowedRoles={["super_admin", "owner", "admin"]}>
              {wrapWithShell("Teachers", <Teachers />)}
            </ProtectedRoute>
          }
        />

        {/* Batches Management */}
        <Route
          path="/batches"
          element={
            <ProtectedRoute allowedRoles={["super_admin", "owner", "admin", "teacher"]}>
              {wrapWithShell("Batches", <Batches />)}
            </ProtectedRoute>
          }
        />

        {/* Attendance Roll Call */}
        <Route
          path="/attendance"
          element={
            <ProtectedRoute allowedRoles={["super_admin", "owner", "admin", "teacher"]}>
              {wrapWithShell("Attendance", <Attendance />)}
            </ProtectedRoute>
          }
        />

        {/* Fee Records & Payment Ledger */}
        <Route
          path="/fees"
          element={
            <ProtectedRoute allowedRoles={["super_admin", "owner", "admin", "accountant"]}>
              {wrapWithShell("Fee Management", <Fees />)}
            </ProtectedRoute>
          }
        />

        {/* Finance & Business Analytics */}
        <Route
          path="/finance"
          element={
            <ProtectedRoute allowedRoles={["super_admin", "owner", "admin", "accountant"]}>
              {wrapWithShell("Finance & Analytics", <FinanceDashboard />)}
            </ProtectedRoute>
          }
        />

        {/* Expense Ledger */}
        <Route
          path="/finance/expenses"
          element={
            <ProtectedRoute allowedRoles={["super_admin", "owner", "admin", "accountant"]}>
              {wrapWithShell("Expense Ledger", <Expenses />)}
            </ProtectedRoute>
          }
        />

        {/* Teacher Payroll */}
        <Route
          path="/finance/payroll"
          element={
            <ProtectedRoute allowedRoles={["super_admin", "owner", "admin", "accountant"]}>
              {wrapWithShell("Teacher Payroll", <TeacherPayroll />)}
            </ProtectedRoute>
          }
        />

        {/* Academics & Exams */}
        <Route
          path="/academics"
          element={
            <ProtectedRoute allowedRoles={["super_admin", "owner", "admin", "teacher"]}>
              {wrapWithShell("Exams & Marks", <Academics />)}
            </ProtectedRoute>
          }
        />

        {/* Class Diary & Lesson Tracking */}
        <Route
          path="/diary"
          element={
            <ProtectedRoute allowedRoles={["super_admin", "owner", "admin", "teacher", "student"]}>
              {wrapWithShell("Class Diary & Syllabus", <ClassDiary />)}
            </ProtectedRoute>
          }
        />

        {/* Timetable */}
        <Route
          path="/timetable"
          element={
            <ProtectedRoute allowedRoles={["super_admin", "owner", "admin", "teacher", "student"]}>
              {wrapWithShell("Timetable", <Timetable />)}
            </ProtectedRoute>
          }
        />

        {/* Study Materials & Homework */}
        <Route
          path="/materials"
          element={
            <ProtectedRoute allowedRoles={["super_admin", "owner", "admin", "teacher", "student"]}>
              {wrapWithShell("Study Materials", <HomeworkMaterials />)}
            </ProtectedRoute>
          }
        />

        {/* Announcements & WhatsApp Queue */}
        <Route
          path="/announcements"
          element={
            <ProtectedRoute allowedRoles={["super_admin", "owner", "admin", "teacher", "student"]}>
              {wrapWithShell("Announcements", <Announcements />)}
            </ProtectedRoute>
          }
        />

        {/* Reports & Data Export */}
        <Route
          path="/reports"
          element={
            <ProtectedRoute allowedRoles={["super_admin", "owner", "admin", "accountant"]}>
              {wrapWithShell("Reports & Export", <Reports />)}
            </ProtectedRoute>
          }
        />

        {/* Data Migration Center (Platform Developer Only) */}
        <Route
          path="/migration"
          element={
            <ProtectedRoute allowedRoles={["super_admin"]}>
              {wrapWithShell("Data Migration Center", <DataMigration />)}
            </ProtectedRoute>
          }
        />

        {/* Settings & Profile (Accessible by all roles) */}
        <Route
          path="/settings"
          element={
            <ProtectedRoute allowedRoles={["super_admin", "owner", "admin", "accountant", "teacher", "student"]}>
              {wrapWithShell("Settings & Profile", <Settings />)}
            </ProtectedRoute>
          }
        />

        {/* All Modules Menu Page (Accessible by all authenticated roles) */}
        <Route
          path="/menu"
          element={
            <ProtectedRoute allowedRoles={["super_admin", "owner", "admin", "accountant", "teacher", "student"]}>
              {wrapWithShell("All Modules", <MenuPage />)}
            </ProtectedRoute>
          }
        />

        {/* Student Academic Portal */}
        <Route
          path="/portal"
          element={
            <ProtectedRoute allowedRoles={["student"]}>
              {wrapWithShell("Student Portal", <Portal />)}
            </ProtectedRoute>
          }
        />

        {/* Friendly 404 Not Found Page */}
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
};
