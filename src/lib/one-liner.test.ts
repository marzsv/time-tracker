import { describe, expect, test } from "vitest";
import { SHORT_DESCRIPTION_MAX_LENGTH } from "@/lib/constants";
import {
  buildOneLiner,
  clampOneLiner,
  referenceTicketKey,
} from "@/lib/one-liner";

const TICKET_KEY = "CNG-1683";

describe("clampOneLiner", () => {
  test("leaves a sentence within the field limit untouched", () => {
    // Arrange
    const sentence = "Fixed the Parsely author metadata on CNET.";

    // Act
    const clamped = clampOneLiner(sentence);

    // Assert
    expect(clamped).toBe(sentence);
  });

  test("cuts an overlong sentence at a word boundary", () => {
    // Arrange
    const sentence = `${"word ".repeat(60)}end`;

    // Act
    const clamped = clampOneLiner(sentence);

    // Assert
    expect(clamped.length).toBeLessThanOrEqual(SHORT_DESCRIPTION_MAX_LENGTH);
    expect(clamped.endsWith("word")).toBe(true);
  });

  test("cuts mid-word when a single word exceeds the limit on its own", () => {
    // Arrange
    const sentence = "x".repeat(SHORT_DESCRIPTION_MAX_LENGTH + 10);

    // Act
    const clamped = clampOneLiner(sentence);

    // Assert
    expect(clamped.length).toBe(SHORT_DESCRIPTION_MAX_LENGTH);
  });
});

describe("referenceTicketKey", () => {
  test("opens the sentence with the ticket key", () => {
    // Arrange
    const sentence = "Fixed the post_author bug.";

    // Act
    const referenced = referenceTicketKey(sentence, TICKET_KEY);

    // Assert
    expect(referenced).toBe(`${TICKET_KEY}: Fixed the post_author bug.`);
  });

  test("never doubles a key the sentence already carried", () => {
    // Arrange
    const sentence = `${TICKET_KEY} - Fixed the post_author bug.`;

    // Act
    const referenced = referenceTicketKey(sentence, TICKET_KEY);

    // Assert
    expect(referenced).toBe(`${TICKET_KEY}: Fixed the post_author bug.`);
  });

  test("leaves the sentence alone for a ticket without a key", () => {
    // Arrange
    const sentence = "Reviewed the sprint board.";

    // Act
    const referenced = referenceTicketKey(sentence, null);

    // Assert
    expect(referenced).toBe(sentence);
  });

  test("keeps the key alone when it was the whole sentence", () => {
    // Arrange
    const sentence = TICKET_KEY;

    // Act
    const referenced = referenceTicketKey(sentence, TICKET_KEY);

    // Assert
    expect(referenced).toBe(TICKET_KEY);
  });
});

describe("buildOneLiner", () => {
  test("prefixes the key and cuts the result to the field limit", () => {
    // Arrange
    const sentence = `${"word ".repeat(60)}end`;

    // Act
    const oneLiner = buildOneLiner(sentence, TICKET_KEY);

    // Assert
    expect(oneLiner.startsWith(`${TICKET_KEY}: `)).toBe(true);
    expect(oneLiner.length).toBeLessThanOrEqual(SHORT_DESCRIPTION_MAX_LENGTH);
  });
});
