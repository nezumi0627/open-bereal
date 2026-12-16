import { BeRealClient } from "./src/index.js";
const client = new BeRealClient({ timezone: "Asia/Tokyo" });
const phone = process.env.TEST_PHONE ?? "";
if (!phone) { console.error("TEST_PHONE missing"); process.exit(1); }
try {
  const res = await client.auth.dataExchange(phone);
  console.log("OK dataExchange length=", res.dataExchange?.length, "prefix=", res.dataExchange?.slice(0, 60));
} catch (e) {
  console.error("FAIL", e instanceof Error ? e.message : e);
  process.exit(1);
}
