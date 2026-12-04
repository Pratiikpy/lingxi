import "../boot/staleBuild";
import { StrictMode, startTransition } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/pixelify-sans";
import "@fontsource-variable/baloo-2";
import "../styles/tokens.css";
import "../verify/verify.css";
import { FoundersApp } from "./FoundersApp";
import { startErrorReports } from "../boot/errorReport";

// P8: this page's own uncaught errors go to the server (none with no server, as the on-chain copy is built)
startErrorReports();

// P3: the first render is a transition, so React renders it in short slices and the page answers while it does
const mount = document.getElementById("root");
if (!mount) throw new Error("founders.html has no #root to draw in");
const root = createRoot(mount);
startTransition(() =>
  root.render(
    <StrictMode>
      <FoundersApp />
    </StrictMode>,
  ),
);
