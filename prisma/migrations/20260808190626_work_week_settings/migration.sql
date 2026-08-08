-- CreateTable: application preferences, a single row addressed by "singleton".
-- `worksWeekends` defaults to false: the working week runs Monday to Friday.
CREATE TABLE "Settings" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'singleton',
    "worksWeekends" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
