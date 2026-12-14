# Shirt to Short: where things stand

*The current state, kept short on purpose. Every line here should be true today; a date in brackets is the ruling a line rests on. The full record is `docs/log.md`: every ruling, measurement and run, oldest first. Keep both: when something is decided or built, add a dated entry at the end of `docs/log.md` (who said what, what was built, what was measured, what was not seen), and change the lines here that it makes untrue.*

## What it is

A production line that takes the story records News Shirt writes and makes short videos from them. It is freestanding: its own repo, its own Railway service ("shorts"), its own Admin, its own feed at shorts.smalltalk.pics. It reads News Shirt and shares no code or server with it. A business of Lowell Goss with Jonah Staw.

It is a test: can a chain of specialized stages, like News Shirt's, make a good short. The shorts are marketing, but they are not trying to sell the shirt. The short carries the idea and is not tied to the shirt [Dec 9].

## What is built

The framework [Dec 10]. It can read News Shirt, keep state, count spending against a cap, and take a story through the page one stage at a time. All 33 of the page's texts are in place as first drafts [Dec 10], so the page can run. The screen is not built, so no short can be made. In production it has read News Shirt once [Dec 10]: 146 listed, 146 read, none failed, 136 stories opened. Five stories have been taken through the whole page [Dec 10 and 11], and the head writer ruled to shoot all five, one of them after one more pass. $21.99 spent of the $50 cap [Dec 14, 4:40 pm]; $2.28 to $2.93 a story. The other 131 wait at Pitch. No bucket has been touched.

| Part | What it does | File |
|---|---|---|
| Reading News Shirt | Reads what changed, keeps a copy of each record, opens a story when a shirt of it is published, holds a story whose shirt is pulled. A record that could not be read is asked for again next time | `web/records.js` |
| State | JSON files on the volume, each written whole | `web/store.js` |
| Cost | Every model call goes in a ledger with its tokens and dollars. At or over the cap a call is refused. A model with no price cannot be called | `web/cost.js`, `web/prices.json` |
| The texts | A text is used only if its file is in `prompts/`. Drafts wait in `prompts/drafts/`, never read. Above the first line of three dashes is a note for people | `web/prompts.js` |
| The model call | Models of three makers can be asked, told apart by name: Anthropic's, OpenAI's and Google's [Dec 11]. `OPENAI_API_KEY` and `GEMINI_API_KEY` are set by him; only the pitch test uses them. One way in. Every answer is typed. A story's record is sent first and marked, so the service charges a fraction to read it again within a few minutes; the role is given the same words | `web/model.js` |
| The sheet of facts | The frame, the length and where the piece is watched, in one file. Handed to every role but the cold reader, so no text names them. Only the director is given the frame line [Dec 11]. Today: tall 9 by 16, 15 to 30 seconds, on a phone in a feed, and only the adult players of the company may be in it. The length is his [Dec 11] | `web/format.json` |
| The company's history | What each player has played and whether it was to their lane (the casting director's own word), written down when a piece is ruled to shoot and shown to casting | `web/records.js` |
| The settings | Audience and Tone, each one option or Off, after News Shirt's brief [Dec 11]. A library of his texts, edited in Admin's Settings tab, each edit a new version. Off adds nothing, and a test holds that. A chosen text is added after a role's own: both parts to the writers, the head writer and the director; Audience to the cold reader. A story takes its settings when it is pitched and keeps them | `web/settings.js` |
| Kept answers | Where a stage makes several calls, each answer is saved as it comes back, so a failed call is asked again alone | `web/page.js` |
| The page | Eleven stages: pitch, the writers' wishes, the head writer's pick, treatment, casting, notes on the treatment, treatment revised, script, the read, script revised, the ruling. A stage whose texts are not all there does not run and says which are missing | `web/page.js` |
| Admin | By stage, at `/admin`, opened with `ADMIN_KEY`. Read News Shirt, take one step on a story, see everything a story has made, see which texts exist, take every kept record as one file (`/admin/records.json`), and take the ledger of counted calls (`/admin/ledger.json`). Triage is a page that says nothing can reach it yet | `web/admin.js` |
| The review page | `/admin/bench`, named Productions in the nav [his, Dec 14]. A left nav of productions (every story ruled to shoot, by the name of its piece), then The company and Tests of the tools. A production opens with a summary of the story and tabs: Videos, Cast, Voices, Costumes, Plates, Sets (props sit under Sets). A thing is under a production because it was filed there: a Runway call can say `production` and `kind`, and what was made earlier is filed by hand in `runway/filed.json` (`POST /admin/bench/filed`). No label is read to decide what a thing is. Samples of the voices he did not pick are not shown anywhere; they stay on the volume and in the ledger | `web/productions.js` |
| The feed | `/`: finished shorts, one to a screen. Empty | `web/feed.js` |
| The bucket | The way in and a check that it answers. Nothing is written to it | `web/bucket.js` |
| Runway | The way in to the pictures, video and voices [Dec 14]. A call that can spend says what it should cost and is refused at the credit cap, by the ledger or by what the account says has gone. A task is followed to its end and what it made is copied to the volume. `RUNWAY_CAP_CREDITS`, 1,000 unless set | `web/runway.js` |

Nothing runs by itself: News Shirt is read when he asks in Admin, and a story moves one stage when he asks. There is no clock.

Not built: the screen (the director's plan, the look, the animatic, his triage, the shoot, the picture check, the edits, sound and music, the finish, the last look), publishing, and any craft test.

The first deploy was seen by Lowell in Railway as successful and online [Dec 9]. In production the status address answered all nine variables set and the volume mounted [his screenshot, Dec 10]. The framework's deploy was read by the build session at the status address [Dec 10]: 11 of 11 variables set, the volume mounted, a cap of $20, nothing spent. The crash notice on that deploy was the old deployment being stopped.

## The texts the page asks for

33 files, all in place in `prompts/` as first drafts, moved up on his go for the first run [Dec 10]. 14 more for the screen wait in `prompts/drafts/screen/` (the eye, which is his own wording; the cinematographers, the editors, costume, set, sound, the composer). A draft moves up only on his OK. Roles: `house`, `writers`, `writer_insister`, `writer_witness`, `writer_format_thief`, `writer_connector`, `head_writer`, `casting_director`, `director`, `cold_reader`, `troupe`, `stance`. What is asked at each step: `step_pitch`, `step_wish`, `step_pick`, `step_treatment`, `step_casting`, `step_treatment_note`, `step_director_note`, `step_treatment_revision`, `step_script`, `step_cold_read`, `step_troupe_note`, `step_script_revision`, `step_ruling`. The company, one sheet a player, in `prompts/company/`: `literalist`, `booster`, `proceduralist`, `authority`, `aggrieved`, `convert`, `plain_one`, `professional_voice`.

The forms of the answers (what fields a role fills in) are in `FORMS` in `web/page.js`. They are first drafts and his to change: a form shapes what a role is asked to say. Counts are in `PAGE`: up to 3 pitches a writer, up to 3 sent on, one more pass once. The head writer's reaction is recorded at the pick and the ruling on one scale [Dec 11]: how amused (nothing, a flicker, a smile, a laugh) and what else (surprised, saw something true, seen it before, winced, lost). The scale is a proposal; no text mentions it.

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

The agreed flow, roles, company and the director's approach, and every role interview with his words and the draft written from it (section "Role interviews and rulings, Dec 10, 2026"), are recorded in the doc "Shorts machine: craft research by specialization" (https://claude.ai/artifact/9XU6CBJhhx2P3f4xdAoUkW), in its section "Decisions and flow, as of Dec 9, 2026 (evening)". In brief:

- Input: a story whose shirt came through the whole News Shirt process, human triage included. A shirt that is published today counts as approved by him: he went through the feed and looked at every shirt, and what he rejected was taken down [Dec 10]. The full record goes to four writers (the insister, the witness, the format thief, the connector).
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
| Runway | A new account and key made for this project alone [Dec 10]. It shares nothing with News Shirt's account. Saved players (a face and a voice) live in this account. 8,000 credits and a monthly ceiling of 50,000, read Dec 11 through Admin (`/admin/accounts.json`) |
| ElevenLabs | A new key [Dec 10]. Set on the service only; the build session's workspace holds no key. The key may not read its own account (no `user_read`), so its balance and its other permissions have not been seen [Dec 11] |
| News Shirt's records | Read with `RECORDS_KEY` in the header `x-records-key` at smalltalk.pics `/api/records/<run>/<story>.json`, `/api/records?since=<time>`, `/api/records/pic/<run>/<story>/<file>` |

## How to work on it

- One Node server. One dependency, the S3 client for the bucket. `npm test` runs the tests (18, about a second; run in the workspace on Node 22); they use stand-ins for News Shirt and the model, in `testkit/`.
- Every push to `main` redeploys the service. So does changing a variable.
- A "Deploy Crashed" notice on a deploy is most likely the old deployment being stopped, not the new one failing (News Shirt, Nov 22). Three things stop it: the server leaves with code 0 when told to stop (in `web/server.js`, Dec 10); a Custom Start Command of `node web/server.js` in Railway; `RAILWAY_DEPLOYMENT_DRAINING_SECONDS` set to 10. To tell which deployment is serving, read `built` in `/api/status`.
- Status, no sign-in, counts only: `/api/status`.
- The build session cannot see Railway or server logs. It can reach smalltalk.pics and shorts.smalltalk.pics from its own network [allowed by him, Dec 10], so it reads the status addresses itself. It holds no key. It can work Admin through the browser pane of the Claude app when he is signed in there; it presses what reads or checks, and asks before any step that spends.

## A one-off to remove

- The bench's ear [Dec 14]: `web/bench.js` and `/admin/bench/listen`, `/admin/bench/heard.json`, `/admin/bench/picks`. A model that takes sound describes each voice sample. The `audio` field of the model call stays if the screen's judges are to listen.

- The bench [Dec 14]: `/admin/bench.json`, `/admin/bench/run`, `/admin/bench/ask`, `/admin/bench/follow/<id>` and `/admin/bench/file/...` in `web/admin.js`. Sends a Runway call as written, for the tests of the tools. Remove when the screen's stages make their own calls; `web/runway.js` stays.

- `/admin/unstage/<story>` in `web/admin.js` [Dec 14]: puts a kept script back as it was before the pass for place and opening. Used once on each of the two kept scripts.

- `develop` in `web/page.js` and `/admin/develop/<story>` in `web/admin.js` [Dec 11]: opens a pitch from a test set as a story at the treatment. With it, the three test stories on the USPS record. Two of the three are kept pieces (below) and are not to be removed with it.

- The pitch test [Dec 11]: `pitchTest` in `web/page.js`, its two routes in `web/admin.js` (`/admin/pitchtest/<story>`, `/admin/pitchtest.json`), `saveTest` and `tests` in `web/records.js`, and its test. It runs the pitch stage alone with the writers given only what was reported and said; a second arm (`?arm=mix`) puts each writer on a different model; a fourth (`?arm=rate`) has the head writer react to a funnel's pitches blind, without the record; a third (`?arm=funnel`) has every writer pitch on the cheapest quick model of three makers (`CHEAP` in `web/page.js`); `funnelmid` does the same on the middle model of each (`MID`) and `funneltop` on the largest (`TOP`); `set` runs the pitch stage under chosen settings on any of those; and `funnel2` is the cheap set again on the texts as they now stand; the rating can be pointed at any of them with `&of=`. Remove once he has ruled on what the writers are given.

## Open, his to rule on

- `SPEND_CAP_USD` is 50 [his, Dec 11] and `ADMIN_KEY` is set, both by him.
- A Custom Start Command of `node web/server.js` in Railway's settings, if it is not there already.
- Craft tests wait until every step has a text and he has reviewed the texts by hand [Dec 10].
- The forms of the answers and the counts, in `web/page.js`.

- `RECORDS_KEY` holds the same value as News Shirt's, which was pasted into a chat on Dec 9. To be replaced on both services at some point.
- The stance's question about fact was changed for a piece in which a player speaks invented words as a real public figure. He has read that wording and likes it ("truthy, not truth"; stretch and exaggeration are fine) [Dec 10]. A lawyer has not read it. The platforms' own rules on generated video of real people have not been checked, and are to be before anything is posted.
- From his listen [Dec 14]: the Kling takes say the written lines and "sound pretty real. Not perfect, but still impressive"; the two-player take is "very exaggerated"; a voice laid over a take afterwards matches the mouth "ok. Not amazing".
- The four cinematographer formations (advertising, documentary, studio drama, live and broadcast) are a first proposal.
- From five runs [Dec 11]. The head writer has never killed a piece: seven of seven shot by Dec 11, 10:50 pm (five of five at this count). Its reaction at the pick was "a laugh" four times of four and at the ruling "a smile" five times of five. Writers gave the same piece under the same or near-same title in four of five stories. First picks by writer: connector 2, witness 2, format thief 1, insister 0. Writers still place the camera in scripts, though only the director is now given the frame.
- Re-reading the record saved far less than the session estimated: the service keeps it only for calls whose answer form is also the same, so each stage with its own form pays to send it again. The judging model is 60% of the cost in a quarter of the calls.
- Where the sameness comes from, as the session reads the five runs [Dec 11]; not acted on. Within a story: the record hands the writers News Shirt's own list of what is absurd and its takes, and the pitches are those items staged (for the AAA story, ten or eleven of twelve pitches map onto the reading's five items; the reported story is about 7% of what a writer is given, News Shirt's lines, designs and shirts about 80%). Across stories: four of five pieces are one shape, a desk with a clerk who carries an institution and an ordinary person in front of it, which is the house idea done literally; the plain one is in four of five and the proceduralist in three, the literalist and the authority in none. The head writer never killing may follow from the first: everything it is shown began as a take News Shirt had already passed.
- The pitch test's result [Dec 11], which corrects the line above in part: given only the reported story, the writers still collided on the two news stories with the most pointed facts (three of ten pitches titled The Missing 121,000 and three Talk to a Human; four of eight on the Giuliani citation that stops at 2001). The two themes, given under 1,100 characters, came back wider (the team: ten distinct pieces in eleven, in a pub, the stands, a tattoo shop, a weather set). So News Shirt's reading is not the main cause on news. Four copies of one model reading the same facts, with no sight of each other, is.
- The pitch test's second arm [Dec 11]: each writer on a different model of the same maker (Fable, Sonnet, Opus, Haiku). Exact collisions fell (no title three times) and the cheapest model gave the oddest pitches, but the strongest idea in a story was still found by two or three of them (the calligrapher and the citation, three of eleven). So different models of one family help a little and do not solve it. The format thief reached for the same formats in every arm (a drug advertisement, a nature film, a local news hit, doorbell footage), which are the ones its own text lists.
- One piece names a real person (Giuliani) on a screen in the scene beside invented belongings and an invented price, with no player as him. The head writer held the stance and flagged that the record supports a past filing, not an open one.
- The funnel's result [Dec 11]: four writers on Haiku, GPT 5.4 nano and Gemini 3.1 Flash-Lite, story only, the texts as they were before that day's cuts. 24 to 28 pitches a story, about 3 cents for all five stories, no call failed. Wider on the news story that had collided most (Giuliani: about 15 places in 25 pitches). Each model has a habit: Flash-Lite gives the same idea whichever writer it is playing (The Advisor three times, The Warranty twice), nano writes what people believe and not what is seen, Haiku is the most exact and copies the sheet's word "adult" into pitches. Haiku and nano put quoted private people from the record into pieces by name. The pharmacy theme stayed at the counter in about 18 of 24. Not judged: whether any of these beats what the larger model wrote. The ledger shows the arm ran three times (128 calls, 10 cents); the session pressed it once and cannot say where the others came from.
- His blind ratings of the 25 Giuliani funnel pitches [Dec 11]: a smile 1 (Lawyers' Club Welcome), a flicker 5, nothing 19, no laugh. Haiku 1 smile in 9; Flash-Lite 4 flickers in 8; nano 1 flicker in 8. The witness's six all got nothing, as did every piece built on a bystander with the paperwork. The session's own picks did not match his: three of its four got nothing. The head writer then rated the same 25 blind, given the headline and summary and not the record: a smile 3, a flicker 7, nothing 15; the same answer as his on 17 of 25, and the same single top pick. It marked 8 as lost and 10 as seen before. His read of the set: not funny, sanctimonious, and written for an audience that knows the story's details. Whether the head writer is this strict with the record in hand has not been tested.
- The middle tier [Dec 11]: Sonnet 5.5, GPT 6.2 Sol and Gemini 3.5 Flash on the Giuliani story, the cut texts, 24 pitches for $0.21. The head writer, blind and without the record: a laugh 1, a smile 6, a flicker 12, nothing 5, against a smile 3, a flicker 8, nothing 16 for the cheap three on the same texts. His own blind ratings of the 24: a smile 3, a flicker 12, nothing 9, no laugh (the cheap set: 1, 5, 19); one smile for each of the three models; Sol had the fewest nothings (2 of 8), Sonnet the most (4 of 8). He and the head writer gave the same answer on 13 of 24; it gave its one laugh and two smiles to Sonnet pitches he gave nothing. He has now rated 49 pitches on this story, which a judge can be scored against. The cheap OpenAI model used so far (GPT 5.4 nano) is a generation old; GPT 6 Luna is the current one.
- The top tier [Dec 11]: Opus 5.5, GPT 6.2 Astra and Gemini 3.1 Pro preview on the Giuliani story, 25 pitches for $0.47. His blind ratings: a smile 2, a flicker 11, nothing 12, so no better than the middle tier (3, 12, 9) at more than twice the cost; the three models about alike. Across 74 pitches on this story: no laugh, 6 smiles. The head writer agreed with him on 8 of 25 here (17 of 25 on the cheap set, 13 of 24 on the middle): it gave 11 smiles and a laugh, most to Opus and Astra, none to Gemini Pro, and rated both of his smiles lower. It rewards a well-observed pitch; he is rating funny. It cannot stand in for him on the stronger models' work as it is. He wants to switch the story next.
- The 21 settings option texts (his News Shirt options reworded; the session's own Passing Through was deleted on his word, Dec 11) are drafts in `prompts/drafts/settings_options.md` and in his doc "Shirt to Short: settings option texts" (https://claude.ai/artifact/1i9CtqpKn5cdsadtKfbQ3S). Two are in the library, put there as drafted for a test on his word [Dec 11]: Gen X (Audience) and Weird (Tone). Both parts are Off for stories.
- A base beside a set [Dec 11]: the USPS story on GPT 6.2 Sol alone, everything Off against Gen X and Weird, 8 pitches each for 8 cents. His blind ratings: base a smile 1, a flicker 4, nothing 3; set a smile 2, a flicker 4, nothing 2. One pitch apart in eight, too few to call. The head writer gave the same answer on 4 of 16 and was higher on the rest (2 laughs, 10 smiles, no nothing), though its order follows his. Across 90 pitches on two stories he has given no laugh and 9 smiles.
- Three scripts from his smiles [Dec 11]: Just for the Photo, The Tip Screen and Twenty Dollars of Scarf (USPS), each opened as a test story at the treatment and taken to a script by the page's own stages, $2.16 in all. They sit at The read in Admin beside the real stories (`test: true`). The read, the revision and the ruling were not run. His reaction [Dec 11, evening]: the second and third (The Tip Screen, Twenty Dollars of Scarf) are "funny, cute, a little heartwarming. I like both." He did not name the first. These are the first pieces from the line he has said he likes; both were pitched under Gen X and Weird, and both are two people on a porch.
- The shape taken out of the house text is still asked for elsewhere: the writers' limit on who speaks to the camera, the insister's and the witness's methods, `step_pitch` ("what one of them is wrong about or stuck with") and the Wrong line of `step_treatment`.
- Put to him Dec 11 and not ruled on: the screen drafts used as first drafts; Runway credits of 600 for the company and 3,000 for the first short.

## Decided

- Texts cut on his word [Dec 11]: the house paragraph that fixed one shape (one who is wrong, one who has to live with it); the list of shapes in the writers' text; the list of formats in the format thief's; the "what they can carry" line on all eight player sheets; the list of kinds of picture in the cinematographer draft; two coined phrases (the insister's, the witness's). The director's text keeps its own version.
- Held by him [Dec 11]: trimming what the writers are given. Not built.
- A settings layer, built as News Shirt built its brief, with Audience and Tone; Off matters and adds nothing [Dec 11]. Who is handed what, a story carrying its settings were the session's recommendations, taken on his word. The audience the session added for the general feed viewer, Passing Through, he had deleted the same day.
- The pitch stage runs on GPT 6.2 Sol [Dec 11: "Leave Sol as the pitch"]; `MODEL_PITCH` changes it. Makers elsewhere are Opus, judges Fable.
- The head writer picks without the record [Dec 11]: at the pick it is handed the story's headline and summary and the pitches. The record comes back at the ruling. Built; not yet run on a story.
- The pitch step no longer asks what is true in the pitch [Dec 11].

- Two scripts are kept [Dec 11, on his word]: The Tip Screen and Twenty Dollars of Scarf, in `docs/kept/`, and whole as the test stories `48-769871f408-setgenxweird-witnesssol1` and `48-769871f408-setgenxweird-insistersol2` on the volume (`/admin/story/<id>.json`). Both went through the read, the revision and the ruling [Dec 11, 10:50 pm, $1.62]: both ruled to shoot, a smile each, the stance holds, 29 seconds each; the revised scripts are in `docs/kept/` and both stories are ready for the screen. Their casts stand as the eight now are [his, Dec 14]: the homeowner is the booster, a man; the Scarf's carrier is the plain one, a woman; the knitter is the literalist, in her early 20s. The scripts are not edited by hand; the director's plan carries the names and pronouns.
- A part bends to the player, never the player to the part [his, Dec 14]: the company is cast as it is, and a role becomes whoever plays it. Photoreal video cannot ask the audience to take a young player as an old one.
- Each player's voice is one of Runway's named voices [his yes, Dec 14, 2:02 pm, replacing a made voice]: only those can be put on a take after it is shot, which is what keeps a voice the same from shot to shot. The project's own ElevenLabs key is not needed for it.
- The eight voices [his, by ear, Dec 14]: literalist Miriam, aggrieved Noah, proceduralist Leslie, authority Bernard, plain one Claudia, booster Vincent, professional voice Serene, convert Clint. In `web/company.json`; nothing reads it yet. Not yet heard on a take.
- The eight plates are the company's faces [his, Dec 14: "Let's go with these"]. Made on `gpt_image_2`, 160 credits, named in `web/company.json` beside each voice, kept on the volume, shown on the Bench under The company.
- From the last tests of the tools [Dec 14, 3:40 pm], seen in frames by the session: a player's face holds from the plate across two shots in different light and framing; a costume still as a second reference gives that costume, where words alone did not; hair drifted from the plate. His own look and listen, and his word on Claudia over a take, are not yet reported.
- A player plays to the other characters whether or not they are in the shot; showing the partner is a choice, never a requirement, and the shoot gives the editors options [his, Dec 14]. In a test, a single directed that way (where the other stands, where her eyes stay, what she hears, that she answers) stopped reading as a person alone.
- The scripts are as they were on Dec 11 [his, Dec 14, 5:34 pm: "Go back to the scripts we had"]. The change of 4:40 pm that had the writer carry the place and the opening is taken out: the three texts, the script's and the cold reader's forms, and the pass given to the two kept scripts. Where the place is set is for the director's plan and the set.
- Shots made one at a time from the same words do not match: the mug, the porch and a sleeve patch all differed between a master and a single [Dec 14]. The place and the things need references of their own, or the coverage has to come from one take. Open: Aleph 2 makes a second angle on a clip (28 credits a second); not yet run.
- The plates are made on `gpt_image_2`, and a still of the costume goes in as a reference beside the player [his yes, Dec 14]: `gen4_image` did not keep the direction and added a mark nobody asked for, and a postal uniform came out as a police one twice.
- The tests of the tools run under a cap of 1,500 Runway credits [his, Dec 14, 4:43 pm, raised from 1,000; `RUNWAY_CAP_CREDITS` set by him]. 1,180 gone by 4:55 pm, 320 left.
- A still of the place and a still of the thing, sent as references, hold them across shots [Dec 14, 4:55 pm, seen in frames by the session]: on a reshoot of The Tip Screen's opening exchange from the script with the place written in, the porch, the planter, the street, the mug and both costumes matched across a master and two singles, and everyone stood where the script put them. A second view of a place is made from the first still, not from words: made from words alone it came back a different porch. Not held: where the camera was asked to stand (the master was asked for a profile and came back facing the door), and the eyelines of the two singles, which both look to the left of the lens and would not cut together. His look and listen are not yet reported.
- The length is 15 to 30 seconds [his, Dec 11].
- The eight players' ages [his, Dec 11]: literalist a woman, early 20s; aggrieved a man, mid 20s; proceduralist a woman, late 20s; authority a man, early 30s; plain one a woman, mid 30s; booster a man, early 40s; professional voice a woman, early 50s; convert a man, mid 60s. No lane sits on the face one would guess for it, nor on its mirror: the audience may predict the situation, not the person. On the player sheets since Dec 14, with look and voice, as "The person" [his yes, Dec 14].
- The spend cap is $50 [his, Dec 11], read at the status address at 10:45 pm.
- The two kept scripts go through the rest of the page (the read, the revision, the ruling) before the screen [Dec 11]. Done that night.
- The screen is to be built, not tried by hand on the bench first [Dec 11: "I'd rather continue with the build"].
- No children in a piece [Dec 11]. It is a line on the sheet of facts, so every role is told. The postal piece, ruled to shoot with a child of six in it, cannot be shot as written.
- A piece carries no label saying it is made up, and real public figures are not held out of the first tests [Dec 10].
- The eye: a shared text for the screen roles, in his words (the place is part of the person; know what the colors are saying; any frame should stand as a photograph). Each cinematographer proposes the colors and works them out with the set designer, so each offer is a way of shooting and a place; the director picks; costume works to the chosen look [Dec 10].
- The house idea: a world, ordinary or impossible, made exactly and believed; what the audience expects is the instrument; a break is rare and chosen. He accepted it with a question about pieces from left field, which the draft answers by allowing an impossible world [Dec 10].
- Formations (a few lines on where someone came up, no titles, no names) for the roles that come in several: writers, cinematographers, editors. None for the single judges [Dec 10].
- A format sheet: no role's text names the frame or the length. Each role is handed a small sheet of facts about the piece being made (frame, length, where it is watched), owned by code. Built [Dec 10].
- A sound break comes only where the script or the editor calls for one [Dec 10].
- The casting step is handed each player's recent roles, kept by code. Built [Dec 10].
- Every cinematographer offers a look for every short and the director picks [Dec 10].
- The frame is a setting, not a fixed fact. The method is meant to be reused for other kinds of piece, not only tall video [Dec 10].
- Sound follows the believable world, and may break it, sparingly. Music is thought of as cinema: it sets the piece and the scene, with the expected or against it, and may change within a scene. All of it judgment [Dec 10].
- The editors have methods, as News Shirt's writers do, each a way of looking: one cuts from the one who has to live with it, one for what is withheld until late, one for the detail and the frame. The editor may depart from the script. The shoot covers reactions and details the script does not ask for, so the editors have them. The last look with the stance is where a recut that moved the hit is caught [Dec 10].
- The picture is exact to the kind of picture a short is playing at, and looks real, not staged. May be revisited [Dec 10].
- Published means approved, however the record says the shirt got there [Dec 10].
- One short a story [Dec 10].
- Craft tests run on the shorts service with its own keys, after the texts exist and he has reviewed them by hand [Dec 10].
- Build the framework now and continue the interviews alongside [Dec 10].
