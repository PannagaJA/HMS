-- Backfill course, semester, and batch for existing student records based on USN/enrollment_no
-- Only updates rows where course, semester, or batch is currently NULL

UPDATE public.students
SET
  course = COALESCE(
    course,
    CASE
      WHEN UPPER(enrollment_no) ~ '^[0-9][A-Z]{2}[0-9]{2}CS' THEN 'B.E CSE'
      WHEN UPPER(enrollment_no) ~ '^[0-9][A-Z]{2}[0-9]{2}EC' THEN 'B.E ECE'
      WHEN UPPER(enrollment_no) ~ '^[0-9][A-Z]{2}[0-9]{2}CV' THEN 'B.E Civil'
      WHEN UPPER(enrollment_no) ~ '^[0-9][A-Z]{2}[0-9]{2}CI' THEN 'B.E CSE (AI & ML)'
      ELSE NULL
    END
  ),
  semester = COALESCE(
    semester,
    CASE
      WHEN UPPER(enrollment_no) ~ '^[0-9][A-Z]{2}22' THEN '8'
      WHEN UPPER(enrollment_no) ~ '^[0-9][A-Z]{2}26' THEN '1'
      ELSE NULL
    END
  ),
  batch = COALESCE(
    batch,
    CASE
      WHEN UPPER(enrollment_no) ~ '^[0-9][A-Z]{2}22' THEN '2022-2026'
      WHEN UPPER(enrollment_no) ~ '^[0-9][A-Z]{2}26' THEN '2026-2030'
      ELSE NULL
    END
  )
WHERE course IS NULL OR semester IS NULL OR batch IS NULL;
