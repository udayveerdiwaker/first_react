/**
 * OpenAI DALL-E 3 / DALL-E 2 Image Provider
 */

const BaseImageProvider = require("./baseProvider");

class OpenAIImageProvider extends BaseImageProvider {
  constructor(apiKey, defaultModel = "dall-e-3") {
    super("openai");
    this.apiKey = apiKey || process.env.IMAGE_PROVIDER_API_KEY || process.env.OPENAI_API_KEY;
    this.defaultModel = defaultModel;
  }

  isConfigured() {
    return Boolean(this.apiKey && this.apiKey.trim().length > 0);
  }

  getSupportedModels() {
    return [
      { id: "dall-e-3", name: "DALL-E 3", description: "OpenAI flagship high-fidelity image generator", recommended: true },
      { id: "dall-e-2", name: "DALL-E 2", description: "Fast legacy model with multi-image support" },
    ];
  }

  getSupportedAspectRatios() {
    return ["1:1", "16:9", "9:16", "4:3", "3:2"];
  }

  getCapabilities() {
    return {
      provider: "openai",
      modes: ["standard", "classic"],
      models: this.getSupportedModels(),
      aspectRatios: this.getSupportedAspectRatios(),
      defaultModel: this.defaultModel,
      features: {
        negativePrompt: false, // DALL-E handles prompt revisions automatically
        seed: false,
        cfgScale: false,
        steps: false,
        multiImage: true,
        referenceImage: true,
        promptEnhance: true,
        quality: true,
        style: true,
        formats: ["png", "jpeg", "webp"],
      },
    };
  }

  mapAspectRatioToSize(aspectRatio, model) {
    if (model === "dall-e-2") {
      return { size: "1024x1024", width: 1024, height: 1024 };
    }

    switch (aspectRatio) {
      case "16:9":
        return { size: "1792x1024", width: 1792, height: 1024 };
      case "9:16":
        return { size: "1024x1792", width: 1024, height: 1792 };
      case "4:3":
        return { size: "1024x1024", width: 1024, height: 1024 };
      case "3:2":
        return { size: "1792x1024", width: 1792, height: 1024 };
      case "1:1":
      default:
        return { size: "1024x1024", width: 1024, height: 1024 };
    }
  }

  async generate(options) {
    if (!this.isConfigured()) {
      throw new Error(
        "OpenAI Image Provider requires OPENAI_API_KEY or IMAGE_PROVIDER_API_KEY to be set in backend/.env"
      );
    }

    const {
      prompt,
      aspectRatio = "1:1",
      quality = "standard",
      style = "vivid",
      model = this.defaultModel,
      n = 1,
      signal,
    } = options;

    const { size, width, height } = this.mapAspectRatioToSize(aspectRatio, model);

    const payload = {
      model,
      prompt,
      n: model === "dall-e-3" ? 1 : Math.min(4, Math.max(1, n)),
      size,
      response_format: "b64_json",
    };

    if (model === "dall-e-3") {
      payload.quality = quality === "hd" ? "hd" : "standard";
      payload.style = style === "natural" ? "natural" : "vivid";
    }

    const res = await fetch("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal,
    });

    if (!res.ok) {
      const errBody = await res.json().catch(() => null);
      const errMsg =
        errBody?.error?.message ||
        `OpenAI Image API returned status ${res.status}: ${res.statusText}`;
      throw new Error(errMsg);
    }

    const data = await res.json();
    const item = data?.data?.[0];
    if (!item || !item.b64_json) {
      throw new Error("OpenAI did not return image data in the expected format");
    }

    const buffer = Buffer.from(item.b64_json, "base64");
    return {
      buffer,
      mimeType: "image/png",
      revisedPrompt: item.revised_prompt || prompt,
      width,
      height,
      providerModel: model,
    };
  }
}

module.exports = OpenAIImageProvider;
