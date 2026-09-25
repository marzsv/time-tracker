/**
 * Allowed values for Ticket.source. SQLite does not support Prisma enums, so
 * the valid set lives here and is enforced by the validation schemas.
 */
export const TICKET_SOURCES = ["manual", "jira"] as const;

export type TicketSource = (typeof TICKET_SOURCES)[number];

/**
 * Allowed values for Invoice.status.
 *
 * `void` is the terminal state of a mistaken invoice: its correlative stays
 * consumed for good, so a number is never printed on two documents.
 */
export const INVOICE_STATUSES = ["draft", "issued", "void"] as const;

export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const MINUTES_PER_HOUR = 60;
export const HOURS_PER_DAY = 24;
export const MONTHS_PER_YEAR = 12;
export const DAYS_PER_WEEK = 7;

/** Weekday indexes as returned by Date.getUTCDay(). Weeks are shown Mon-Sun. */
export const SUNDAY_INDEX = 0;
export const MONDAY_INDEX = 1;
export const SATURDAY_INDEX = 6;

/** Monetary amounts are stored as integer minor units. */
export const CENTS_PER_UNIT = 100;

/** A full working day, used as the default duration of a new entry. */
export const HOURS_PER_WORKDAY = 8;
export const DEFAULT_ENTRY_MINUTES = HOURS_PER_WORKDAY * MINUTES_PER_HOUR;

/** Working days in a Monday-to-Friday week. */
export const WORKDAYS_PER_WEEK = 5;

/**
 * Whether Saturday and Sunday count as working days while the Settings row
 * says nothing. Off by default: the week runs Monday to Friday.
 */
export const DEFAULT_WORKS_WEEKENDS = false;

/**
 * Months between the month worked and the month it is paid, while the client
 * says nothing. Zero: the application does not assume the client pays late.
 */
export const DEFAULT_PAYMENT_LAG_MONTHS = 0;
export const MIN_PAYMENT_LAG_MONTHS = 0;
/** A year of delay is already unheard of; anything above is a typo. */
export const MAX_PAYMENT_LAG_MONTHS = MONTHS_PER_YEAR;

/** How far the forecast looks ahead: a year, counting the month in progress. */
export const FORECAST_MONTHS = MONTHS_PER_YEAR;

/** An entry cannot span more time than the day itself. */
export const MAX_ENTRY_MINUTES = HOURS_PER_DAY * MINUTES_PER_HOUR;
export const MIN_ENTRY_MINUTES = 1;

/**
 * Work is logged in quarter-hour steps: finer precision is noise in a day log,
 * and every duration the application produces has to land on this grid so the
 * hours input, which steps by a quarter, can still edit it by hand.
 */
export const QUARTERS_PER_HOUR = 4;
export const MINUTES_PER_QUARTER_HOUR = MINUTES_PER_HOUR / QUARTERS_PER_HOUR;
export const HOURS_PER_QUARTER_HOUR = 1 / QUARTERS_PER_HOUR;

/** How many recently used tickets the picker offers before the full list. */
export const RECENT_TICKETS_LIMIT = 5;

/**
 * The epic every project keeps for work that belongs to no other, and the
 * catch-all ticket inside it. Entries must always point to a ticket, so this
 * bucket is what makes "work without a ticket" loggable at all. The seed
 * creates them and the composer routes general work here, so the two names
 * live in one place instead of being repeated as string literals.
 */
export const GENERAL_EPIC_NAME = "General";
export const GENERAL_WORK_TICKET_TITLE = "General work";

/**
 * Shape of a Jira issue key ("CNG-1234"). A mention that does not match is
 * treated as free text, never as a key: only a well-formed key may create a
 * ticket.
 */
export const JIRA_KEY_PATTERN = /^[A-Z][A-Z0-9]*-\d+$/;

/** How many tickets a fuzzy mention may offer before the choice is the user's. */
export const MAX_TICKET_CANDIDATES = 5;

/**
 * Tasks one note may produce. A day split finer than this is either a mistake
 * or a note that should be written in two passes, and capping it keeps the
 * extraction from running into its token budget.
 */
export const MAX_EXTRACTED_TASKS = 12;

/** Length limits on free text, applied in the interface. */
export const SHORT_DESCRIPTION_MAX_LENGTH = 200;
export const TITLE_MAX_LENGTH = 200;

/**
 * Cap of the external daily-report field the week list's copied text is
 * pasted into: a day's one-liners combined must fit it as a whole.
 */
export const DAY_REPORT_MAX_LENGTH = 300;

/** Invoice correlative: INV-00010 */
export const INVOICE_NUMBER_PREFIX = "INV-";
export const INVOICE_NUMBER_DIGITS = 5;

/**
 * The counter never hands out a number below this, and a fresh database starts
 * here unless INVOICE_SEQUENCE_START says otherwise. Set that variable when the
 * numbering continues a series issued before this application existed.
 */
export const MIN_INVOICE_SEQUENCE = 1;

/** The single row of Issuer and InvoiceSequence is addressed by this id. */
export const SINGLETON_ID = "singleton";

/**
 * localStorage key remembering that monetary amounts are blurred. Read by an
 * inline script in the root layout before first paint, so a reload never
 * flashes the amounts; owned by the header eye toggle afterwards.
 */
export const MONEY_VISIBILITY_STORAGE_KEY = "time-tracker.hide-money";

/**
 * localStorage key remembering which side the forecast is read from: the month
 * worked or the month the money lands. Restored after hydration.
 */
export const FORECAST_VIEW_STORAGE_KEY = "time-tracker.forecast-view";

/** Locale used to render human-facing dates; the interface copy is Spanish. */
export const UI_DATE_LOCALE = "es";

/** Month labels used to build invoice period labels such as "Mar 2025". */
export const MONTH_SHORT_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;
