-- Until now groups had no members. Keep access for everyone who already takes part.
INSERT INTO "GroupMember" ("groupId", "userId", "role")
SELECT DISTINCT ON (m."groupId", m."userId") m."groupId", m."userId", m."role"
FROM (
  SELECT "id" AS "groupId", "creatorId" AS "userId", 'OWNER'::"GroupRole" AS "role", 0 AS rank FROM "Group"
  UNION ALL
  SELECT "groupId", "authorId", 'MEMBER'::"GroupRole", 1 FROM "Issue"
  UNION ALL
  SELECT "groupId", "assignedToUserId", 'MEMBER'::"GroupRole", 1 FROM "Issue" WHERE "assignedToUserId" IS NOT NULL
) m
ORDER BY m."groupId", m."userId", m.rank
ON CONFLICT DO NOTHING;
