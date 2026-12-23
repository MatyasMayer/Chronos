import "@fontsource/barlow/400.css";
import "@fontsource/barlow/500.css";
import "@fontsource/barlow/600.css";
import "@fontsource/barlow-condensed/500.css";
import "@fontsource/barlow-condensed/600.css";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./app.css";

const q = new URLSearchParams(location.search);
document.documentElement.dataset.theme = q.get("theme") === "light" ? "light" : "black";
createRoot(document.getElementById("root")!).render(<App />);
