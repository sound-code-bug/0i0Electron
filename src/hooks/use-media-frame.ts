import { useEffect, useState } from "react";
import {
  CHAT_MEDIA_MAX_HEIGHT,
  CHAT_MEDIA_MAX_WIDTH,
  fitMediaFrame,
  PREVIEW_MEDIA_MAX_HEIGHT,
  PREVIEW_MEDIA_MAX_WIDTH,
  parseMediaAspect,
} from "@/utils/media-layout";

type MediaFrameVariant = "chat" | "preview";

function currentViewport() {
  if (typeof window === "undefined") {
    return { height: 900, width: 1440 };
  }
  return {
    height: window.innerHeight || 900,
    width: window.innerWidth || 1440,
  };
}

export function useMediaFrame(
  ratio: number,
  variant: MediaFrameVariant = "chat",
) {
  const [viewport, setViewport] = useState(currentViewport);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => setViewport(currentViewport()));
    };
    window.addEventListener("resize", update);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", update);
    };
  }, []);

  return variant === "preview"
    ? fitMediaFrame(
        ratio,
        PREVIEW_MEDIA_MAX_WIDTH,
        PREVIEW_MEDIA_MAX_HEIGHT,
        viewport.width,
        viewport.height,
        0.94,
        0.78,
      )
    : fitMediaFrame(
        ratio,
        CHAT_MEDIA_MAX_WIDTH,
        CHAT_MEDIA_MAX_HEIGHT,
        viewport.width,
        viewport.height,
        0.86,
        0.58,
      );
}

export function useVideoAspectRatio(
  src: string,
  declaredAspect?: null | number | string,
): number {
  const [ratio, setRatio] = useState(() => parseMediaAspect(declaredAspect));

  useEffect(() => {
    setRatio(parseMediaAspect(declaredAspect));
    if (!src) return;

    let cancelled = false;
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    const update = () => {
      if (
        !cancelled &&
        video.videoWidth > 0 &&
        video.videoHeight > 0
      ) {
        setRatio(video.videoWidth / video.videoHeight);
      }
    };
    video.addEventListener("loadedmetadata", update, { once: true });
    video.src = src;
    video.load();

    return () => {
      cancelled = true;
      video.removeEventListener("loadedmetadata", update);
      video.removeAttribute("src");
      video.load();
    };
  }, [declaredAspect, src]);

  return ratio;
}

export function useImageAspectRatio(
  src: string,
  fallback = 16 / 9,
): number {
  const [ratio, setRatio] = useState(fallback);

  useEffect(() => {
    setRatio(fallback);
    if (!src) return;

    let cancelled = false;
    const image = new window.Image();
    const update = () => {
      if (
        !cancelled &&
        image.naturalWidth > 0 &&
        image.naturalHeight > 0
      ) {
        setRatio(image.naturalWidth / image.naturalHeight);
      }
    };
    image.addEventListener("load", update, { once: true });
    image.src = src;
    if (image.complete) update();

    return () => {
      cancelled = true;
      image.removeEventListener("load", update);
      image.src = "";
    };
  }, [fallback, src]);

  return ratio;
}
