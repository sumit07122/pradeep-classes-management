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

        {/* Dedicated Finance Sub-Pages */}
        <Route
          path="/finance"
          element={
            <ProtectedRoute allowedRoles={["super_admin", "owner", "admin", "accountant"]}>
              {wrapWithShell("Finance Overview & P&L", <FinanceDashboard initialView="overview" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/finance/cash-profit"
          element={
            <ProtectedRoute allowedRoles={["super_admin", "owner", "admin", "accountant"]}>
              {wrapWithShell("Cash & Profit Desk", <FinanceDashboard initialView="cash_profit" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/finance/sales-leads"
          element={
            <ProtectedRoute allowedRoles={["super_admin", "owner", "admin", "accountant"]}>
              {wrapWithShell("Sales & Leads CRM", <FinanceDashboard initialView="sales_leads" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/finance/stock-ops"
          element={
            <ProtectedRoute allowedRoles={["super_admin", "owner", "admin", "accountant"]}>
              {wrapWithShell("Stock & Campus Operations", <FinanceDashboard initialView="stock_ops" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/finance/expenses"
          element={
            <ProtectedRoute allowedRoles={["super_admin", "owner", "admin", "accountant"]}>
              {wrapWithShell("Expense Ledger", <Expenses />)}
            </ProtectedRoute>
          }
        />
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

        {/* Dedicated Study Materials, Homework & Doubts Pages */}
        <Route
          path="/materials"
          element={
            <ProtectedRoute allowedRoles={["super_admin", "owner", "admin", "teacher", "student"]}>
              {wrapWithShell("Study Materials & Notes", <HomeworkMaterials initialTab="materials" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/materials/homework"
          element={
            <ProtectedRoute allowedRoles={["super_admin", "owner", "admin", "teacher", "student"]}>
              {wrapWithShell("Homework & Assignments", <HomeworkMaterials initialTab="homework" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/materials/doubts"
          element={
            <ProtectedRoute allowedRoles={["super_admin", "owner", "admin", "teacher", "student"]}>
              {wrapWithShell("Student Doubt Desk", <HomeworkMaterials initialTab="doubts" />)}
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

        {/* Centralized Export & Reports Hub */}
        <Route
          path="/reports"
          element={
            <ProtectedRoute allowedRoles={["super_admin", "owner", "admin", "accountant"]}>
              {wrapWithShell("Export & Reports Hub", <Reports />)}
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

        {/* Dedicated Settings & Administration Pages */}
        <Route
          path="/settings"
          element={
            <ProtectedRoute allowedRoles={["super_admin", "owner", "admin", "accountant", "teacher", "student"]}>
              {wrapWithShell("My Profile & Security", <Settings initialTab="my-profile" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/settings/users"
          element={
            <ProtectedRoute allowedRoles={["super_admin", "owner", "admin"]}>
              {wrapWithShell("User Accounts & Logins", <Settings initialTab="users" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/settings/whatsapp"
          element={
            <ProtectedRoute allowedRoles={["super_admin", "owner", "admin"]}>
              {wrapWithShell("WhatsApp Cloud API", <Settings initialTab="whatsapp" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/settings/activity"
          element={
            <ProtectedRoute allowedRoles={["super_admin", "owner", "admin"]}>
              {wrapWithShell("Owner Activity & Audit Log", <Settings initialTab="activity" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/settings/backup"
          element={
            <ProtectedRoute allowedRoles={["super_admin"]}>
              {wrapWithShell("Backup & Crisis Recovery", <Settings initialTab="backup" />)}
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

        {/* Dedicated Student Academic Portal Pages */}
        <Route
          path="/portal"
          element={
            <ProtectedRoute allowedRoles={["student"]}>
              {wrapWithShell("Student Portal", <Portal initialTab="overview" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/portal/homework"
          element={
            <ProtectedRoute allowedRoles={["student"]}>
              {wrapWithShell("Student Homework", <Portal initialTab="homework" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/portal/attendance"
          element={
            <ProtectedRoute allowedRoles={["student"]}>
              {wrapWithShell("Student Attendance", <Portal initialTab="attendance" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/portal/exams"
          element={
            <ProtectedRoute allowedRoles={["student"]}>
              {wrapWithShell("Student Exams & Results", <Portal initialTab="exams" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/portal/fees"
          element={
            <ProtectedRoute allowedRoles={["student"]}>
              {wrapWithShell("Student Fees & Receipts", <Portal initialTab="fees" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/portal/materials"
          element={
            <ProtectedRoute allowedRoles={["student"]}>
              {wrapWithShell("Student Study Materials", <Portal initialTab="materials" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/portal/timetable"
          element={
            <ProtectedRoute allowedRoles={["student"]}>
              {wrapWithShell("Student Timetable", <Portal initialTab="timetable" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/portal/doubts"
          element={
            <ProtectedRoute allowedRoles={["student"]}>
              {wrapWithShell("Student Doubt Desk", <Portal initialTab="doubts" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/portal/badges"
          element={
            <ProtectedRoute allowedRoles={["student"]}>
              {wrapWithShell("Streaks & Merit Badges", <Portal initialTab="gamification" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/portal/certificates"
          element={
            <ProtectedRoute allowedRoles={["student"]}>
              {wrapWithShell("Official Certificates", <Portal initialTab="certificates" />)}
            </ProtectedRoute>
          }
        />
        <Route
          path="/portal/documents"
          element={
            <ProtectedRoute allowedRoles={["student"]}>
              {wrapWithShell("Student Documents Vault", <Portal initialTab="documents" />)}
            </ProtectedRoute>
          }
        />

        {/* Friendly 404 Not Found Page */}
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
};
