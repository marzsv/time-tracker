// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { askWorkAssistantAction } from "@/app/day/[date]/ai-actions";
import { WorkAssistantCard } from "@/app/day/[date]/work-assistant-card";

vi.mock("@/app/day/[date]/ai-actions", () => ({
  askWorkAssistantAction: vi.fn(),
}));

/** Kept in sync with the component; a rename would silently drop saved chats. */
const STORAGE_KEY = "time-tracker.work-assistant-conversation";

const SAVED_CONVERSATION = [
  { question: "¿Qué hice ayer?", answer: "Trabajaste en cnet." },
];

const QUESTION_LABEL = "Pregunta sobre tu trabajo";

/**
 * The runtime's jsdom ships without a working localStorage (Node's own
 * experimental one shadows it, unavailable without --localstorage-file), so
 * each test gets a fresh in-memory stand-in with the same interface.
 */
function installMemoryStorage(): void {
  const store = new Map<string, string>();

  const storage: Storage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => void store.set(key, String(value)),
    removeItem: (key) => void store.delete(key),
    clear: () => store.clear(),
    key: (index) => [...store.keys()][index] ?? null,
    get length() {
      return store.size;
    },
  };

  Object.defineProperty(window, "localStorage", {
    value: storage,
    configurable: true,
  });
}

describe("WorkAssistantCard", () => {
  beforeEach(() => {
    installMemoryStorage();
    vi.mocked(askWorkAssistantAction).mockReset();
  });

  test("restores the saved conversation after a reload", async () => {
    // Arrange
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(SAVED_CONVERSATION),
    );

    // Act
    render(<WorkAssistantCard />);

    // Assert
    expect(await screen.findByText("¿Qué hice ayer?")).toBeInTheDocument();
    expect(screen.getByText("Trabajaste en cnet.")).toBeInTheDocument();
  });

  test("saves the conversation as it grows", async () => {
    // Arrange
    vi.mocked(askWorkAssistantAction).mockResolvedValue({
      error: null,
      answer: "40h esta semana.",
    });
    const user = userEvent.setup();
    render(<WorkAssistantCard />);

    // Act
    await user.type(
      screen.getByLabelText(QUESTION_LABEL),
      "¿Cuántas horas llevo?",
    );
    await user.click(screen.getByRole("button", { name: /Preguntar/ }));
    await screen.findByText("40h esta semana.");

    // Assert
    const stored: unknown = JSON.parse(
      window.localStorage.getItem(STORAGE_KEY) ?? "[]",
    );
    expect(stored).toEqual([
      { question: "¿Cuántas horas llevo?", answer: "40h esta semana." },
    ]);
  });

  test("clears the thread and the storage on new conversation", async () => {
    // Arrange
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(SAVED_CONVERSATION),
    );
    const user = userEvent.setup();
    render(<WorkAssistantCard />);
    await screen.findByText("¿Qué hice ayer?");

    // Act
    await user.click(
      screen.getByRole("button", { name: "Nueva conversación" }),
    );

    // Assert
    expect(screen.queryByText("¿Qué hice ayer?")).not.toBeInTheDocument();
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  test("ignores corrupted storage and starts fresh", async () => {
    // Arrange
    window.localStorage.setItem(STORAGE_KEY, "{ not valid json");

    // Act
    render(<WorkAssistantCard />);

    // Assert: the empty-state suggestions are offered instead of crashing.
    expect(
      await screen.findByRole("button", {
        name: "¿En qué trabajé la semana pasada?",
      }),
    ).toBeInTheDocument();
  });

  test("empties the input as soon as the question is sent", async () => {
    // Arrange: an answer that never arrives keeps the request pending.
    vi.mocked(askWorkAssistantAction).mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    render(<WorkAssistantCard />);
    const input = screen.getByLabelText(QUESTION_LABEL);

    // Act
    await user.type(input, "¿Cuántas horas llevo?");
    await user.click(screen.getByRole("button", { name: /Preguntar/ }));

    // Assert: the question moved to the transcript and left the input free.
    expect(input).toHaveValue("");
    expect(screen.getByText("¿Cuántas horas llevo?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pensando…" })).toBeDisabled();
  });
});
