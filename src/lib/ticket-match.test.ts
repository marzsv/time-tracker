import { describe, expect, test } from "vitest";
import {
  findDecisiveTicketMatch,
  rankTicketMatches,
  scoreTicketMatch,
  type TicketMatchCandidate,
} from "@/lib/ticket-match";

const IMPORTER: TicketMatchCandidate = {
  id: "ticket-importer",
  title: "CNET | Parsely importer metadata",
  jiraKey: "CNG-42",
};

const IMPORTER_FOLLOW_UP: TicketMatchCandidate = {
  id: "ticket-importer-follow-up",
  title: "ZDNET | Parsely importer metadata",
  jiraKey: "CNG-77",
};

const CHECKOUT: TicketMatchCandidate = {
  id: "ticket-checkout",
  title: "Checkout rewrite",
  jiraKey: null,
};

describe("scoreTicketMatch", () => {
  test("scores a title that matches once the brand prefix is dropped", () => {
    // Arrange
    const hint = "Parsely importer metadata";

    // Act
    const score = scoreTicketMatch(IMPORTER, hint);

    // Assert
    expect(score).toBeGreaterThan(scoreTicketMatch(IMPORTER, "importer"));
  });

  test("scores a mention of the Jira key as an exact match", () => {
    // Arrange
    const hint = "cng-42";

    // Act
    const score = scoreTicketMatch(IMPORTER, hint);

    // Assert
    expect(score).toBe(scoreTicketMatch(IMPORTER, "Parsely importer metadata"));
  });

  test("does not match an unrelated ticket", () => {
    // Arrange
    const hint = "invoice pdf";

    // Act
    const score = scoreTicketMatch(CHECKOUT, hint);

    // Assert
    expect(score).toBe(0);
  });
});

describe("rankTicketMatches", () => {
  test("drops the candidates the mention does not reach", () => {
    // Arrange
    const hint = "checkout";

    // Act
    const ranked = rankTicketMatches([IMPORTER, CHECKOUT], hint);

    // Assert
    expect(ranked.map((match) => match.candidate.id)).toEqual([
      "ticket-checkout",
    ]);
  });

  test("breaks a tie in favour of the more recently logged ticket", () => {
    // Arrange
    const hint = "Parsely importer metadata";
    const recentTicketIds = ["ticket-importer-follow-up", "ticket-importer"];

    // Act
    const ranked = rankTicketMatches(
      [IMPORTER, IMPORTER_FOLLOW_UP],
      hint,
      recentTicketIds,
    );

    // Assert
    expect(ranked[0].candidate.id).toBe("ticket-importer-follow-up");
  });
});

describe("findDecisiveTicketMatch", () => {
  test("returns the single best candidate", () => {
    // Arrange
    const ranked = rankTicketMatches([IMPORTER, CHECKOUT], "checkout");

    // Act
    const best = findDecisiveTicketMatch(ranked);

    // Assert
    expect(best?.id).toBe("ticket-checkout");
  });

  test("returns null when two candidates match equally well", () => {
    // Arrange: without recency there is nothing to break the tie with.
    const ranked = rankTicketMatches(
      [IMPORTER, IMPORTER_FOLLOW_UP],
      "Parsely importer metadata",
    );

    // Act
    const best = findDecisiveTicketMatch(ranked);

    // Assert
    expect(best).toBeNull();
  });

  test("returns null when nothing matched", () => {
    // Arrange
    const ranked = rankTicketMatches([IMPORTER], "invoice pdf");

    // Act
    const best = findDecisiveTicketMatch(ranked);

    // Assert
    expect(best).toBeNull();
  });
});
