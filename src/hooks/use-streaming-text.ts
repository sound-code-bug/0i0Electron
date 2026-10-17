import { useEffect, useRef, useState } from "react";

/**
 * 流式文本节流。
 *
 * 流式输出时每个 chunk 都重新解析一次 Markdown 会明显占用主线程，
 * 这里把渲染频率限制在 interval 内；流式结束后立即同步完整文本，
 * 保证「流式中」和「最终结果」使用同一套 Markdown 渲染，不会闪变。
 */
export function useStreamingText(
  source: string,
  streaming: boolean,
  interval = 100,
) {
  const [text, setText] = useState(source);
  const lastCommitRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const latestRef = useRef(source);
  latestRef.current = source;

  useEffect(() => {
    if (!streaming) {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      setText(source);
      lastCommitRef.current = Date.now();
      return;
    }

    const wait = interval - (Date.now() - lastCommitRef.current);
    if (wait <= 0) {
      setText(source);
      lastCommitRef.current = Date.now();
      return;
    }

    if (timerRef.current === null) {
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        lastCommitRef.current = Date.now();
        setText(latestRef.current);
      }, wait);
    }
  }, [source, streaming, interval]);

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    },
    [],
  );

  return text;
}
