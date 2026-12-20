import { lazy, Suspense } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { UserProvider, useUser } from "@/contexts/UserContext";
import AppLayout from "@/components/AppLayout";
import Landing from "@/pages/Landing";
import ArenaVisual from "@/components/arena/ArenaVisual";

// Route-level code splitting to keep initial bundle lean
const Assessment = lazy(() => import("@/pages/Assessment"));
const Dashboard = lazy(() => import("@/pages/Dashboard"));
const Learning = lazy(() => import("@/pages/Learning"));
const Battle = lazy(() => import("@/pages/Battle"));
const Progress = lazy(() => import("@/pages/Progress"));
const MatchHistory = lazy(() => import("@/pages/MatchHistory"));
const AICoach = lazy(() => import("@/pages/AICoach"));
const TokenShop = lazy(() => import("@/pages/TokenShop"));
const ResetPassword = lazy(() => import("@/pages/ResetPassword"));
const NotFound = lazy(() => import("@/pages/NotFound"));

const queryClient = new QueryClient();

const RouteSpinner = () => (
  <div className="min-h-screen bg-background flex items-center justify-center">
    <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
  </div>
);

const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const { isAuthenticated, loading } = useUser();
  if (loading) return <RouteSpinner />;
  if (!isAuthenticated) return <Navigate to="/" replace />;
  return <>{children}</>;
};

const AssessmentRouteGuard = ({ children }: { children: React.ReactNode }) => {
  const { user, isAuthenticated, loading } = useUser();
  if (loading) return <RouteSpinner />;
  if (!isAuthenticated) return <Navigate to="/" replace />;
  if (user?.assessmentCompleted) return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
};

const AssessmentGate = ({ children }: { children: React.ReactNode }) => {
  const { user, loading } = useUser();
  if (loading) return <RouteSpinner />;
  if (!user) return <Navigate to="/" replace />;
  if (!user.assessmentCompleted) return <Navigate to="/assessment" replace />;
  return <>{children}</>;
};

const AuthRedirect = () => {
  const { user, isAuthenticated, loading } = useUser();
  if (loading) return <RouteSpinner />;
  if (!isAuthenticated) return <Landing />;
  if (!user?.assessmentCompleted) return <Navigate to="/assessment" replace />;
  return <Navigate to="/dashboard" replace />;
};

const AppRoutes = () => (
  <Suspense fallback={<RouteSpinner />}>
    <Routes>
      <Route path="/" element={<AuthRedirect />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route
        path="/assessment"
        element={
          <ProtectedRoute>
            <AssessmentRouteGuard>
              <div className="arena-assessment relative isolate">
                <ArenaVisual variant="learning" className="fixed inset-0 -z-10" />
                <Assessment />
              </div>
            </AssessmentRouteGuard>
          </ProtectedRoute>
        }
      />
      <Route
        element={
          <AssessmentGate>
            <AppLayout />
          </AssessmentGate>
        }
      >
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/learning" element={<Learning />} />
        <Route path="/battle" element={<Battle />} />
        <Route path="/progress" element={<Progress />} />
        <Route path="/history" element={<MatchHistory />} />
        <Route path="/ai-coach" element={<AICoach />} />
        <Route path="/token-shop" element={<TokenShop />} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  </Suspense>
);

const App = () => (
  <QueryClientProvider client={queryClient}>
    <UserProvider>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </TooltipProvider>
    </UserProvider>
  </QueryClientProvider>
);

export default App;
