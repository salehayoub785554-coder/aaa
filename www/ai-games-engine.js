(function (window) {
  // Secure server-side AI proxy (keeps GROQ_API_KEY secret on Supabase Edge Function ai-judge)
  const AI_PROXY_URL = 'https://fgpufbrdtweghywootsg.supabase.co/functions/v1/ai-judge';
  const STORAGE_KEY = 'eld5la2_gemini_api_key';
  const MODEL_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent';

  let cachedApiKey = localStorage.getItem(STORAGE_KEY) || '';
  async function loadApiKeyFromFirebase() { return cachedApiKey; }

  function parseJsonLoose(raw) {
    if (!raw || typeof raw !== 'string') return null;
    try {
      const clean = raw.replace(/```json|```/g, '').trim();
      const first = clean.indexOf('{');
      const last = clean.lastIndexOf('}');
      if (first !== -1 && last > first) return JSON.parse(clean.slice(first, last + 1));
      return JSON.parse(clean);
    } catch (e) {
      return null;
    }
  }

  async function callAI(prompt, timeoutMs = 8000, temperature = 0.6) {
    if (!navigator.onLine) return null;

    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(AI_PROXY_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({ prompt, temperature })
      });
      if (res.ok) {
        const data = await res.json();
        if (data && typeof data.text === 'string' && data.text.trim()) {
          return data.text;
        }
      }
    } catch (e) {
      // Fallback below
    } finally {
      clearTimeout(t);
    }

    if (!cachedApiKey) return null;
    const c2 = new AbortController();
    const t2 = setTimeout(() => c2.abort(), timeoutMs);
    try {
      const res2 = await fetch(`${MODEL_URL}?key=${encodeURIComponent(cachedApiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: c2.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature }
        })
      });
      if (!res2.ok) return null;
      const d2 = await res2.json();
      return d2?.candidates?.[0]?.content?.parts?.[0]?.text || null;
    } catch (e) {
      return null;
    } finally {
      clearTimeout(t2);
    }
  }

  function pickOffline(type) {
    const enc = window.OFFLINE_ENCYCLOPEDIA;
    if (enc) {
      if (type === 'truth' && enc.truths?.length) return enc.truths[Math.floor(Math.random() * enc.truths.length)];
      if (type === 'dare' && enc.dares?.length) return enc.dares[Math.floor(Math.random() * enc.dares.length)];
      if (type === 'wyr' && enc.wyr?.length) return enc.wyr[Math.floor(Math.random() * enc.wyr.length)];
      if (type === 'trivia' && enc.quizQuestions?.length) {
        const q = enc.quizQuestions[Math.floor(Math.random() * enc.quizQuestions.length)];
        const opts = [q[1], ...q[2]].sort(() => Math.random() - 0.5);
        return { q: q[0], options: opts, answer: q[1] };
      }
    }
    return type === 'trivia'
      ? { q: 'ما هي عاصمة مصر؟', options: ['الإسكندرية', 'القاهرة', 'الجيزة', 'أسوان'], answer: 'القاهرة' }
      : 'إيه أكتر موقف محرج حصلك قدام صحابك؟';
  }

  const AIGamesEngine = {
    setApiKey(key) {
      cachedApiKey = (key || '').trim();
      if (cachedApiKey) localStorage.setItem(STORAGE_KEY, cachedApiKey);
      else localStorage.removeItem(STORAGE_KEY);
    },

    getApiKey: loadApiKeyFromFirebase,

    isOnlineReady() {
      return Boolean(navigator.onLine);
    },
    proxyUrl: AI_PROXY_URL,

    // 1. AUTOBEES COMPLETE — Strictly grades ALL 6 categories (including جماد / thing!)
    async judgeBusComplete(letter, answers, useAI = true) {
      const catNames = { boy: 'ولد', girl: 'بنت', animal: 'حيوان', plant: 'نبات', thing: 'جماد', country: 'بلاد' };
      const keyAliases = {
        boy: ['boy', 'ولد', 'إنسان', 'انسان'],
        girl: ['girl', 'بنت'],
        animal: ['animal', 'حيوان'],
        plant: ['plant', 'نبات'],
        thing: ['thing', 'جماد', 'object', 'inanimate', 'شيء', 'شئ'],
        country: ['country', 'بلاد', 'بلد', 'دولة']
      };
      const cleanAnswers = {};
      const mapped = {};
      for (const k of Object.keys(catNames)) {
        const val = String((answers && answers[k]) || '').trim();
        cleanAnswers[k] = val;
        mapped[k] = val;
      }

      let offlineFallback = null;
      const getOffline = () => {
        if (!offlineFallback) {
          if (window.OFFLINE_ENCYCLOPEDIA && typeof window.OFFLINE_ENCYCLOPEDIA.judgeAutobeesAll === 'function') {
            offlineFallback = window.OFFLINE_ENCYCLOPEDIA.judgeAutobeesAll(letter, cleanAnswers);
          } else {
            offlineFallback = { results: {}, totalScore: 0 };
          }
        }
        return offlineFallback;
      };

      if (useAI && navigator.onLine) {
        const prompt = `أنت حكم صارم ودقيق في لعبة "أوتوبيس كومبليت" المصرية.
الحرف المطلوب: "${letter}"
إجابات اللاعب (بالمفاتيح الإنجليزية الـ6):
${JSON.stringify(mapped)}

القواعد الصارمة:
1. قيّم كل مفتاح من المفاتيح الـ6 بدون استثناء: boy (ولد)، girl (بنت)، animal (حيوان)، plant (نبات)، thing (جماد)، country (بلاد).
2. كل كلمة لازم تبدأ بالحرف "${letter}" (مع مراعاة أ/إ/آ/ا و الـ التعريف).
3. "thing" (جماد) يعني أي شيء غير حي ملموس أو أداة مثل: قلم، باب، شباك، تليفون، كرسي، سيارة، مفتاح، كتاب، طرابيزة، مراية، شاحن، طبق، كوب، إلخ.
4. لو الكلمة فارغة = valid:false, score:0, reason:"فاضي".
5. أعط 10 نقاط لكل إجابة صحيحة و 0 لأي إجابة خطأ.
أرجع JSON فقط بهذا الشكل بالظبط بدون أي شرح:
{
  "results": {
    "boy": {"valid": true, "score": 10, "reason": "صحيحة"},
    "girl": {"valid": false, "score": 0, "reason": "فاضي"},
    "animal": {"valid": true, "score": 10, "reason": "صحيحة"},
    "plant": {"valid": true, "score": 10, "reason": "صحيحة"},
    "thing": {"valid": true, "score": 10, "reason": "جماد صحيح"},
    "country": {"valid": true, "score": 10, "reason": "صحيحة"}
  },
  "totalScore": 50
}`;
        const raw = await callAI(prompt, 8500, 0.2);
        const parsed = parseJsonLoose(raw);
        if (parsed && parsed.results && typeof parsed.results === 'object') {
          const finalResults = {};
          let sum = 0;
          for (const k of Object.keys(catNames)) {
            const val = cleanAnswers[k];
            if (!val) {
              finalResults[k] = { valid: false, score: 0, reason: 'فاضي' };
              continue;
            }
            let r = null;
            for (const alias of keyAliases[k]) {
              if (parsed.results[alias] && typeof parsed.results[alias] === 'object') {
                r = parsed.results[alias];
                break;
              }
            }
            // If AI omitted any category (like 'thing'), fill from offline dictionary so nothing is ever skipped!
            if (!r) {
              const off = getOffline();
              r = (off.results && off.results[k]) || { valid: false, score: 0, reason: 'لم يتم التحقق' };
            }
            const isValid = Boolean(r.valid || Number(r.score) > 0);
            const sc = isValid ? 10 : 0;
            finalResults[k] = { valid: isValid, score: sc, reason: String(r.reason || (isValid ? 'صحيحة' : 'خطأ')) };
            sum += sc;
          }
          return { results: finalResults, totalScore: sum, source: 'ai' };
        }
      }

      const off = getOffline();
      off.source = 'offline_encyclopedia';
      return off;
    },

    // 2. FAMILY FEUD (إجابات الجمهور) — Grade answer + Generate fresh round
    async judgeFeudAnswer(question, userAnswer, optionsList) {
      const clean = String(userAnswer || '').trim();
      if (!clean || !Array.isArray(optionsList) || !optionsList.length) return { matchedIndex: -1, source: 'none' };
      if (!navigator.onLine) return { matchedIndex: -1, source: 'offline' };
      const numbered = optionsList.map((o, i) => `${i}: "${o.text}"${o.revealed ? ' (مكشوفة)' : ''}`).join('\n');
      const prompt = `أنت حكم ذكي في لعبة "إجابة الجمهور" (Family Feud) باللهجة المصرية.
السؤال: "${question}"
إجابة اللاعب: "${clean}"
الإجابات المتاحة (اختر فقط من غير المكشوفة):
${numbered}

إذا كانت إجابة اللاعب تطابق معنى إحدى الإجابات غير المكشوفة (حتى لو بمرادف مصري أو صياغة أخرى)، أرجع رقمها.
أرجع JSON فقط:
{"matchedIndex": -1, "reason": "سبب قصير"}`;
      const raw = await callAI(prompt, 6000, 0.2);
      const parsed = parseJsonLoose(raw);
      if (parsed) {
        const idx = Number(parsed.matchedIndex);
        if (Number.isInteger(idx) && idx >= 0 && idx < optionsList.length && !optionsList[idx].revealed) {
          return { matchedIndex: idx, reason: parsed.reason || 'مطابقة بالذكاء الاصطناعي', source: 'ai' };
        }
        if (parsed.matchedIndex === -1) {
          return { matchedIndex: -1, reason: parsed.reason || 'غير مطابقة', source: 'ai' };
        }
      }
      return { matchedIndex: -1, source: 'offline' };
    },

    async generateFeudRound() {
      const prompt = `أنشئ سؤالاً واحداً جديداً وممتعاً للعبة "إجابة الجمهور" (Family Feud) باللهجة المصرية مع أشهر 5 إجابات ومجموع نقاطها حوالي 100.
أرجع JSON فقط بهذا الشكل:
{"q": "السؤال؟", "a": [["إجابة 1", 35], ["إجابة 2", 25], ["إجابة 3", 18], ["إجابة 4", 12], ["إجابة 5", 10]]}`;
      const raw = await callAI(prompt, 7500, 0.85);
      const parsed = parseJsonLoose(raw);
      if (parsed && parsed.q && Array.isArray(parsed.a) && parsed.a.length >= 4) {
        const cleanA = parsed.a.slice(0, 6).map(x => [String(x[0] || '').trim(), Math.max(5, Number(x[1]) || 10)]).filter(x => x[0]);
        if (cleanA.length >= 4) return { q: String(parsed.q).trim(), a: cleanA, source: 'ai' };
      }
      return null;
    },

    // 3. SPY (الجاسوس) — Generate fresh Egyptian secret word/place
    async generateSpyItem() {
      const cats = ['مكان في مصر', 'أكلة مصرية أو شعبية', 'مهنة مشهورة', 'حيوان أو كائن', 'وسيلة مواصلات أو مكان ترفيه'];
      const cat = cats[Math.floor(Math.random() * cats.length)];
      const prompt = `اعطني كلمة سرية واحدة جديدة وممتعة للعبة "الجاسوس" باللهجة المصرية من فئة: "${cat}".
أرجع JSON فقط:
{"item": "الاسم مع إيموجي واحد", "category": "${cat}"}`;
      const raw = await callAI(prompt, 6000, 0.9);
      const parsed = parseJsonLoose(raw);
      if (parsed && parsed.item) {
        return { text: String(parsed.item).trim(), category: String(parsed.category || cat), source: 'ai' };
      }
      return null;
    },

    // 4. TABOO (كلمة السر) — Generate target card + 5 forbidden words
    async generateTabooCard() {
      const prompt = `أنشئ بطاقة واحدة جديدة ومبتكرة للعبة "كلمة السر" (Taboo) باللهجة المصرية.
أرجع JSON فقط بهذا الشكل:
{"w": "الكلمة المطلوب شرحها", "f": ["ممنوع1", "ممنوع2", "ممنوع3", "ممنوع4", "ممنوع5"]}`;
      const raw = await callAI(prompt, 6500, 0.9);
      const parsed = parseJsonLoose(raw);
      if (parsed && parsed.w && Array.isArray(parsed.f) && parsed.f.length >= 5) {
        return { w: String(parsed.w).trim(), f: parsed.f.slice(0, 5).map(x => String(x).trim()), source: 'ai' };
      }
      return null;
    },

    // 5. EMOJI QUIZ (أعلام وأفلام) — Generate fresh movie/flag emoji puzzle
    async generateEmojiQuiz(deckType = 'mixed') {
      const pickMovies = deckType === 'movies' || (deckType === 'mixed' && Math.random() < 0.65);
      const prompt = pickMovies
        ? `أنشئ لغز واحد جديد لفيلم مصري مشهور ممثَّل بـ 3 إيموجي مع 4 خيارات.
أرجع JSON فقط:
{"q": "🎬😂🔥", "a": "اسم الفيلم الصحيح", "o": ["اسم الفيلم الصحيح", "فيلم2", "فيلم3", "فيلم4"]}`
        : `أنشئ سؤال علم دولة واحد (إيموجي علم حقيقي لدولة واحدة) مع 4 خيارات عربية.
أرجع JSON فقط:
{"q": "🇪🇸", "a": "إسبانيا", "o": ["إسبانيا", "البرتغال", "المكسيك", "إيطاليا"]}`;
      const raw = await callAI(prompt, 6500, 0.85);
      const parsed = parseJsonLoose(raw);
      if (parsed && parsed.q && parsed.a && Array.isArray(parsed.o) && parsed.o.length === 4) {
        return { q: String(parsed.q).trim(), a: String(parsed.a).trim(), o: parsed.o.map(x => String(x).trim()), source: 'ai' };
      }
      return null;
    },

    // 6. FREE-TEXT AI GRADER (works for Emoji Quiz / Quiz War typed answers too)
    async judgeFreeAnswer(question, expectedAnswer, userAnswer) {
      const clean = String(userAnswer || '').trim();
      if (!clean) return { correct: false, reason: 'فاضي', source: 'local' };
      if (navigator.onLine) {
        const prompt = `أنت حكم ألعاب ذكي.
السؤال: "${question}"
الإجابة النموذجية: "${expectedAnswer}"
إجابة اللاعب: "${clean}"
هل إجابة اللاعب صحيحة (مع السماح باختلافات إملائية بسيطة أو نفس المعنى باللهجة المصرية)؟
أرجع JSON فقط:
{"correct": true, "reason": "سبب قصير"}`;
        const raw = await callAI(prompt, 5500, 0.2);
        const parsed = parseJsonLoose(raw);
        if (parsed && typeof parsed.correct === 'boolean') {
          return { correct: parsed.correct, reason: String(parsed.reason || ''), source: 'ai' };
        }
      }
      const norm = s => String(s || '').toLowerCase().replace(/[\sالـأإآةى]/g, '').trim();
      return { correct: norm(clean) === norm(expectedAnswer), reason: 'تصحيح محلي', source: 'offline' };
    },

    // 7. TRUTH/DARE/WYR & QUIZ WAR (حرب المعرفة + صراحة أو تحدي)
    async generateQuestion(type = 'trivia', topic = 'معلومات عامة متنوعة') {
      if (navigator.onLine) {
        if (type === 'truth' || type === 'dare' || type === 'wyr') {
          const label = type === 'truth' ? 'صراحة' : (type === 'dare' ? 'تحدي' : 'لو خيروك');
          const prompt = `اعطني سؤال "${label}" واحد جديد وممتع ومناسب للشباب باللهجة المصرية، في سطر واحد فقط بدون مقدمات أو ترقيم.`;
          const text = await callAI(prompt, 6000, 0.9);
          if (text && text.trim().length > 5) return { text: text.replace(/^["']|["']$/g, '').trim(), source: 'ai' };
        } else {
          const prompt = `اعطني سؤال معلومات عامة واحد جديد وممتع من مستوى متوسط/صعب عن "${topic}" باللغة العربية.
أرجع JSON فقط بهذا الشكل:
{"q": "السؤال", "options": ["خيار1", "خيار2", "خيار3", "خيار4"], "answer": "الإجابة الصحيحة"}`;
          const raw = await callAI(prompt, 6500, 0.8);
          const parsed = parseJsonLoose(raw);
          if (parsed && parsed.q && Array.isArray(parsed.options) && parsed.options.length >= 4 && parsed.answer) {
            parsed.source = 'ai';
            return parsed;
          }
        }
      }
      const off = pickOffline(type);
      return (type === 'trivia') ? { ...off, source: 'offline' } : { text: off, source: 'offline' };
    }
  };

  window.AIGamesEngine = AIGamesEngine;
  loadApiKeyFromFirebase();
})(window);
