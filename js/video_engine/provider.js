/**
 * ご縁ガール 動画生成プロバイダー抽象化レイヤー
 * VideoProvider
 *  ├── VeoProvider (Google Veo 3.1 Fast API / 通常版)
 *  ├── GeminiOmniProvider (将来のGemini Omni Flash)
 *  └── MockProvider (第1段階・テスト・シミュレーター用)
 */

class VideoProvider {
  constructor(name, config = {}) {
    this.name = name;
    this.config = config;
  }

  async generateScene(params) {
    throw new Error("generateScene() must be implemented by subclass");
  }

  async checkStatus(jobId) {
    throw new Error("checkStatus() must be implemented by subclass");
  }
}

class MockProvider extends VideoProvider {
  constructor(config = {}) {
    super("MockProvider", config);
  }

  async generateScene(params) {
    // シミュレーション用ディレイ (600ms)
    await new Promise(resolve => setTimeout(resolve, 600));

    const { storeId, characterId, costumeId, sceneIndex, prompt, durationSec } = params;

    // 擬似的なシーン動画アセットを返却
    return {
      sceneId: `SCENE_MOCK_${Date.now()}_${sceneIndex || 1}`,
      storeId,
      characterId,
      costumeId,
      sceneIndex: sceneIndex || 1,
      durationSec: durationSec || 6,
      videoUrl: "../assets/karino-milk-sample.mp4",
      posterUrl: "../assets/karino-milk.png",
      status: "completed",
      metrics: {
        resolution: "1080x1920",
        fps: 30,
        bitrateKbps: 4500
      },
      inspection: {
        characterMatched: true,
        costumeMatched: true,
        faceStabilityScore: 0.98,
        handIntegrityScore: 0.96,
        verdict: "passed"
      }
    };
  }

  async checkStatus(jobId) {
    return {
      jobId,
      status: "completed",
      progress: 100,
      updatedAt: new Date().toISOString()
    };
  }
}

class VeoFastProvider extends VideoProvider {
  constructor(config = {}) {
    super("VeoFastProvider", config);
    this.endpoint = "https://generativelanguage.googleapis.com/v1beta/models/veo-3.1-fast:predictVideo";
  }

  async generateScene(params) {
    console.log("[VeoFastProvider] Generating with Veo 3.1 Fast API...", params);
    return new MockProvider().generateScene(params);
  }

  async checkStatus(jobId) {
    return { jobId, status: "completed", progress: 100 };
  }
}

class GeminiOmniProvider extends VideoProvider {
  constructor(config = {}) {
    super("GeminiOmniProvider", config);
  }

  async generateScene(params) {
    console.log("[GeminiOmniProvider] Generating with Gemini Omni Flash...", params);
    return new MockProvider().generateScene(params);
  }

  async checkStatus(jobId) {
    return { jobId, status: "completed", progress: 100 };
  }
}

class VideoProviderFactory {
  static getProvider(type = "mock", config = {}) {
    switch (type.toLowerCase()) {
      case "veo":
      case "veo_fast":
        return new VeoFastProvider(config);
      case "gemini_omni":
        return new GeminiOmniProvider(config);
      case "mock":
      default:
        return new MockProvider(config);
    }
  }
}

if (typeof window !== "undefined") {
  window.VideoProvider = VideoProvider;
  window.MockProvider = MockProvider;
  window.VeoFastProvider = VeoFastProvider;
  window.GeminiOmniProvider = GeminiOmniProvider;
  window.VideoProviderFactory = VideoProviderFactory;
}
