// Lấy phụ đề tiếng Anh của video YouTube. Dùng: /.netlify/functions/transcript?id=VIDEO_ID
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json" } });
const dec = (t) => t.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/\s+/g, " ").trim();
const ts = (s) => { s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(x).padStart(2, "0"); };

export default async (req) => {
  const id = new URL(req.url).searchParams.get("id") || "";
  if (!/^[\w-]{11}$/.test(id)) return json({ error: "ID video không hợp lệ" }, 400);
  try {
    const page = await (await fetch("https://www.youtube.com/watch?v=" + id, { headers: { "user-agent": UA, "accept-language": "en-US,en;q=0.9" } })).text();
    const key = (page.match(/"INNERTUBE_API_KEY":"([^"]+)"/) || [])[1];
    if (!key) return json({ error: "YouTube không trả về dữ liệu video (có thể đang chặn máy chủ)" }, 502);
    const pr = await fetch("https://www.youtube.com/youtubei/v1/player?key=" + key, {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": "com.google.android.youtube/20.10.38 (Linux; U; Android 14)" },
      body: JSON.stringify({ context: { client: { clientName: "ANDROID", clientVersion: "20.10.38", hl: "en" } }, videoId: id }),
    });
    const tracks = (await pr.json())?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
    const en = tracks.filter((t) => (t.languageCode || "").startsWith("en"));
    const tr = en.find((t) => t.kind !== "asr") || en[0];
    if (!tr) return json({ error: "Video này không có phụ đề tiếng Anh. Hãy dán script thủ công." }, 404);
    const xml = await (await fetch(tr.baseUrl, { headers: { "user-agent": UA } })).text();
    const segs = [];
    for (const m of xml.matchAll(/<text start="([\d.]+)"[^>]*>([\s\S]*?)<\/text>/g)) segs.push([+m[1], dec(m[2])]);
    if (!segs.length) for (const m of xml.matchAll(/<p t="(\d+)"[^>]*>([\s\S]*?)<\/p>/g)) segs.push([+m[1] / 1000, dec(m[2])]);
    if (!segs.length) return json({ error: "Không đọc được nội dung phụ đề" }, 502);
    const lines = []; let cur = null;
    for (const [t, txt] of segs) {
      if (!txt) continue;
      if (!cur) cur = { t, s: txt }; else cur.s += " " + txt;
      if (/[.?!]["”]?$/.test(cur.s) || cur.s.length > 90) { lines.push(ts(cur.t) + " " + cur.s); cur = null; }
    }
    if (cur) lines.push(ts(cur.t) + " " + cur.s);
    return json({ lines: lines.join("\n"), auto: tr.kind === "asr" });
  } catch (e) {
    return json({ error: "Lỗi khi lấy phụ đề: " + e.message }, 500);
  }
};
