import {
  MediaPlayer,
  MediaProvider,
} from "@vidstack/react";
import {
  DefaultVideoLayout,
  defaultLayoutIcons,
  type DefaultLayoutIconProps,
  type DefaultLayoutIcons,
} from "@vidstack/react/player/layouts/default";
import {
  Accessibility,
  AudioLines,
  Captions,
  CaptionsOff,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  FastForward,
  ListVideo,
  Maximize2,
  Minimize2,
  Minus,
  Pause,
  PictureInPicture,
  PictureInPicture2,
  Play,
  Plus,
  Rewind,
  RotateCcw,
  RotateCw,
  Settings,
  SlidersHorizontal,
  Volume1,
  Volume2,
  VolumeX,
  type LucideIcon,
} from "lucide-react";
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

function playerIcon(Icon: LucideIcon) {
  return function PlayerIcon(props: DefaultLayoutIconProps) {
    return (
      <Icon
        {...props}
        width="100%"
        height="100%"
        fill="none"
        strokeWidth={1.85}
      />
    );
  };
}

const VIDEO_PLAYER_ICONS: DefaultLayoutIcons = {
  ...defaultLayoutIcons,
  PlayButton: {
    Play: playerIcon(Play),
    Pause: playerIcon(Pause),
    Replay: playerIcon(RotateCcw),
  },
  MuteButton: {
    Mute: playerIcon(VolumeX),
    VolumeLow: playerIcon(Volume1),
    VolumeHigh: playerIcon(Volume2),
  },
  CaptionButton: {
    On: playerIcon(Captions),
    Off: playerIcon(CaptionsOff),
  },
  PIPButton: {
    Enter: playerIcon(PictureInPicture2),
    Exit: playerIcon(PictureInPicture),
  },
  FullscreenButton: {
    Enter: playerIcon(Maximize2),
    Exit: playerIcon(Minimize2),
  },
  SeekButton: {
    Backward: playerIcon(RotateCcw),
    Forward: playerIcon(RotateCw),
  },
  DownloadButton: {
    Default: playerIcon(Download),
  },
  Menu: {
    Accessibility: playerIcon(Accessibility),
    ArrowLeft: playerIcon(ChevronLeft),
    ArrowRight: playerIcon(ChevronRight),
    Audio: playerIcon(AudioLines),
    AudioBoostUp: playerIcon(Volume2),
    AudioBoostDown: playerIcon(Volume1),
    Chapters: playerIcon(ListVideo),
    Captions: playerIcon(Captions),
    Playback: playerIcon(SlidersHorizontal),
    Settings: playerIcon(Settings),
    SpeedUp: playerIcon(FastForward),
    SpeedDown: playerIcon(Rewind),
    QualityUp: playerIcon(ChevronUp),
    QualityDown: playerIcon(ChevronDown),
    FontSizeUp: playerIcon(Plus),
    FontSizeDown: playerIcon(Minus),
    OpacityUp: playerIcon(Plus),
    OpacityDown: playerIcon(Minus),
    RadioCheck: playerIcon(Check),
  },
};

const VIDEO_PLAYER_SLOTS = {
  airPlayButton: null,
  downloadButton: null,
  googleCastButton: null,
  pipButton: null,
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
        icons={VIDEO_PLAYER_ICONS}
        slots={VIDEO_PLAYER_SLOTS}
        translations={VIDEO_PLAYER_TRANSLATIONS}
        noAudioGain
        noModal
      />
    </MediaPlayer>
  );
}
