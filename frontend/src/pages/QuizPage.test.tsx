import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ToastProvider } from "../components/Toast";
import QuizPage from "./QuizPage";

const steam = ["Keeps the crust soft", "Browns the crust", "Kills the yeast", "Dries the loaf"];
const quiz = {
  id: 7, topic_id: 1, title: "Bread", origin: "ai", created_at: "2026-12-27T00:00:00Z", question_count: 2,
  questions: [
    { id: 1, qtype: "mcq", prompt: "What does steam do?", answer_text: null, explanation: "", origin: "ai", position: 0, options: steam.map((option_text, i) => ({ id: i + 1, option_text, is_correct: i === 0 })) },
    { id: 2, qtype: "short_answer", prompt: "What counts?", answer_text: "Best one", explanation: "", origin: "ai", position: 1, options: [] },
  ],
};
const results = [
  { question_id: 1, is_correct: true, correct_answer: steam[0], explanation: "" },
  { question_id: 2, is_correct: false, correct_answer: "Best one", explanation: "", can_accept: true },
];
const calls: string[] = [];

beforeEach(() => {
  calls.length = 0;
  vi.stubGlobal("scrollTo", () => {});
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const path = new URL(url, "http://x").pathname;
    calls.push(`${init?.method ?? "GET"} ${path}`);
    if (path.endsWith("/accept")) return Response.json({ id: 3, started_at: quiz.created_at, score_pct: 100 });
    if (path.endsWith("/attempts")) return Response.json(init?.method === "POST" ? { id: 3, score_pct: 50, results } : []);
    return Response.json(quiz);
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function open() {
  render(
    <ToastProvider>
      <MemoryRouter initialEntries={["/quizzes/7"]}>
        <Routes>
          <Route path="/quizzes/:quizId" element={<QuizPage />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Take the quiz" }));
}

it("doesn’t leave the right answer in first place", async () => {
  const places = new Set<number>();
  for (let i = 0; i < 40; i++) {
    await open();
    const shown = screen.getAllByRole("radio").map((o) => o.textContent);
    expect([...shown].sort()).toEqual([...steam].sort());
    places.add(shown.indexOf(steam[0]));
    cleanup();
  }
  expect(places.size).toBeGreaterThan(2);
});

it("lets you count your own words as right", async () => {
  await open();
  fireEvent.click(screen.getByRole("radio", { name: steam[0] }));
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Your answer" }), { target: { value: "only the top one" } });
  fireEvent.click(screen.getByRole("button", { name: "Hand in" }));
  expect(await screen.findByText("1 of 2 right.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Count mine as right" }));
  expect(await screen.findByText("2 of 2 right.")).toBeTruthy();
  expect(calls).toContain("POST /api/attempts/3/answers/2/accept");
  expect(screen.queryByRole("button", { name: "Count mine as right" })).toBeNull();
  expect(screen.getByText("You answered: only the top one")).toBeTruthy();
});
