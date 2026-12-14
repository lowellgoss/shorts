// What the service is told from outside. Names only here; no value is ever printed.
const path = require("path");

function config(env = process.env) {
  return {
    port: Number(env.PORT) || 8080,
    // Railway names the attached volume's mount path itself. Without it (a laptop, a test) state goes to ./data,
    // which a deploy would wipe.
    dataDir: env.RAILWAY_VOLUME_MOUNT_PATH || env.DATA_DIR || path.join(__dirname, "..", "data"),
    onVolume: !!env.RAILWAY_VOLUME_MOUNT_PATH,
    promptsDir: env.PROMPTS_DIR || path.join(__dirname, "..", "prompts"),
    anthropic: env.ANTHROPIC_API_KEY || "",
    // Other makers of models, for the writers' wider funnel (Dec 11, 2026). Either name is read for Google's.
    openai: env.OPENAI_API_KEY || "",
    gemini: env.GEMINI_API_KEY || env.GOOGLE_API_KEY || env.GOOGLE_GENERATIVE_AI_API_KEY || "",
    // The picture and sound services. Read for the screen, and for the check of what each account has left.
    runway: env.RUNWAY_API_KEY || "", elevenlabs: env.ELEVENLABS_API_KEY || "",
    // Credits the line may spend at Runway in all (a credit is one cent). 1,000 is his cap for the tests of the
    // tools (Lowell, Dec 14, 2026); RUNWAY_CAP_CREDITS changes it.
    capCredits: env.RUNWAY_CAP_CREDITS === undefined || env.RUNWAY_CAP_CREDITS === "" ? 1000 : Number(env.RUNWAY_CAP_CREDITS) || 0,
    recordsKey: env.RECORDS_KEY || "",
    newsShirt: (env.NEWS_SHIRT_ORIGIN || "https://www.smalltalk.pics").replace(/\/+$/, ""),
    adminKey: env.ADMIN_KEY || "",
    // Dollars the line may spend on models in all. Not set means nothing may be spent.
    capUsd: Number(env.SPEND_CAP_USD) || 0,
    // Makers on the model that does volume, judges on the one that rules, as in News Shirt.
    // The pitch is written on its own model (Lowell, Dec 11, 2026: "Leave Sol as the pitch").
    models: { maker: env.MODEL_MAKER || "claude-opus-5-5", judge: env.MODEL_JUDGE || "claude-fable-5-2", pitch: env.MODEL_PITCH || "gpt-6.2-sol" },
    bucket: {
      name: env.BUCKET_NAME || "", endpoint: env.BUCKET_ENDPOINT || "", region: env.BUCKET_REGION || "auto",
      accessKeyId: env.BUCKET_ACCESS_KEY_ID || "", secretAccessKey: env.BUCKET_SECRET_ACCESS_KEY || "",
    },
  };
}

// The variables the line needs. The status address says which are set, by name, and never shows a value.
const VARIABLES = [
  "ANTHROPIC_API_KEY", "RUNWAY_API_KEY", "ELEVENLABS_API_KEY", "RECORDS_KEY",
  "BUCKET_NAME", "BUCKET_ENDPOINT", "BUCKET_REGION", "BUCKET_ACCESS_KEY_ID", "BUCKET_SECRET_ACCESS_KEY",
  "ADMIN_KEY", "SPEND_CAP_USD",
];
// Not needed by the line as it stands; the status address says which of these are set, by name.
const OTHER_VARIABLES = ["OPENAI_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY"];
const VOLUME_VARIABLE = "RAILWAY_VOLUME_MOUNT_PATH";

module.exports = { config, VARIABLES, OTHER_VARIABLES, VOLUME_VARIABLE };
