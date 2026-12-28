import "./polyfill";
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import Crash from "./Crash";
import "@fontsource/anton/latin-400.css";
import "@fontsource-variable/dm-sans";
import "./styles.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Crash>
      <App />
    </Crash>
  </React.StrictMode>,
);
