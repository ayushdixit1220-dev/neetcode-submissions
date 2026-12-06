import { Link, Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./lib/auth";
import { Spinner } from "./components/ui";
import Shell from "./components/Shell";
import Landing from "./pages/Landing";
import { ForgotPassword, Login, ResetPassword, Signup, VerifyEmail } from "./pages/Auth";
import Dashboard from "./pages/Dashboard";
import Chat from "./pages/Chat";
import Lessons, { LessonDetail } from "./pages/Lessons";
import MathSolver from "./pages/MathSolver";
import Files from "./pages/Files";
import SettingsPage from "./pages/Settings";
import Policies from "./pages/Policies";

function Protected({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center">
        <Spinner className="h-7 w-7" />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Signup />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/verify-email" element={<VerifyEmail />} />
      <Route path="/policies" element={<Policies />} />
      <Route
        path="/app"
        element={
          <Protected>
            <Shell />
          </Protected>
        }
      >
        <Route index element={<Dashboard />} />
        <Route path="chat" element={<Chat />} />
        <Route path="chat/:id" element={<Chat />} />
        <Route path="lessons" element={<Lessons />} />
        <Route path="lessons/:id" element={<LessonDetail />} />
        <Route path="math" element={<MathSolver />} />
        <Route path="files" element={<Files />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>
      <Route
        path="*"
        element={
          <div className="grid min-h-screen place-items-center px-6 text-center">
            <div>
              <p className="font-display text-5xl font-semibold text-white">404</p>
              <p className="mt-2 text-sm text-slate-400">We could not find that page.</p>
              <Link to="/" className="mt-6 inline-flex text-sm text-indigo-300 hover:text-indigo-200">
                Back to AND AI
              </Link>
            </div>
          </div>
        }
      />
    </Routes>
  );
}
