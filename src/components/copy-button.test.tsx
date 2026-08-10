// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test } from "vitest";
import { CopyOnClick } from "@/components/copy-button";

/** Mirrors the component's feedback window so the fade-back can be awaited. */
const FEEDBACK_TIMEOUT_MS = 2000;

/** Slack on top of the feedback window so the wait is not flaky. */
const FADE_BACK_GRACE_MS = 1000;

const ONE_LINER = "Fixed the CNET post_author bug affecting Parsely metadata.";
const RENDERED_LINE = `8 h · ${ONE_LINER}`;

describe("CopyOnClick", () => {
  test("copies the text on click, not the rendered line", async () => {
    // Arrange
    const user = userEvent.setup();
    render(<CopyOnClick text={ONE_LINER}>{RENDERED_LINE}</CopyOnClick>);

    // Act
    await user.click(screen.getByRole("button", { name: RENDERED_LINE }));

    // Assert
    expect(await screen.findByText("Copiado ✓")).toBeInTheDocument();
    await expect(navigator.clipboard.readText()).resolves.toBe(ONE_LINER);
  });

  test("shows the original line again after the confirmation fades", async () => {
    // Arrange
    const user = userEvent.setup();
    render(<CopyOnClick text={ONE_LINER}>{RENDERED_LINE}</CopyOnClick>);

    // Act
    await user.click(screen.getByRole("button", { name: RENDERED_LINE }));
    await screen.findByText("Copiado ✓");

    // Assert
    expect(
      await screen.findByText(
        RENDERED_LINE,
        {},
        { timeout: FEEDBACK_TIMEOUT_MS + FADE_BACK_GRACE_MS },
      ),
    ).toBeInTheDocument();
  });
});
