/**
 * Base Image Provider Interface
 */

class BaseImageProvider {
  constructor(name) {
    this.name = name;
  }

  getName() {
    return this.name;
  }

  /**
   * Returns list of supported aspect ratios
   */
  getSupportedAspectRatios() {
    return ["1:1", "16:9", "9:16", "4:3", "3:2"];
  }

  /**
   * Returns list of supported models
   */
  getSupportedModels() {
    return [{ id: "default", name: "Default Model", recommended: true }];
  }

  /**
   * Returns capabilities object describing what this provider genuinely supports
   */
  getCapabilities() {
    return {
      provider: this.name,
      modes: ["standard", "classic"],
      models: this.getSupportedModels(),
      aspectRatios: this.getSupportedAspectRatios(),
      defaultModel: "default",
      features: {
        negativePrompt: false,
        seed: true,
        cfgScale: false,
        steps: false,
        multiImage: true,
        referenceImage: false,
        promptEnhance: true,
        formats: ["png", "jpeg", "webp"],
      },
    };
  }

  /**
   * Checks whether the provider has the necessary credentials/configuration
   */
  isConfigured() {
    return true;
  }

  /**
   * Generates an image and returns a buffer or URL
   * @param {Object} options
   */
  async generate(_options) {
    throw new Error(`generate() not implemented by provider: ${this.name}`);
  }
}

module.exports = BaseImageProvider;
