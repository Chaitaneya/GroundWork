// Runs at build time only: turns each public page into finished HTML.
import { StrictMode } from "react";
import { renderToString } from "react-dom/server";
import Boundary from "../components/Boundary";
import { articleFor } from "./guides";
import { PAGES } from "./pages";
import Site from "./Site";

export { CONNECT_POLICY, UNTOUCHED, TOOL_HEADERS } from "../../worker/headers";

export const pages = PAGES.map((info) => ({
  path: info.path,
  title: info.title,
  description: info.description,
  heading: info.heading,
  isTool: Boolean(info.tab),
  checked: info.checked,
  picture: info.picture,
  html: renderToString(
    <StrictMode>
      <Boundary>
        <Site info={info} article={articleFor(info.path)} />
      </Boundary>
    </StrictMode>,
  ),
}));
