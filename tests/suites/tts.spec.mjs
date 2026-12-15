import { suite } from "../lib/harness.mjs";
import { startEnv } from "../lib/browser.mjs";
import {
  DEFAULT_QWEN_TTS_MODEL,
  DEFAULT_QWEN_TTS_VOICE,
  DEFAULT_QWEN_TTS_PRESET,
  QWEN_TTS_PRESETS,
  normalizeCustomTtsPresets,
  normalizeQwenVoice,
  supportsQwenInstruction,
  qwenAudioCacheKey,
  classifySpeechScope,
  buildQwenTtsInstruction,
  buildRegenerateTtsCandidates,
  qwenTtsEndpoint
} from "../../js/features/tts.js";

const TINY_WAV_B64 = "UklGRsQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YaAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

suite("tts · qwen-audio-3.1-tts-flash presets, accents & pronunciation guard", { timeout: 45_000 }, (s) => {
  s.beforeAll(async (state) => {
    state.env = await startEnv();
    state.env.server.mock.setFallback("word", { fixture: "word-min" });
    state.env.server.mock.setFallback("chunk", { fixture: "chunk-takeoff" });
    state.env.server.mock.setFallback("tts", {
      rawJson: { output: { audio: { data: TINY_WAV_B64 } } }
    });
  });

  s.beforeEach((state) => {
    state.env.server.mock.reset();
  });

  s.test("defaults to qwen-audio-3.1-tts-flash + Cindy_v3.1 and enforces word/chunk pronunciation accuracy across all scene presets", async (_state, t) => {
    t.expect(DEFAULT_QWEN_TTS_MODEL).toBe("qwen-audio-3.1-tts-flash");
    t.expect(DEFAULT_QWEN_TTS_VOICE).toBe("Cindy_v3.1");
    t.expect(DEFAULT_QWEN_TTS_PRESET).toBe("cindy-companion");

    const usPresets = QWEN_TTS_PRESETS.filter((p) => p.accent === "us");
    const ukPresets = QWEN_TTS_PRESETS.filter((p) => p.accent === "uk");
    t.expect(usPresets.length).toBeGreaterThanOrEqual(5);
    t.expect(ukPresets.length).toBeGreaterThanOrEqual(4);
    t.expect(QWEN_TTS_PRESETS.every((p) => p.model === "qwen-audio-3.1-tts-flash" && p.instruction.length > 20)).toBe(true);

    t.expect(normalizeQwenVoice("Cindy")).toBe("Cindy_v3.1");
    t.expect(normalizeQwenVoice("emily")).toBe("Emily_v3.1");
    t.expect(normalizeQwenVoice("")).toBe("Cindy_v3.1");
    t.expect(normalizeQwenVoice("Cindy_v3.1", "qwen3-tts-instruct-flash")).toBe("Cherry");

    t.expect(qwenTtsEndpoint({ baseUrl: "https://cn-beijing.maas.qianwenaiapi.com/compatible-mode/v1" }, "qwen-audio-3.1-tts-flash"))
      .toBe("https://cn-beijing.maas.qianwenaiapi.com/api/v1/services/audio/tts/SpeechSynthesizer");
    t.expect(qwenTtsEndpoint({ baseUrl: "https://cn-beijing.maas.qianwenaiapi.com/compatible-mode/v1" }, "qwen3-tts-instruct-flash"))
      .toBe("https://cn-beijing.maas.qianwenaiapi.com/api/v1/services/aigc/multimodal-generation/generation");

    t.expect(classifySpeechScope("ephemeral")).toBe("word");
    t.expect(classifySpeechScope("take off")).toBe("chunk");
    t.expect(classifySpeechScope("in the nick of time")).toBe("chunk");
    t.expect(classifySpeechScope("The currency depreciated sharply against the dollar.")).toBe("sentence");
    t.expect(classifySpeechScope("你好世界")).toBe("zh");

    t.expect(supportsQwenInstruction("qwen-audio-3.1-tts-flash")).toBe(true);
    t.expect(supportsQwenInstruction("qwen3-tts-instruct-flash")).toBe(true);
    t.expect(supportsQwenInstruction("qwen3-tts-flash")).toBe(false);

    // Legacy non-instruct or uninstructed configs bind strictly to model+voice+text
    // so switching back hits existing talk.audio.v1 entries without a version bump.
    const legacyInstr = buildQwenTtsInstruction({
      instruction: "",
      text: "serendipity",
      voice: "longanhuan_v3.1",
      model: "qwen-audio-3.1-tts-plus"
    });
    t.expect(legacyInstr).toBe("");
    t.expect(qwenAudioCacheKey({
      model: "qwen-audio-3.1-tts-plus",
      voice: "longanhuan_v3.1",
      instruction: legacyInstr,
      text: "serendipity"
    })).toBe("qwen|qwen-audio-3.1-tts-plus|longanhuan_v3.1|serendipity|v4");

    t.expect(buildQwenTtsInstruction({
      instruction: "ignored on non-instruct model",
      text: "serendipity",
      voice: "Cherry",
      model: "qwen3-tts-flash"
    })).toBe("");
    t.expect(qwenAudioCacheKey({
      model: "qwen3-tts-flash",
      voice: "Cherry",
      instruction: "",
      text: "serendipity"
    })).toBe("qwen|qwen3-tts-flash|Cherry|serendipity|v4");

    const customList = normalizeCustomTtsPresets([
      { name: "睡前轻声", model: "qwen-audio-3.1-tts-flash", voice: "Cindy", instruction: "Soft calm tone" },
      { name: "BBC 精读", model: "qwen-audio-3.1-tts-flash", voice: "Eric", instruction: "Steady British delivery" }
    ]);
    t.expect(customList.length).toBe(2);
    t.expect(customList[0].voice).toBe("Cindy_v3.1");
    t.expect(customList[0].accent).toBe("us");
    t.expect(customList[1].voice).toBe("Eric_v3.1");
    t.expect(customList[1].accent).toBe("uk");

    for (const preset of QWEN_TTS_PRESETS) {
      const wordInstr = buildQwenTtsInstruction({
        instruction: preset.instruction,
        text: "ephemeral",
        voice: preset.voice
      });
      const chunkInstr = buildQwenTtsInstruction({
        instruction: preset.instruction,
        text: "take off",
        voice: preset.voice
      });
      const sentenceInstr = buildQwenTtsInstruction({
        instruction: preset.instruction,
        text: "The currency depreciated sharply against the dollar.",
        voice: preset.voice
      });

      t.expect(wordInstr).toContain("dictionary-grade accuracy");
      t.expect(chunkInstr).toContain("dictionary-grade accuracy");
      t.expect(sentenceInstr).toBe(preset.instruction);
      if (preset.accent === "uk") {
        t.expect(wordInstr).toContain("British English (Received Pronunciation)");
      } else if (preset.accent === "us") {
        t.expect(wordInstr).toContain("American English");
      }
    }

    // Regenerate candidate ladder always switches away from the active (model, voice)
    // and preserves US/UK accent preference on v3.1 alternates.
    const flashUsCands = buildRegenerateTtsCandidates({
      model: "qwen-audio-3.1-tts-flash",
      voice: "Cindy_v3.1",
      instruction: "Warm US"
    });
    t.expect(flashUsCands.length).toBeGreaterThanOrEqual(4);
    t.expect(flashUsCands[0].model).toBe("qwen-audio-3.1-tts-plus");
    t.expect(flashUsCands[0].voice).toBe("David_v3.1");
    t.expect(flashUsCands[1].model).toBe("qwen3-tts-instruct-flash");
    t.expect(flashUsCands.some((c) => c.model === "qwen-audio-3.1-tts-flash" && c.voice === "Cindy_v3.1")).toBe(false);

    const flashUkCands = buildRegenerateTtsCandidates({
      model: "qwen-audio-3.1-tts-flash",
      voice: "Emily_v3.1"
    });
    t.expect(flashUkCands[0].model).toBe("qwen-audio-3.1-tts-plus");
    t.expect(flashUkCands[0].voice).toBe("Eric_v3.1");

    const q3Cands = buildRegenerateTtsCandidates({
      model: "qwen3-tts-instruct-flash",
      voice: "Cherry"
    });
    t.expect(q3Cands[0].model).toBe("qwen-audio-3.1-tts-plus");
    t.expect(q3Cands[0].voice).toBe("Cindy_v3.1");
  });

  s.test("settings exposes multi-scene US/UK presets, persists selection, sends instruction on SpeechSynthesizer, and caches per preset", async (state, t) => {
    const page = await state.env.newPage({
      config: {
        activeProfileId: "qwen",
        profiles: [
          {
            id: "qwen",
            name: "Qwen",
            provider: "custom",
            protocol: "openai",
            baseUrl: `${state.env.server.origin}/__mock/v1`,
            model: "qwen3.7-flash",
            apiKey: "sk-qwen-tts-test"
          }
        ]
      }
    });

    await page.open("/");
    await page.waitForPage("home");
    await page.click('[data-action="settings"]');
    await page.waitForSelector(".settings-sheet");
    await page.click('[data-action="settings-tab"][data-tab="reading"]');
    await page.click('[data-action="tts-engine"][data-engine="qwen"]');

    // Default scene is Cindy · 亲切陪学 (Cindy_v3.1)
    const initialLabel = await page.locator("#qwen-tts-active-label").innerText();
    t.expect(initialLabel).toContain("Cindy");
    t.expect(initialLabel).toContain("Cindy_v3.1");

    // One-tap UK accent filter auto-selects Emily_v3.1 and filters to UK scenes
    await page.click('[data-action="qwen-tts-accent"][data-accent="uk"]');
    const ukLabel = await page.locator("#qwen-tts-active-label").innerText();
    t.expect(ukLabel).toContain("Emily_v3.1");
    t.expect(await page.locator('[data-action="qwen-tts-preset"]').count()).toBe(4);

    // Pick Eric · 新闻播报 and test TTS sentence
    await page.click('[data-action="qwen-tts-preset"][data-preset="eric-news"]');
    await page.click('[data-action="test-tts"]');
    await page.waitForFunction(() => {
      const el = document.querySelector("#tts-test-status");
      return Boolean(el && el.textContent.includes("就绪"));
    });

    const testReq = state.env.server.mock.lastRequest("tts");
    t.expect(testReq.body.model).toBe("qwen-audio-3.1-tts-flash");
    t.expect(testReq.body.input.voice).toBe("Eric_v3.1");
    t.expect(testReq.body.input.instruction).toContain("British newsreader");

    // Switch back to US -> Cindy · 亲切陪学, wait for auto-save, and reload to verify persistence
    await page.click('[data-action="qwen-tts-accent"][data-accent="us"]');
    t.expect(await page.locator("#qwen-tts-active-label").innerText()).toContain("Cindy_v3.1");
    await page.waitForTimeout(350);
    await page.reload();
    await page.waitForPage("home");

    // Look up a word and speak it: must use Cindy_v3.1 + word pronunciation guard
    await page.fill("#search-input", "serene");
    await page.keyboard.press("Enter");
    await page.waitForPage("word");

    const beforeCount = state.env.server.mock.requestsOf("tts").length;
    await page.click('[data-action="speak"]');
    await state.env.server.mock.waitForRequests(beforeCount + 1, { task: "tts" });

    const wordReq = state.env.server.mock.lastRequest("tts");
    t.expect(wordReq.body.model).toBe("qwen-audio-3.1-tts-flash");
    t.expect(wordReq.body.input.voice).toBe("Cindy_v3.1");
    t.expect(wordReq.body.input.text).toBe("serendipity");
    t.expect(wordReq.body.input.instruction).toContain("American English");
    t.expect(wordReq.body.input.instruction).toContain("dictionary-grade accuracy");

    // Second tap hits IndexedDB audio cache (no extra network call)
    await page.click('[data-action="speak"]');
    await page.waitForTimeout(120);
    t.expect(state.env.server.mock.requestsOf("tts").length).toBe(beforeCount + 1);

    // Return Home and search a 2-word chunk to speak it: must use chunk pronunciation guard
    await page.click('.topbar [data-action="back"]');
    await page.waitForPage("home");
    await page.fill("#search-input", "take off");
    await page.keyboard.press("Enter");
    await page.waitForPage("chunk");
    await page.click('.chunk-hero [data-action="speak"]');
    await state.env.server.mock.waitForRequests(beforeCount + 2, { task: "tts" });

    const chunkReq = state.env.server.mock.lastRequest("tts");
    t.expect(chunkReq.body.input.text).toBe("take off");
    t.expect(chunkReq.body.input.voice).toBe("Cindy_v3.1");
    t.expect(chunkReq.body.input.instruction).toContain("short English phrase");
    t.expect(chunkReq.body.input.instruction).toContain("dictionary-grade accuracy");

    // Return Home, open Settings -> Reading, save a custom TTS preset bundle, reload, verify & delete
    await page.click('.topbar [data-action="back"]');
    await page.waitForPage("home");
    await page.click('[data-action="settings"]');
    await page.waitForSelector(".settings-sheet");
    await page.click('[data-action="settings-tab"][data-tab="reading"]');
    await page.click(".qwen-tts-advanced summary");
    await page.fill("#qwen-tts-voice", "Brian");
    await page.fill("#qwen-tts-instruct", "Calm American documentary narrator with clear pacing.");
    await page.fill("#qwen-tts-preset-name", "纪录片男声");
    await page.click('[data-action="qwen-tts-save-preset"]');

    t.expect(await page.locator("#qwen-tts-active-label").innerText()).toContain("纪录片男声");
    t.expect(await page.locator("#qwen-tts-active-label").innerText()).toContain("Brian_v3.1");
    t.expect(await page.locator('[data-action="qwen-tts-delete-preset"]').count()).toBe(1);

    // Reload and confirm the saved custom preset bundle persists and remains active
    await page.reload();
    await page.waitForPage("home");
    await page.click('[data-action="settings"]');
    await page.waitForSelector(".settings-sheet");
    await page.click('[data-action="settings-tab"][data-tab="reading"]');
    t.expect(await page.locator("#qwen-tts-active-label").innerText()).toContain("纪录片男声");
    t.expect(await page.locator(".qwen-tts-preset.is-custom.active").count()).toBe(1);

    // Delete the custom preset cleanly
    await page.click('[data-action="qwen-tts-delete-preset"]');
    t.expect(await page.locator('[data-action="qwen-tts-delete-preset"]').count()).toBe(0);
    t.expect(await page.locator("#qwen-tts-active-label").innerText()).toContain("Brian_v3.1");

    t.expect(page.errors).toEqual([]);
  });

  s.test("regenerate-audio rotates to alternate TTS model/voice, overwrites cache & Android native system TTS bridge works when speechSynthesis is absent", async (state, t) => {
    const page = await state.env.newPage({
      config: {
        ttsEngine: "qwen",
        qwenTtsModel: "qwen-audio-3.1-tts-flash",
        qwenTtsVoice: "Cindy_v3.1",
        qwenTtsPreset: "cindy-companion",
        activeProfileId: "qwen",
        profiles: [
          {
            id: "qwen",
            name: "Qwen",
            provider: "custom",
            protocol: "openai",
            baseUrl: `${state.env.server.origin}/__mock/v1`,
            model: "qwen3.7-flash",
            apiKey: "sk-qwen-tts-regen"
          }
        ]
      }
    });

    await page.open("/#/word/serendipity");
    await page.waitForPage("word");

    // 1. First normal tap uses primary model + voice
    const startCount = state.env.server.mock.requestsOf("tts").length;
    await page.click('.speak-btn[data-action="speak"]');
    await state.env.server.mock.waitForRequests(startCount + 1, { task: "tts" });
    const req1 = state.env.server.mock.lastRequest("tts");
    t.expect(req1.body.model).toBe("qwen-audio-3.1-tts-flash");
    t.expect(req1.body.input.voice).toBe("Cindy_v3.1");

    // 2. First regenerate switches to flagship qwen-audio-3.1-tts-plus + alternate US voice
    await page.click('.speak-regen[data-action="regenerate-audio"]');
    await state.env.server.mock.waitForRequests(startCount + 2, { task: "tts" });
    const req2 = state.env.server.mock.lastRequest("tts");
    t.expect(req2.body.model).toBe("qwen-audio-3.1-tts-plus");
    t.expect(req2.body.input.voice).toBe("David_v3.1");

    // Subsequent normal tap hits overwritten primary cache (no extra TTS request)
    await page.click('.speak-btn[data-action="speak"]');
    await page.waitForTimeout(120);
    t.expect(state.env.server.mock.requestsOf("tts").length).toBe(startCount + 2);

    // 3. Second regenerate rotates onward to qwen3-tts-instruct-flash
    await page.click('.speak-regen[data-action="regenerate-audio"]');
    await state.env.server.mock.waitForRequests(startCount + 3, { task: "tts" });
    const req3 = state.env.server.mock.lastRequest("tts");
    t.expect(req3.body.model).toBe("qwen3-tts-instruct-flash");
    t.expect(req3.body.input.voice).toBe("Cherry");

    // 4. Native Android APK system TTS bridge handles system speech even when WebView lacks speechSynthesis
    const nativePage = await state.env.newPage({
      config: { ttsEngine: "native" }
    });
    await nativePage.addInitScript(() => {
      window.__nativeTtsCalls = [];
      window.Capacitor = {
        isNativePlatform: () => true,
        Plugins: { App: { addListener: () => {} } }
      };
      window.TalkNativeTtsBridge = {
        isAvailable: () => true,
        speak(text, lang, rate, utteranceId) {
          window.__nativeTtsCalls.push({ text, lang, rate, utteranceId });
          setTimeout(() => window.__talkNativeTtsEvent?.("done", utteranceId), 20);
          return "ok";
        },
        stop() {}
      };
    });
    await nativePage.open("/#/word/serendipity");
    await nativePage.waitForPage("word");
    await nativePage.click('.speak-btn[data-action="speak"]');
    await nativePage.waitForFunction(() => window.__nativeTtsCalls.length > 0);
    const nativeCall = await nativePage.evaluate(() => window.__nativeTtsCalls[0]);
    t.expect(nativeCall.text).toBe("serendipity");
    t.expect(nativeCall.lang).toBe("en-US");
    t.expect(nativePage.errors).toEqual([]);
    t.expect(page.errors).toEqual([]);
  });
});
