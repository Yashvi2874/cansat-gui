import "./App.css";
import React from "react";
import { useEffect } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import AOS from "aos";
import NotFound from "./pages/NotFound";
import HomePage from "./pages/HomePage";
import CansatPage from "./pages/CansatPage";
// import Map from "./Map/Map";
import Simulation from "./Simulation/Simulation";

function App() {
  useEffect(() => {
    AOS.init({ duration: "2000" });
  }, []);

  const PageWrapper = (Component, className) => (
    <div className={className}>
      <div className="absolute">
        <div className="relative" style={{ marginTop: "-15vh" }}>
          <Component />
        </div>
      </div>
    </div>
  );

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={PageWrapper(HomePage, "App")} />
        <Route path="/cansatpage" element={PageWrapper(CansatPage, "Cansat")} />
        {/* <Route path="/maps" element={PageWrapper(Map, "Map")} /> */}
        <Route path="/sim" element={PageWrapper(Simulation, "Simulation")} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
