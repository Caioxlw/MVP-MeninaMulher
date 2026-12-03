import { useEffect } from "react";
import { BrowserRouter } from "react-router-dom";
import "./App.css";
import { AppRoutes } from "./routes/AppRoutes";
import { fetchColors } from "./services/colorsApi";

export function App() {
  useEffect(() => {
    void fetchColors();
  }, []);

  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}

export default App;
