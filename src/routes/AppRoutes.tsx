import React, { Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { ProtectedRoute } from "./ProtectedRoute";
import { AppShell } from "../components/layout/AppShell";
import { LoadingSpinner } from "../components/common/LoadingSpinner";
import { resolveWorkspacePath } from "../utils/financeHelpers";

// Eagerly loaded Public & Auth Routes so mobile visitors do not download admin bundles upfront
import { PublicHome } from "../pages/PublicHome";
import { Login } from "../pages/Login";
import { Unauthorized } from "../pages/Unauthorized";
import { ConfigError } from "../pages/ConfigError";
import { NotFound } from "../pages/NotFound";

const lazyPage = <T extends Record<string, any>>(
  loader: () => Promise<T>,
  exportName: keyof T
) =>
  React.lazy(() =>
    loader().then((mod) => ({ default: mod[exportName] as React.ComponentType<any> }))
  );

// Lazy-loaded Route Bundles per Module
const Dashboard = lazyPage(() => import("../pages/Dashboard"), "Dashboard");
const Students = lazyPage(() => import("../pages/Students"), "Students");
const Enquiries = lazyPage(() => import("../pages/Enquiries"), "Enquiries");
const Teachers = lazyPage(() => import("../pages/Teachers"), "Teachers");
const Batches = lazyPage(() => import("../pages/Batches"), "Batches");
const Attendance = lazyPage(() => import("../pages/Attendance"), "Attendance");
const Fees = lazyPage(() => import("../pages/Fees"), "Fees");
const FinanceDashboard = lazyPage(() => import("../pages/FinanceDashboard"), "FinanceDashboard");
const Expenses = lazyPage(() => import("../pages/Expenses"), "Expenses");
const TeacherPayroll = lazyPage(() => import("../pages/TeacherPayroll"), "TeacherPayroll");
const Academics = lazyPage(() => import("../pages/Academics"), "Academics");
const ClassDiary = lazyPage(() => import("../pages/ClassDiary"), "ClassDiary");
const Timetable = lazyPage(() => import("../pages/Timetable"), "Timetable");
const HomeworkMaterials = lazyPage(() => import("../pages/HomeworkMaterials"), "HomeworkMaterials");
const Announcements = lazyPage(() => import("../pages/Announcements"), "Announcements");
const Reports = lazyPage(() => import("../pages/Reports"), "Reports");
const DataMigration = lazyPage(() => import("../pages/DataMigration"), "DataMigration");
const Settings = lazyPage(() => import("../pages/Settings"), "Settings");
const MenuPage = lazyPage(() => import("../pages/MenuPage"), "MenuPage");
const Portal = lazyPage(() => import("../pages/Portal"), "Portal");

export const AppRoutes: React.FC = () => {
  const { isAuthenticated, role } = useAuth();
  const workspacePath = resolveWorkspacePath(role);

  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#f5f7fb] dark:bg-[#0b1220] text-slate-800 dark:text-slate-100">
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

        {/* Persistent Authenticated Shell (Sidebar + Topbar stay mounted across navigation) */}
        <Route
          element={
            <ProtectedRoute allowedRoles={["owner", "admin", "accountant", "teacher", "student"]}>
              <AppShell />
            </ProtectedRoute>
          }
        >
          {/* Overview / Dashboard */}
          <Route
            path="/dashboard"
            element={
              role === "student" ? (
                <Navigate to="/portal" replace />
              ) : role === "accountant" ? (
                <Navigate to="/finance" replace />
              ) : (
                <ProtectedRoute allowedRoles={["owner", "admin", "teacher"]}>
                  <Dashboard />
                </ProtectedRoute>
              )
            }
          />

          {/* Students Directory */}
          <Route
            path="/students"
            element={
              <ProtectedRoute allowedRoles={["owner", "admin"]}>
                <Students />
              </ProtectedRoute>
            }
          />

          {/* Public Admission Enquiries CRM */}
          <Route
            path="/enquiries"
            element={
              <ProtectedRoute allowedRoles={["owner", "admin"]}>
                <Enquiries />
              </ProtectedRoute>
            }
          />

          {/* Teachers Directory */}
          <Route
            path="/teachers"
            element={
              <ProtectedRoute allowedRoles={["owner", "admin"]}>
                <Teachers />
              </ProtectedRoute>
            }
          />

          {/* Batches Management */}
          <Route
            path="/batches"
            element={
              <ProtectedRoute allowedRoles={["owner", "admin", "teacher"]}>
                <Batches />
              </ProtectedRoute>
            }
          />

          {/* Attendance Roll Call */}
          <Route
            path="/attendance"
            element={
              <ProtectedRoute allowedRoles={["owner", "admin", "teacher"]}>
                <Attendance />
              </ProtectedRoute>
            }
          />

          {/* Fee Records & Payment Ledger */}
          <Route
            path="/fees"
            element={
              <ProtectedRoute allowedRoles={["owner", "admin", "accountant"]}>
                <Fees />
              </ProtectedRoute>
            }
          />

          {/* Dedicated Finance Sub-Pages */}
          <Route
            path="/finance"
            element={
              <ProtectedRoute allowedRoles={["owner", "admin", "accountant"]}>
                <FinanceDashboard initialView="overview" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/finance/cash-profit"
            element={
              <ProtectedRoute allowedRoles={["owner", "admin", "accountant"]}>
                <FinanceDashboard initialView="cash_profit" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/finance/sales-leads"
            element={
              <ProtectedRoute allowedRoles={["owner", "admin", "accountant"]}>
                <FinanceDashboard initialView="sales_leads" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/finance/stock-ops"
            element={
              <ProtectedRoute allowedRoles={["owner", "admin", "accountant"]}>
                <FinanceDashboard initialView="stock_ops" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/finance/expenses"
            element={
              <ProtectedRoute allowedRoles={["owner", "admin", "accountant"]}>
                <Expenses />
              </ProtectedRoute>
            }
          />
          <Route
            path="/finance/payroll"
            element={
              <ProtectedRoute allowedRoles={["owner", "admin", "accountant"]}>
                <TeacherPayroll />
              </ProtectedRoute>
            }
          />

          {/* Academics & Exams */}
          <Route
            path="/academics"
            element={
              <ProtectedRoute allowedRoles={["owner", "admin", "teacher"]}>
                <Academics />
              </ProtectedRoute>
            }
          />

          {/* Class Diary & Lesson Tracking */}
          <Route
            path="/diary"
            element={
              <ProtectedRoute allowedRoles={["owner", "admin", "teacher", "student"]}>
                <ClassDiary />
              </ProtectedRoute>
            }
          />

          {/* Timetable */}
          <Route
            path="/timetable"
            element={
              <ProtectedRoute allowedRoles={["owner", "admin", "teacher", "student"]}>
                <Timetable />
              </ProtectedRoute>
            }
          />

          {/* Dedicated Study Materials, Homework & Doubts Pages */}
          <Route
            path="/materials"
            element={
              <ProtectedRoute allowedRoles={["owner", "admin", "teacher", "student"]}>
                <HomeworkMaterials initialTab="materials" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/materials/homework"
            element={
              <ProtectedRoute allowedRoles={["owner", "admin", "teacher", "student"]}>
                <HomeworkMaterials initialTab="homework" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/materials/doubts"
            element={
              <ProtectedRoute allowedRoles={["owner", "admin", "teacher", "student"]}>
                <HomeworkMaterials initialTab="doubts" />
              </ProtectedRoute>
            }
          />

          {/* Announcements & WhatsApp Queue */}
          <Route
            path="/announcements"
            element={
              <ProtectedRoute allowedRoles={["owner", "admin", "teacher", "student"]}>
                <Announcements />
              </ProtectedRoute>
            }
          />

          {/* Centralized Export & Reports Hub */}
          <Route
            path="/reports"
            element={
              <ProtectedRoute allowedRoles={["owner", "admin", "accountant"]}>
                <Reports />
              </ProtectedRoute>
            }
          />

          {/* Data Migration Center (Owner Only) */}
          <Route
            path="/migration"
            element={
              <ProtectedRoute allowedRoles={["owner"]}>
                <DataMigration />
              </ProtectedRoute>
            }
          />

          {/* Dedicated Settings & Administration Pages */}
          <Route
            path="/settings"
            element={
              <ProtectedRoute allowedRoles={["owner", "admin", "accountant", "teacher", "student"]}>
                <Settings initialTab="my-profile" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings/users"
            element={
              <ProtectedRoute allowedRoles={["owner", "admin"]}>
                <Settings initialTab="users" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings/whatsapp"
            element={
              <ProtectedRoute allowedRoles={["owner", "admin"]}>
                <Settings initialTab="whatsapp" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings/activity"
            element={
              <ProtectedRoute allowedRoles={["owner", "admin"]}>
                <Settings initialTab="activity" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings/backup"
            element={
              <ProtectedRoute allowedRoles={["owner"]}>
                <Settings initialTab="backup" />
              </ProtectedRoute>
            }
          />

          {/* All Modules Menu Page */}
          <Route
            path="/menu"
            element={
              <ProtectedRoute allowedRoles={["owner", "admin", "accountant", "teacher", "student"]}>
                <MenuPage />
              </ProtectedRoute>
            }
          />

          {/* Dedicated Student Academic Portal Pages */}
          <Route
            path="/portal"
            element={
              <ProtectedRoute allowedRoles={["student"]}>
                <Portal initialTab="overview" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/portal/homework"
            element={
              <ProtectedRoute allowedRoles={["student"]}>
                <Portal initialTab="homework" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/portal/attendance"
            element={
              <ProtectedRoute allowedRoles={["student"]}>
                <Portal initialTab="attendance" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/portal/exams"
            element={
              <ProtectedRoute allowedRoles={["student"]}>
                <Portal initialTab="exams" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/portal/fees"
            element={
              <ProtectedRoute allowedRoles={["student"]}>
                <Portal initialTab="fees" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/portal/materials"
            element={
              <ProtectedRoute allowedRoles={["student"]}>
                <Portal initialTab="materials" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/portal/timetable"
            element={
              <ProtectedRoute allowedRoles={["student"]}>
                <Portal initialTab="timetable" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/portal/doubts"
            element={
              <ProtectedRoute allowedRoles={["student"]}>
                <Portal initialTab="doubts" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/portal/badges"
            element={
              <ProtectedRoute allowedRoles={["student"]}>
                <Portal initialTab="gamification" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/portal/certificates"
            element={
              <ProtectedRoute allowedRoles={["student"]}>
                <Portal initialTab="certificates" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/portal/documents"
            element={
              <ProtectedRoute allowedRoles={["student"]}>
                <Portal initialTab="documents" />
              </ProtectedRoute>
            }
          />
        </Route>

        {/* Friendly 404 Not Found Page */}
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
};
