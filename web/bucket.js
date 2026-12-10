// The bucket, where video will live. Railway's buckets take the standard S3 client. Nothing writes here yet:
// this is the way in, and a check that it can be reached.
function makeBucket({ cfg }) {
  const b = cfg.bucket;
  const set = () => !!(b.name && b.endpoint && b.accessKeyId && b.secretAccessKey);
  let client = null, sdk = null;
  async function open() {
    if (!set()) throw new Error("The bucket's variables are not all set.");
    if (!client) { sdk = require("@aws-sdk/client-s3"); client = new sdk.S3Client({ endpoint: b.endpoint, region: b.region || "auto", credentials: { accessKeyId: b.accessKeyId, secretAccessKey: b.secretAccessKey } }); }
    return client;
  }
  async function put(key, body, type) { const c = await open(); await c.send(new sdk.PutObjectCommand({ Bucket: b.name, Key: key, Body: body, ContentType: type })); return key; }
  // One small listing, to learn whether the bucket answers.
  async function check() {
    if (!set()) return { set: false, reached: false, why: "The bucket's variables are not all set." };
    try { const c = await open(); const r = await c.send(new sdk.ListObjectsV2Command({ Bucket: b.name, MaxKeys: 1 })); return { set: true, reached: true, empty: !(r.Contents || []).length, why: "" }; }
    catch (e) { return { set: true, reached: false, why: String(e.message || e).slice(0, 200) }; }
  }
  return { set, put, check };
}

module.exports = { makeBucket };
