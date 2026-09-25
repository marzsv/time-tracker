// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { FORECAST_VIEW_STORAGE_KEY } from "@/lib/constants";

const WORK_VIEW_TEXT = "Vista por mes trabajado";
const CASH_VIEW_TEXT = "Vista por mes de cobro";

/**
 * Node ships its own `localStorage` global (empty unless started with
 * --localstorage-file), and it shadows the one jsdom provides. An in-memory
 * stand-in keeps the tests honest about what the component actually persists.
 */
function createMemoryStorage(): Storage {
  const values = new Map<string, string>();

  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => void values.delete(key),
    setItem: (key, value) => void values.set(key, value),
  };
}

let storage: Storage;

beforeEach(() => {
  storage = createMemoryStorage();
  vi.stubGlobal("localStorage", storage);
  // The component keeps its store at module level, so each test gets a fresh
  // module instead of inheriting the previous test's choice.
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function renderSwitch() {
  const { ForecastViewSwitch } = await import(
    "@/app/forecast/forecast-view-switch"
  );

  return render(
    <ForecastViewSwitch
      workView={<p>{WORK_VIEW_TEXT}</p>}
      cashView={<p>{CASH_VIEW_TEXT}</p>}
    />,
  );
}

describe("ForecastViewSwitch", () => {
  test("opens on the work-month view", async () => {
    // Arrange & Act
    await renderSwitch();

    // Assert
    expect(screen.getByText(WORK_VIEW_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(CASH_VIEW_TEXT)).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Por mes trabajado" }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  test("switches to the cash view and remembers it", async () => {
    // Arrange
    const user = userEvent.setup();
    await renderSwitch();

    // Act
    await user.click(screen.getByRole("button", { name: "Por mes de cobro" }));

    // Assert
    expect(screen.getByText(CASH_VIEW_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(WORK_VIEW_TEXT)).not.toBeInTheDocument();
    expect(storage.getItem(FORECAST_VIEW_STORAGE_KEY)).toBe("cash");
  });

  test("restores the remembered view", async () => {
    // Arrange
    storage.setItem(FORECAST_VIEW_STORAGE_KEY, "cash");

    // Act
    await renderSwitch();

    // Assert
    expect(screen.getByText(CASH_VIEW_TEXT)).toBeInTheDocument();
  });

  test("ignores an unknown stored value", async () => {
    // Arrange
    storage.setItem(FORECAST_VIEW_STORAGE_KEY, "sideways");

    // Act
    await renderSwitch();

    // Assert
    expect(screen.getByText(WORK_VIEW_TEXT)).toBeInTheDocument();
  });

  test("still switches when storage is unavailable", async () => {
    // Arrange
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("storage disabled");
      },
      setItem: () => {
        throw new Error("storage disabled");
      },
    });
    const user = userEvent.setup();
    await renderSwitch();
    expect(screen.getByText(WORK_VIEW_TEXT)).toBeInTheDocument();

    // Act
    await user.click(screen.getByRole("button", { name: "Por mes de cobro" }));

    // Assert
    expect(screen.getByText(CASH_VIEW_TEXT)).toBeInTheDocument();
  });
});
