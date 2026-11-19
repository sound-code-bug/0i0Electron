import { useEffect, useMemo, useRef } from "react";
import { createTimeline, utils } from "animejs";
import type { DialogueScene } from "../data";
import { shouldReduceMotion } from "@/utils/motion";

interface DynamicBackgroundProps {
  mood: DialogueScene["mood"];
}

export default function DynamicBackground({ mood }: DynamicBackgroundProps) {
  const glowRef = useRef<HTMLDivElement>(null);
  const rainRef = useRef<HTMLDivElement>(null);
  const particlesRef = useRef<HTMLDivElement>(null);

  const rainDrops = useMemo(
    () =>
      Array.from({ length: 45 }, () => ({
        left: `${Math.random() * 100}%`,
        height: `${20 + Math.random() * 50}px`,
      })),
    [],
  );

  const particles = useMemo(
    () =>
      Array.from({ length: 16 }, () => ({
        width: 1.5 + Math.random() * 2,
        height: 1.5 + Math.random() * 2,
        left: `${Math.random() * 100}%`,
        top: `${Math.random() * 100}%`,
      })),
    [],
  );

  useEffect(() => {
    if (!glowRef.current || shouldReduceMotion()) return;
    const glows = glowRef.current.querySelectorAll(".glow");
    if (!glows.length) return;
    const timeline = createTimeline({ loop: true });
    glows.forEach((element, index) => {
      timeline.add(
        element,
        {
          translateX: [
            { to: utils.random(-60, 60), duration: 14000 },
            { to: utils.random(-60, 60), duration: 14000 },
          ],
          translateY: [
            { to: utils.random(-40, 40), duration: 14000 },
            { to: utils.random(-40, 40), duration: 14000 },
          ],
          opacity: [0.5, 0.8, 0.5],
          duration: 24000,
          ease: "inOutSine",
        },
        index * 3000,
      );
    });
    return () => {
      timeline.pause();
    };
  }, []);

  useEffect(() => {
    if (!rainRef.current || shouldReduceMotion()) return;
    const drops = rainRef.current.querySelectorAll(".drop");
    if (!drops.length) return;
    const timeline = createTimeline({ loop: true });
    drops.forEach((element) => {
      timeline.add(
        element,
        {
          translateY: ["-10vh", "110vh"],
          opacity: [0, 0.35, 0.35, 0],
          duration: utils.random(1200, 2000),
          ease: "linear",
        },
        utils.random(0, 3000),
      );
    });
    return () => {
      timeline.pause();
    };
  }, []);

  useEffect(() => {
    if (!particlesRef.current || shouldReduceMotion()) return;
    const particleElements =
      particlesRef.current.querySelectorAll(".particle");
    if (!particleElements.length) return;
    const timeline = createTimeline({ loop: true });
    particleElements.forEach((element) => {
      timeline.add(
        element,
        {
          translateX: [
            { to: utils.random(-80, 80), duration: 14000 },
            { to: utils.random(-80, 80), duration: 14000 },
          ],
          translateY: [
            { to: utils.random(-60, 60), duration: 14000 },
            { to: utils.random(-60, 60), duration: 14000 },
          ],
          opacity: [0, 0.5, 0],
          duration: 28000,
          ease: "inOutSine",
        },
        utils.random(0, 8000),
      );
    });
    return () => {
      timeline.pause();
    };
  }, []);

  return (
    <div
      className="absolute inset-0 overflow-hidden"
      data-mood={mood}
      aria-hidden="true"
      style={{ backgroundColor: "var(--dlg-bg)" }}
    >
      <div
        className="absolute inset-0"
        style={{ background: "var(--dlg-bg-layer)" }}
      />

      <div ref={glowRef} className="absolute inset-0">
        <div
          className="glow absolute rounded-full"
          style={{
            width: 700,
            height: 700,
            left: "-15%",
            top: "5%",
            background: "var(--dlg-glow-1)",
          }}
        />
        <div
          className="glow absolute rounded-full"
          style={{
            width: 600,
            height: 600,
            right: "-12%",
            bottom: "10%",
            background: "var(--dlg-glow-2)",
          }}
        />
        <div
          className="glow absolute rounded-full"
          style={{
            width: 500,
            height: 500,
            left: "45%",
            top: "55%",
            background: "var(--dlg-glow-3)",
          }}
        />
      </div>

      {/* 环境特效只在暗色下出现；明色界面里绿雾和雨丝会显脏，直接不渲染 */}
      <div ref={rainRef} className="dialogue-bg-fx absolute inset-0 pointer-events-none">
        {rainDrops.map((drop, index) => (
          <span
            key={index}
            className="drop absolute w-px"
            style={{
              left: drop.left,
              height: drop.height,
              top: 0,
            }}
          />
        ))}
      </div>

      <div
        ref={particlesRef}
        className="dialogue-bg-fx absolute inset-0 pointer-events-none"
      >
        {particles.map((particle, index) => (
          <span
            key={index}
            className="particle absolute rounded-full"
            style={{
              width: particle.width,
              height: particle.height,
              left: particle.left,
              top: particle.top,
              background: "var(--dlg-particle)",
              boxShadow: "var(--dlg-particle-shadow)",
            }}
          />
        ))}
      </div>

      <div
        className="absolute inset-0"
        style={{ background: "var(--dlg-vignette)" }}
      />
      <div
        className="absolute left-0 right-0 top-0 h-40"
        style={{ background: "var(--dlg-fade-top)" }}
      />
      <div
        className="absolute bottom-0 left-0 right-0 h-64"
        style={{ background: "var(--dlg-fade-bottom)" }}
      />
    </div>
  );
}
