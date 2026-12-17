-- Candidacies created before messaging existed get their conversation (D-19, FR-MSG-01).
INSERT INTO conversations (id, candidacy_id, project_id, author_id, illustrator_id, updated_at)
SELECT gen_random_uuid(), c.id, c.project_id, p.author_id, c.illustrator_id, now()
FROM candidacies c
JOIN projects p ON p.id = c.project_id
WHERE NOT EXISTS (SELECT 1 FROM conversations v WHERE v.candidacy_id = c.id);
