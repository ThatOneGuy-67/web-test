import { useEffect } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import Index from "./pages/Index";
import Settings from "./pages/Settings";
import NotFound from "./pages/NotFound";
import Admin from "./pages/Admin";
import Account from "./pages/Account";
import ScreenShare from "./pages/ScreenShare";
import { startVisitorTracking } from "./lib/visitorTracker";
import SiteBanGate from "./components/SiteBanGate";
import WebsiteTour from "./components/WebsiteTour";

const queryClient = new QueryClient();

const RouteTracking = () => {
  const location = useLocation();
  useEffect(() => {
    return startVisitorTracking(`${location.pathname}${location.search}`);
  }, [location.pathname, location.search]);
  return null;
};

const App = () => {

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Sonner />

        <BrowserRouter basename={import.meta.env.BASE_URL}>
          <RouteTracking />
          <WebsiteTour />
          <SiteBanGate>
            <Routes>
              <Route path="/" element={<Index />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="/admin" element={<Admin />} />
              <Route path="/account" element={<Account />} />
              <Route path="/screenshare" element={<ScreenShare mode="phone" />} />

              {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
              <Route path="*" element={<NotFound />} />
            </Routes>
          </SiteBanGate>
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );
};

export default App;
