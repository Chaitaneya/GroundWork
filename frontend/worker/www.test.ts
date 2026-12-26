// @vitest-environment node
import { expect, it } from "vitest";
import www from "./www";

it("sends www to the plain address, with the rest of the link", () => {
  const go = (url: string) => {
    const res = (www.fetch as (r: Request) => Response)(new Request(url));
    return [res.status, res.headers.get("location")];
  };
  expect(go("http://www.example.com/pdf-to-anki?a=1&b=2")).toEqual([301, "https://example.com/pdf-to-anki?a=1&b=2"]);
  expect(go("https://www.example.com/")).toEqual([301, "https://example.com/"]);
});
