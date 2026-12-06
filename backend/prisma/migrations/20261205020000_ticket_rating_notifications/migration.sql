ALTER TABLE public."Tickets"
  ADD COLUMN IF NOT EXISTS "RatingComment" text;

ALTER TABLE public."UserNotifications"
  ADD COLUMN IF NOT EXISTS "Rating" double precision,
  ADD COLUMN IF NOT EXISTS "RatingComment" text;
