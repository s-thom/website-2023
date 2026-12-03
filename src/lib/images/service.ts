import type { LocalImageService } from "astro";
import { baseService } from "astro/assets";
import sharpService from "astro/assets/services/sharp";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Astro {
    interface CustomImageProps {
      lossless?: boolean;
    }
  }
}

const service: LocalImageService = {
  ...sharpService,
  propertiesToHash: [...(baseService.propertiesToHash ?? []), "lossless"],
  getURL(options, imageConfig, logger) {
    const url = sharpService.getURL(options, imageConfig, logger) as string;
    return options.lossless ? `${url}&lossless=1` : url;
  },
  parseURL(url, imageConfig, logger) {
    const transform = sharpService.parseURL(
      url,
      imageConfig,
      logger,
    ) as Awaited<ReturnType<LocalImageService["parseURL"]>>;
    if (transform && url.searchParams.get("lossless") === "1") {
      transform.lossless = true;
    }
    return transform;
  },
  getHTMLAttributes(options, imageConfig, logger) {
    const attributes = { ...options };
    delete attributes.lossless;
    return sharpService.getHTMLAttributes!(attributes, imageConfig, logger);
  },
  transform(inputBuffer, transform, imageConfig, logger) {
    if (!transform.lossless) {
      return sharpService.transform(
        inputBuffer,
        transform,
        imageConfig,
        logger,
      );
    }
    // Sharp's PNG `quality` option enables palette quantisation, so lossless output must never receive one.
    const lossless = { ...transform };
    delete lossless.quality;
    const serviceConfig = imageConfig.service.config as { webp?: object };
    return sharpService.transform(
      inputBuffer,
      lossless,
      {
        ...imageConfig,
        service: {
          ...imageConfig.service,
          config: {
            ...serviceConfig,
            webp: { ...serviceConfig.webp, lossless: true },
          },
        },
      },
      logger,
    );
  },
};

export default service;
