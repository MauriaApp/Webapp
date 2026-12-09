import { AnimatePresence } from "framer-motion";
import {
    BrowserRouter,
    Navigate,
    Route,
    Routes,
    useLocation,
} from "react-router";
import { Toaster } from "@/components/ui/sonner";

import { ModalContextProvider } from "./contexts/modalContext";
import { ToastContextProvider } from "./contexts/toastContent";
import { AbsencesPage } from "./pages/absences/page";
import { HomePage } from "./pages/home/page";
import RootLayout from "./pages/layout";
import { GradesPage } from "./pages/grades/page";
import { Isen3Page } from "./pages/isen3/page";
import { ReactQueryProvider } from "./contexts/reactQueryContext";
import { getSession } from "./lib/api/aurion";
import { useAurionWarm } from "./lib/hooks/use-aurion-warm";
import { useWidgetLanguageSync } from "./lib/native/use-widget-language-sync";
import { ThemeProvider } from "./components/theme-provider";
import { BackgroundProvider } from "./components/background-provider";
import { AssociationsPage } from "./pages/secondary/associations";
import { PlanningPage } from "./pages/planning/page";
import { LoginPage } from "./pages/secondary/login";
import { AgendaPage } from "./pages/secondary/agenda";
import { WelcomePage } from "./pages/secondary/welcome";
import { CampusPage } from "./pages/secondary/campus";
import { PreparingPage } from "./pages/secondary/preparing";
import { DocumentsPage } from "./pages/secondary/documents";
import { LearningPage } from "./pages/secondary/learning";
import { VersionsPage } from "./pages/secondary/versions";
import { RoadmapPage } from "./pages/secondary/roadmap";
import { ConnectPage } from "./pages/secondary/connect";
import { PrintPage } from "./pages/secondary/print";
import { SettingsPage } from "./pages/secondary/settings";
import { UsefulLinksPage } from "./pages/secondary/useful-links";
import { InternshipsPage } from "./pages/internships/page";
import { PlanningPreviewPage } from "./pages/dev/planning-preview";
import { PrivacyPage } from "./pages/secondary/privacy";

// Sentry is intentionally NOT initialized (decision 2026-12-07, audit F-05):
// the DSN pointed at ingest.us.sentry.io with sendDefaultPii: true and
// session replay, which shipped request bodies — including the Aurion
// credentials — and client IPs to a US processor without SCCs (RGPD
// art. 44-49, Schrems II). Do not re-enable without an EU DSN,
// sendDefaultPii: false and a beforeSend scrubber.

const RequireAuth = ({ children }: { children?: React.ReactNode }) => {
    const location = useLocation();
    const connected = !!getSession();
    // Warms the Aurion session as soon as an authenticated route mounts,
    // whichever one it is — not gated on any particular page's first fetch.
    useAurionWarm();

    if (!connected) {
        return <Navigate to="/login" state={{ from: location }} replace />;
    }
    return children;
};

function AppRoutes() {
    const location = useLocation();

    return (
        <AnimatePresence mode="wait" initial={false}>
            <Routes location={location} key={location.pathname}>
                {import.meta.env.DEV && (
                    <Route
                        path="/dev/planning-preview"
                        element={<PlanningPreviewPage />}
                    />
                )}
                <Route path="/login/*" element={<LoginPage />} />
                <Route path="/privacy" element={<PrivacyPage />} />
                <Route
                    path="/welcome"
                    element={
                        <RequireAuth>
                            <WelcomePage />
                        </RequireAuth>
                    }
                />
                <Route
                    path="/campus"
                    element={
                        <RequireAuth>
                            <CampusPage />
                        </RequireAuth>
                    }
                />
                <Route
                    path="/preparing"
                    element={
                        <RequireAuth>
                            <PreparingPage />
                        </RequireAuth>
                    }
                />
                <Route
                    element={
                        <RequireAuth>
                            <RootLayout />
                        </RequireAuth>
                    }
                >
                    <Route path="/" element={<HomePage />} />
                    <Route path="/planning" element={<PlanningPage />} />
                    <Route path="/grades" element={<GradesPage />} />
                    <Route path="/isen3" element={<Isen3Page />} />
                    <Route path="/absences" element={<AbsencesPage />} />
                    <Route
                        path="/associations"
                        element={<AssociationsPage />}
                    />
                    <Route
                        path="/documents"
                        element={<DocumentsPage />}
                    />
                    <Route path="/learning" element={<LearningPage />} />
                    <Route path="/print" element={<PrintPage />} />
                    <Route
                        path="/internships"
                        element={<InternshipsPage />}
                    />
                    <Route path="/agenda" element={<AgendaPage />} />
                    <Route path="/versions" element={<VersionsPage />} />
                    <Route path="/roadmap" element={<RoadmapPage />} />
                    <Route path="/connect" element={<ConnectPage />} />
                    <Route path="/links" element={<UsefulLinksPage />} />
                    <Route path="/settings" element={<SettingsPage />} />
                </Route>
            </Routes>
        </AnimatePresence>
    );
}

function App() {
    const baseUrl = import.meta.env.BASE_URL ?? "/";
    const routerBaseName =
        baseUrl === "/" ? undefined : baseUrl.replace(/\/$/, "");

    // Les widgets natifs suivent la langue de l'app : no-op hors Android.
    useWidgetLanguageSync();

    return (
        <ThemeProvider>
            <BackgroundProvider defaultBackground="particles">
                <ToastContextProvider>
                    <ModalContextProvider>
                        <Toaster richColors position="top-center" />
                        <BrowserRouter basename={routerBaseName}>
                            <ReactQueryProvider>
                                <AppRoutes />
                            </ReactQueryProvider>
                        </BrowserRouter>
                    </ModalContextProvider>
                </ToastContextProvider>
            </BackgroundProvider>
        </ThemeProvider>
    );
}

export default App;
