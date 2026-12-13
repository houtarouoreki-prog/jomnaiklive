import { BrowserRouter, Route, Routes } from "react-router-dom";
import { AppProvider } from "@/context/AppContext";
import { AppShell } from "@/components/layout/AppShell";
import { LiveMapPage } from "@/pages/LiveMapPage";
import { NearbyPage } from "@/pages/NearbyPage";
import { JourneyPlannerPage } from "@/pages/JourneyPlannerPage";
import { RoutesPage } from "@/pages/RoutesPage";
import { RouteDetailPage } from "@/pages/RouteDetailPage";
import { SavedPage } from "@/pages/SavedPage";
import { AlertsPage } from "@/pages/AlertsPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { StopPage } from "@/pages/StopPage";
import { MalaysiaTransitStopPage } from "@/pages/MalaysiaTransitStopPage";
import { NotFoundPage } from "@/pages/NotFoundPage";

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<LiveMapPage />} />
            <Route path="nearby" element={<NearbyPage />} />
            <Route path="planner" element={<JourneyPlannerPage />} />
            <Route path="routes" element={<RoutesPage />} />
            <Route path="routes/:lineId" element={<RouteDetailPage />} />
            <Route path="saved" element={<SavedPage />} />
            <Route path="alerts" element={<AlertsPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="stop/:stopId" element={<StopPage />} />
            <Route
              path="malaysia-stop/:area/:stopId"
              element={<MalaysiaTransitStopPage />}
            />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AppProvider>
  );
}
