import React from "react";
import ReactDOM from "react-dom/client";
import "bootstrap/dist/css/bootstrap.min.css";
import "./styles/workspace.css";
import "./styles/patient.css";
import "./styles/responsive.css";
import "./styles/accounts.css";
import "./styles/diary.css";
import "./styles/offline.css";
import App from "./App.jsx";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
