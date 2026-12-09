-- Remove sample data that was inserted by earlier migrations (0007 and 0010)
-- so production starts clean. Local and staging environments still get sample data from seed/.

DELETE FROM steward_messages WHERE thread_id IN (201, 202, 203);
DELETE FROM steward_thread_participants WHERE thread_id IN (201, 202, 203);
DELETE FROM steward_threads WHERE id IN (201, 202, 203);

DELETE FROM email_messages WHERE thread_id IN (2, 3, 4);
DELETE FROM email_threads WHERE id IN (2, 3, 4);

DELETE FROM faqs WHERE id = 100 AND answer = '';
