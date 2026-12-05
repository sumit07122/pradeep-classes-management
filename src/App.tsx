import { AuthProvider } from "./context/AuthContext";
import { AppRoutes } from "./routes/AppRoutes";
import { ErrorBoundary } from "./components/common/ErrorBoundary";
import { NetworkStatusBanner } from "./components/common/NetworkStatusBanner";

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <NetworkStatusBanner />
        <AppRoutes />
      </AuthProvider>
    </ErrorBoundary>
  );
}
