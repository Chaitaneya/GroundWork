import { StrictMode, type ReactNode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import "./index.css";
import Boundary from "./components/Boundary";
import ConnectPage from "./tool/ConnectPage";
import Site from "./tool/Site";
import { PAGES } from "./tool/content";

// Two apps share this site. The PDF tool's pages arrive as finished HTML and
// only need waking up. The study app, with its router and login, loads when
// someone opens one of its pages, so tool visitors never download it.
const root = document.getElementById("root")!;
const path = location.pathname.replace(/\/+$/, "") || "/";
const page = PAGES.find((p) => p.path === path);

const show = (ui: ReactNode) => {
  const app = (
    <StrictMode>
      <Boundary>{ui}</Boundary>
    </StrictMode>
  );
  if (page && root.firstElementChild) hydrateRoot(root, app);
  else createRoot(root).render(app);
};

if (page) {
  document.title = page.title;
  show(<Site info={page} />);
} else if (path === "/connect") {
  show(<ConnectPage />);
} else {
  void import("./App").then(({ default: App }) => show(<App />));
}
