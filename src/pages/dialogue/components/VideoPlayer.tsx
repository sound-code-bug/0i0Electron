import {
  MediaPlayer,
  MediaProvider,
} from "@vidstack/react";
import {
  DefaultVideoLayout,
  defaultLayoutIcons,
} from "@vidstack/react/player/layouts/default";
import "@vidstack/react/player/styles/default/theme.css";
import "@vidstack/react/player/styles/default/layouts/video.css";
import { parseMediaAspect } from "@/utils/media-layout";

const VIDEO_PLAYER_TRANSLATIONS = {
  "Enter Fullscreen": "全屏",
  "Exit Fullscreen": "退出全屏",
  Fullscreen: "全屏",
  Mute: "静音",
  Pause: "暂停",
  Play: "播放",
  Quality: "画质",
  Replay: "重播",
  Settings: "设置",
  Speed: "播放速度",
  Unmute: "取消静音",
  Volume: "音量",
};

interface VideoPlayerProps {
  aspectRatio?: number | string;
  autoPlay?: boolean;
  className?: string;
  poster?: string;
  src: string;
  title?: string;
  onError?: () => void;
}

/**
 * 基于 Vidstack 的视频播放器。
 *
 * 统一提供播放、音量、进度、画中画和浏览器全屏能力；外层预览层只负责
 * 沉浸式布局、关闭和下载，避免与播放器自己的全屏按钮互相打架。
 */
export default function VideoPlayer({
  aspectRatio,
  autoPlay = false,
  className = "",
  poster,
  src,
  title = "视频",
  onError,
}: VideoPlayerProps) {
  const ratio = parseMediaAspect(aspectRatio);

  return (
    <MediaPlayer
      src={src}
      poster={poster}
      title={title}
      playsInline
      autoPlay={autoPlay}
      preload="metadata"
      viewType="video"
      className={`block w-full overflow-hidden bg-black ${className}`}
      style={{
        "--video-bg": "#000",
        "--video-border": "none",
        "--video-border-radius": "0",
        "--video-brand": "var(--color-accent)",
        "--video-focus-ring-color": "var(--color-accent)",
        "--video-font-family": "inherit",
        aspectRatio: String(ratio),
      }}
      onError={onError}
    >
      <MediaProvider />
      <DefaultVideoLayout
        icons={defaultLayoutIcons}
        translations={VIDEO_PLAYER_TRANSLATIONS}
        noAudioGain
        noModal
      />
    </MediaPlayer>
  );
}
