# Shirt to Short: where things stand

*The current state, kept short on purpose. Every line here should be true today; a date in brackets is the ruling a line rests on. The full record is `docs/log.md`: every ruling, measurement and run, oldest first. Keep both: when something is decided or built, add a dated entry at the end of `docs/log.md` (who said what, what was built, what was measured, what was not seen), and change the lines here that it makes untrue.*

## What it is

A production line that takes the story records News Shirt writes and makes short videos from them. It is freestanding: its own repo, its own Railway service ("shorts"), its own Admin, its own feed at shorts.smalltalk.pics. It reads News Shirt and shares no code or server with it. A business of Lowell Goss with Jonah Staw.

It is a test: can a chain of specialized stages, like News Shirt's, make a good short. The shorts are marketing, but they are not trying to sell the shirt. The short carries the idea and is not tied to the shirt [Dec 9].

## What is built

The service stands up and nothing more [Dec 9]: `web/server.js` answers a holding page at `/`, counts at `/api/status` (which of the nine expected variables are set, by name, never a value, and whether the volume is mounted), and a robots file that keeps search engines out. No model is called, nothing is generated, nothing is spent. No stage of the line exists yet. The first deploy was seen by Lowell in Railway as successful and online [Dec 9]. In production the status address answered all nine variables set, none missing, and the volume mounted [his screenshot, Dec 10].

## Rules of the build

Carried over from News Shirt and governing everything here.

- Code is the skeleton, the model is the judgment. Models read, judge and choose. Code owns eligibility, counts, timing on the frame, assembly, captions, state and cost. No lexicon, no keyword list and no regex decides what something means.
- Every model answer is typed.
- Prompts in `prompts/` are his texts. They are used word for word and changed only on his OK. No prompt is changed by any automatic means.
- Prompts teach a role how to think and judge. Approach, not rules: no lists of moves, no signatures, nothing that names him, no example lines, none of his marked taste.
- Plan changes come only from his OK. His hand edits stand.
- Report what was measured, not what was intended. Say what could not be tested.
- No em dashes anywhere. Direct, understated, concrete.
- Every generation spends credits. Tests and runs happen only on his word, with a cap he sets.
- Nothing is built ahead of his go.

## The design

The agreed flow, roles, company and the director's approach are recorded in the doc "Shorts machine: craft research by specialization" (https://claude.ai/artifact/9XU6CBJhhx2P3f4xdAoUkW), in its section "Decisions and flow, as of Dec 9, 2026 (evening)". In brief:

- Input: a story whose shirt came through the whole News Shirt process, human triage included. The full record goes to four writers (the insister, the witness, the format thief, the connector).
- The page: pitches; the head writer sends few on; treatment; casting; notes and one revision; script; a cold read with notes from the troupe and the director, one revision; the head writer rules (shoot, one more pass, or kill and take the next pitch). The stance is asked there.
- The screen: the director's plan with coverage; the look as stills (several cinematographers matched to the scene, costume, set); music chosen; voices read; an animatic; his triage at the animatic; the shoot; a picture check; several edits, the director choosing; sound and music made to the cut; finish; a last look with the stance; publish.
- The company: a fixed troupe of eight photoreal players who play roles. A lane is a way of being wrong, never an identity. Real public figures are played by a company member, never generated as themselves.
- Two senior judges: the head writer rules the page, the director rules the screen.

## Setup

| Thing | State |
|---|---|
| Repo `lowellgoss/shorts` | His. Railway deploys `main` on every push |
| Railway service "shorts" | His. Railpack builder, Node 20, US West, one replica. Online |
| Domain | shorts.smalltalk.pics, to port 8080, through Cloudflare |
| Volume "spirited-volume" | Attached. Its mount path is read from Railway's own `RAILWAY_VOLUME_MOUNT_PATH`. Job state will live there. Nothing writes to it yet |
| Bucket "tidy-shorts" | His, empty, linked to the service. Read as `BUCKET_NAME`, `BUCKET_ENDPOINT`, `BUCKET_REGION`, `BUCKET_ACCESS_KEY_ID`, `BUCKET_SECRET_ACCESS_KEY`. Video will live there. Nothing writes to it yet. A plain `BUCKET` is also set and is not read |
| Keys set by him | `ANTHROPIC_API_KEY`, `ELEVENLABS_API_KEY`, `RUNWAY_API_KEY`, `RECORDS_KEY` |
| Runway | A new account and key made for this project alone [Dec 10]. It shares nothing with News Shirt's account. Saved players (a face and a voice) live in this account. Its balance has not been seen by the build session |
| ElevenLabs | A new key [Dec 10]. Set on the service only; the build session's workspace holds no key |
| News Shirt's records | Read with `RECORDS_KEY` in the header `x-records-key` at smalltalk.pics `/api/records/<run>/<story>.json`, `/api/records?since=<time>`, `/api/records/pic/<run>/<story>/<file>` |

## How to work on it

- One Node server, no dependencies yet. `npm test` runs the tests.
- Every push to `main` redeploys the service.
- The build session cannot see Railway, server logs or Admin, and has not been able to reach smalltalk.pics or shorts.smalltalk.pics from its own network.

## Open, his to rule on

- `RECORDS_KEY` holds the same value as News Shirt's, which was pasted into a chat on Dec 9. To be replaced on both services at some point.
- A cap for the craft tests. They run on this service with its own keys, not from a chat connector [Dec 10], so the service needs a test page before any test can run.
- smalltalk.pics and shorts.smalltalk.pics are not on the build session's allowed sites, so it cannot read the records or check its own deploys.
- The remaining role interviews and every role's text; the eight player sheets.
- Where voices come from (needs tests).

## Decided

- One short a story [Dec 10].
- Craft tests run on the shorts service with its own keys [Dec 10].
