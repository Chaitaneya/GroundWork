// Runs at build time only: turns each public page into finished HTML.
import { StrictMode } from "react";
import { renderToString } from "react-dom/server";
import Boundary from "../components/Boundary";
import Site from "./Site";
import { PAGES } from "./content";

export { TOOL_HEADERS } from "../../worker/headers";

export const pages = PAGES.map((info) => ({
  path: info.path,
  title: info.title,
  description: info.description,
  isTool: Boolean(info.mode),
  html: renderToString(
    <StrictMode>
      <Boundary>
        <Site info={info} />
      </Boundary>
    </StrictMode>,
  ),
}));
