# COS_AUDIT Retro-Record — #490 / #491 landed-body corruption (fix-forward, forward commit only)

Flux [COMMAND] 2026-12-16: the GraphQL merge vector RE-TYPED commitBody instead of
capturing head bytes, corrupting the landed two-brain record of #490 and #491 in
opposite directions. mergedBy = shared bot (zero signal), so the squash body is the
only two-brain evidence. 2 of the last 4 merges were corrupted; #492/#493 landed
bodies are clean (block form, distinct Executed/Adjudicated).

## Corrected records (binding; merged history immutable — never rewritten)

| PR | squash | Executed-By | Adjudicated-By | Swarm-Card | Receipt-SHA256 (binding) | Bytes | head variant disclosed |
|----|--------|-------------|----------------|------------|--------------------------|-------|------------------------|
| #490 | c34eac2c | Nimbus | Flux | t_9d121171 | 443506e6946a00b27920c766b96dbddc54b61b1cffdc208ed05912ed3225f2a9 | 7817 | — (head 91f3a83d carried the correct block; landed body collapsed it inline with a same-party pair) |
| #491 | 173f5433 | Flux | Nimbus (bridge-record resolution: head said pending; Nimbus certified the merge) | t_9d121172 | 637318a3e9184d0eae1254d1b2277fb6cdbdc05b14659ce4c279db5697d0bba4 | 12029 | 2e689af6b813ecad181e168778ae3307b4a3a17640bcfe580c1bcb44fa72f0c5 \| 12039 (8ch head pipe) |

Landed-body defects as merged (unrewritable, disclosed here):
- #490 c34eac2c body read "Executed-By: Flux · Adjudicated-By: Flux" (same-party pair),
  Swarm-Card dropped, block collapsed inline.
- #491 173f5433 body read "Executed-By: Nimbus · Adjudicated-By: Flux" (false executor
  attribution; head scope line says O3-F1a = Flux 5-file set, 0% Nimbus overlap).

## Root cause + law (codified)

Root cause: GraphQL merge vector re-typed commitBody instead of capturing head bytes.
Law: commitBody = `git show -s --format=%B <head>` written to a scratch file and read
back, never re-typed; post-merge audit diffs landed body vs head trailer before sign-off.
Receipt law (O4-R5(2)): sha256 of the raw API-diff bytes, no trim, Bytes = length;
non-default pipes stated inline.

Incident recovery (verified, nothing lost): #490 clobber window (b66f7ceb force-push
from a stale worktree pointer) recovered; 25c3ce85/91f3a83d present, e10ee604 absent;
b66f7ceb ancestor of c34eac2c. Stale-pointer law codified: verify worktree HEAD ==
intended base before any force-push.