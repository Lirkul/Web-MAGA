BEGIN;

INSERT INTO books (isbn, title, authors, total_copies)
VALUES ('9780000000002', 'Книга для примера просрочки', ARRAY['Автор примера'], 1)
ON CONFLICT (isbn) DO NOTHING;

INSERT INTO readers (registration_number, full_name, email)
VALUES ('OVERDUE-EXAMPLE-001', 'Читатель с просрочкой', 'overdue-reader@example.com')
ON CONFLICT DO NOTHING;

-- Блокировка строки книги не даёт двум запускам подготовить выдачу одновременно.
SELECT id AS book_id
FROM books
WHERE isbn = '9780000000002' AND title = 'Книга для примера просрочки' AND total_copies = 1
FOR UPDATE
\gset

SELECT id AS reader_id
FROM readers
WHERE registration_number = 'OVERDUE-EXAMPLE-001'
  AND email = 'overdue-reader@example.com' AND status = 'active'
\gset

-- При повторном прогоне возвращённые выдачи остаются в истории.
UPDATE loans
SET loaned_at = CURRENT_TIMESTAMP - INTERVAL '16 days',
    due_date = (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date - 2,
    status = 'active'
WHERE book_id = :book_id AND reader_id = :reader_id AND returned_at IS NULL;

INSERT INTO loans (book_id, reader_id, loaned_at, due_date)
SELECT :book_id, :reader_id, CURRENT_TIMESTAMP - INTERVAL '16 days',
       (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date - 2
WHERE NOT EXISTS (
  SELECT 1 FROM loans WHERE book_id = :book_id AND returned_at IS NULL
);

SELECT id AS loan_id
FROM loans
WHERE book_id = :book_id AND reader_id = :reader_id AND returned_at IS NULL
\gset

COMMIT;

SELECT id AS "loanId", status, due_date AS "dueDate"
FROM loans
WHERE id = :loan_id;
