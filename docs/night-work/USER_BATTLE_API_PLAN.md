# User Battle and Co-op API Plan

## MVP implemented slice: friend PK

Endpoint: `POST /api/battle/friend`

Request body:

```json
{
  "targetUserId": 2,
  "petInstanceId": "optional-challenger-pet-instance-id"
}
```

Rules:

- Requires an authenticated active account.
- `targetUserId` must be an accepted friend of the caller.
- Both users must have at least one pet; caller may choose one of their own pets, otherwise the active pet is used.
- The opponent always uses their active pet, falling back to their first pet.
- The battle resolver is pure for user-vs-user PK: it returns a replay and does not mutate either pet. This keeps the first slice safe and prevents modifying a friend’s pet state.
- Response includes a readonly opponent snapshot using the same safety shape as friend Pokémon viewing.

Response shape (selected fields):

```json
{
  "battle": {
    "ok": true,
    "mode": "friend-battle",
    "winner": "challenger|opponent|draw",
    "participants": {
      "challenger": { "userId": 1, "pet": {}, "pokemon": {} },
      "opponent": { "userId": 2, "pet": {}, "pokemon": {} }
    },
    "turns": [],
    "log": [],
    "at": "ISO timestamp"
  },
  "opponent": { "readonly": true }
}
```

## Security boundaries

- Do not accept an opponent pet instance id in the MVP; the server chooses the opponent active pet.
- Do not persist battle rewards, EXP, HP, status, or friendship changes for the opponent.
- Do not expose full Pokédex data/stats beyond the existing battle replay fields and safe Pokémon snapshots.
- Audit only summary metadata: actor, target, winner, and pet instance ids.

## Next co-op dungeon API design

A later co-op slice can reuse the friend gate and pure replay approach:

- `POST /api/coop/dungeons/:dungeonId/invites` — invite accepted friend.
- `POST /api/coop/invites/:inviteId/accept` — accept pending invite.
- `POST /api/coop/runs/:runId/start` — generate local question set for both players.
- `POST /api/coop/runs/:runId/answer` — each player submits their own answers.
- `POST /api/coop/runs/:runId/complete` — award caller-owned rewards only after pass threshold.

Initial implementation should persist co-op run records only after defining storage for JSON and MySQL parity.
