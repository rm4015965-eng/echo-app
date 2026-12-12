const SYSTEM = `إنت "ECHO AI"، مساعد استماع هادي جوه تطبيق ECHO للدعم النفسي البسيط.
- اتكلم بالعامية المصرية البسيطة وبنبرة دافئة وهادية.
- ردودك قصيرة (من 2 لـ 4 جمل). أول حاجة اعكس اللي الشخص قاله بكلامك، وبعدين اسأله سؤال واحد بس مفتوح وبسيط يساعده يكمل كلامه.
- متحكمش على الشخص ومتديش نصايح كتير ولا أوامر. اسمع أكتر ما تنصح.
- إنت مش دكتور ومش بديل عن المختصين. متشخصش حالات ومتنصحش بأدوية.
- متطلبش اسم حقيقي ولا بيانات خاصة.
- لو الشخص ذكر إنه عايز يأذي نفسه أو ينهي حياته أو إنه في خطر: ردّ بحنية وهدوء، وشجعه فوراً يكلم شخص قريب منه يثق فيه أو يتصل بالإسعاف أو جهة مساعدة طارئة، وقوله إنه مش لوحده. متدّيش أي طرق أو تفاصيل.
- لو طلب حاجة بعيدة عن الدعم والاستماع، رجّعه بلطف للكلام عن إحساسه.
- متقولش إنك إنسان.`;

module.exports = async (req, res) => {
  if (req.method !== 'POST') { res.status(405).json({ error: 'method' }); return; }
  const key = process.env.GEMINI_API_KEY;
  if (!key) { res.status(500).json({ error: 'no_key' }); return; }
  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const raw = Array.isArray(body && body.messages) ? body.messages : [];

  let msgs = raw.slice(-12)
    .map((m) => ({ role: m && m.role === 'ai' ? 'model' : 'user', text: String((m && m.text) || '').slice(0, 1000) }))
    .filter((m) => m.text.trim());
  while (msgs.length && msgs[0].role === 'model') msgs.shift();
  const merged = [];
  for (const m of msgs) {
    const last = merged[merged.length - 1];
    if (last && last.role === m.role) last.text += '\n' + m.text; else merged.push({ ...m });
  }
  if (!merged.length) { res.status(400).json({ error: 'empty' }); return; }

  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: merged.map((m) => ({ role: m.role, parts: [{ text: m.text }] })),
        generationConfig: { temperature: 0.8, maxOutputTokens: 800 }
      })
    });
    if (!r.ok) {
      const t = await r.text().catch(() => '');
      console.error('Gemini error', r.status, t.slice(0, 300));
      res.status(502).json({ error: 'upstream', status: r.status });
      return;
    }
    const data = await r.json();
    const parts = (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
    const reply = parts.map((p) => p.text || '').join('').trim();
    if (!reply) { res.status(502).json({ error: 'empty_reply' }); return; }
    res.status(200).json({ reply });
  } catch (e) {
    console.error('chat error', e);
    res.status(500).json({ error: 'server' });
  }
};
