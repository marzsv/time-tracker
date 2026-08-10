// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import { CancelEditButton } from "@/components/cancel-edit-button";

const ORIGINAL_TITLE = "Original title";

/** The button as it lives in the app: a form opened inside a <details>. */
function renderInsideDetails(onCancel?: () => void) {
  render(
    <details open data-testid="panel">
      <summary>Editar</summary>
      <form>
        <input name="title" defaultValue={ORIGINAL_TITLE} aria-label="Título" />
        <CancelEditButton onCancel={onCancel} />
      </form>
    </details>,
  );
}

describe("CancelEditButton", () => {
  test("folds the enclosing details panel back up", async () => {
    // Arrange
    const user = userEvent.setup();
    renderInsideDetails();

    // Act
    await user.click(screen.getByRole("button", { name: "Cancelar" }));

    // Assert
    expect(screen.getByTestId("panel")).not.toHaveAttribute("open");
  });

  test("resets the form fields to their server-rendered values", async () => {
    // Arrange
    const user = userEvent.setup();
    renderInsideDetails();
    const titleInput = screen.getByLabelText("Título");
    await user.clear(titleInput);
    await user.type(titleInput, "Edited title");

    // Act
    await user.click(screen.getByRole("button", { name: "Cancelar" }));

    // Assert
    expect(titleInput).toHaveValue(ORIGINAL_TITLE);
  });

  test("notifies the form so it can remount controlled fields", async () => {
    // Arrange
    const onCancel = vi.fn();
    const user = userEvent.setup();
    renderInsideDetails(onCancel);

    // Act
    await user.click(screen.getByRole("button", { name: "Cancelar" }));

    // Assert
    expect(onCancel).toHaveBeenCalledOnce();
  });
});
