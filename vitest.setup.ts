import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";

// Component tests render into a shared document; without this a second test
// would query a page that still holds the first test's markup.
afterEach(() => {
  cleanup();
});
