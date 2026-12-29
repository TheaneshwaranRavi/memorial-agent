import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing } from 'react-native';
import Svg, { Circle, Ellipse, G, Line, Defs, RadialGradient, LinearGradient, Stop } from 'react-native-svg';

export type OrbState = 'idle' | 'recording' | 'processing' | 'speaking';

interface Props {
  state: OrbState;
  size?: number;
}

const AnimatedG      = Animated.createAnimatedComponent(G);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

function useLoop(duration: number, reverse = false): Animated.Value {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(anim, {
        toValue: 1,
        duration,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [duration]);
  return anim;
}

function useSpringPulse(min: number, max: number, duration: number): Animated.Value {
  const anim = useRef(new Animated.Value(min)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(anim, {
          toValue: max,
          duration,
          easing: Easing.bezier(0.45, 0, 0.55, 1),
          useNativeDriver: true,
        }),
        Animated.timing(anim, {
          toValue: min,
          duration,
          easing: Easing.bezier(0.45, 0, 0.55, 1),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [min, max, duration]);
  return anim;
}

const THEME: Record<OrbState, { primary: string; secondary: string; tertiary: string; glow: string; core: string }> = {
  idle:       { primary: '#3D9EFF', secondary: '#00E5FF', tertiary: '#7B5FFF', glow: '#1A6FFF', core: '#A8D8FF' },
  recording:  { primary: '#FF3B5C', secondary: '#FF8C42', tertiary: '#FF2D9B', glow: '#FF1A44', core: '#FFB3C0' },
  processing: { primary: '#BF5FFF', secondary: '#FF44EE', tertiary: '#5B44FF', glow: '#9922FF', core: '#E0B3FF' },
  speaking:   { primary: '#00F0C0', secondary: '#00C8FF', tertiary: '#00FF99', glow: '#00CCAA', core: '#B3FFF0' },
};

const RING_SPEEDS: Record<OrbState, [number, number, number]> = {
  idle:       [12000, 17000, 9000],
  recording:  [1600,  2400,  1200],
  processing: [2000,  3200,  1600],
  speaking:   [3500,  5000,  2500],
};

const NUM_BARS = 32;

export default function SoulOrb({ state, size = 300 }: Props) {
  const cx = size / 2;
  const cy = size / 2;
  const R  = size / 2;
  const { primary, secondary, tertiary, glow, core } = THEME[state];

  const [s1, s2, s3] = RING_SPEEDS[state];
  const rot1 = useLoop(s1);
  const rot2 = useLoop(s2);
  const rot3 = useLoop(s3);

  const breathDur = state === 'idle' ? 3200 : state === 'speaking' ? 600 : 320;
  const breathMin = state === 'idle' ? 0.97 : 0.90;
  const breathMax = state === 'idle' ? 1.03 : 1.10;
  const breathe   = useSpringPulse(breathMin, breathMax, breathDur);

  const haloDur   = breathDur * 1.6;
  const haloMin   = state === 'idle' ? 0.04 : state === 'recording' ? 0.22 : 0.12;
  const haloMax   = state === 'idle' ? 0.10 : state === 'recording' ? 0.38 : 0.24;
  const haloOpacity = useSpringPulse(haloMin, haloMax, haloDur);

  const [bars, setBars] = useState<number[]>(Array(NUM_BARS).fill(0.05));

  useEffect(() => {
    const speed = state === 'recording' ? 10 : state === 'speaking' ? 6 : state === 'processing' ? 4.5 : 1.2;
    const iv = setInterval(() => {
      const t = Date.now() / 1000;
      setBars(Array.from({ length: NUM_BARS }, (_, i) => {
        const ph   = (i / NUM_BARS) * Math.PI * 2;
        const wave = Math.sin(t * speed + ph);
        if (state === 'idle')       return 0.04 + wave * 0.025 + Math.random() * 0.012;
        if (state === 'processing') return 0.12 + Math.sin(t * 5.5 + ph * 1.7) * 0.14 + Math.random() * 0.07;
        if (state === 'recording')  return Math.max(0.08, 0.46 + wave * 0.28 + Math.random() * 0.32);
        return Math.max(0.06, 0.32 + wave * 0.22 + Math.random() * 0.26);
      }));
    }, 50);
    return () => clearInterval(iv);
  }, [state]);

  const d1 = rot1.interpolate({ inputRange: [0, 1], outputRange: [0, 360] as any });
  const d2 = rot2.interpolate({ inputRange: [0, 1], outputRange: [360, 0] as any });
  const d3 = rot3.interpolate({ inputRange: [0, 1], outputRange: [0, 360] as any });

  const r1x = R * 0.72; const r1y = R * 0.19;
  const r2x = R * 0.54; const r2y = R * 0.28;
  const r3x = R * 0.34; const r3y = R * 0.14;
  const coreR = R * 0.10;
  const barR  = R * 0.80;
  const barH  = R * 0.18;

  const ring1Angles = [0, 51, 103, 154, 206, 257, 309];
  const ring2Angles = [0, 72, 144, 216, 288];
  const ring3Angles = [0, 90, 180, 270];

  const ato = (a: number, rx: number, ry: number) => {
    const r = (a * Math.PI) / 180;
    return { x: cx + rx * Math.cos(r), y: cy + ry * Math.sin(r) };
  };

  const ringLines = (angles: number[], rx: number, ry: number, color: string) =>
    angles.map((a, i) => {
      const p1 = ato(a, rx, ry);
      const p2 = ato(angles[(i + 1) % angles.length], rx, ry);
      return (
        <Line key={`l${i}`} x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y}
          stroke={color} strokeWidth={0.5} opacity={0.14} />
      );
    });

  return (
    <Animated.View style={{ width: size, height: size, transform: [{ scale: breathe }] }}>
      <Svg width={size} height={size}>
        <Defs>
          <RadialGradient id="coreGrad" cx="50%" cy="50%" r="50%">
            <Stop offset="0%"   stopColor="#FFFFFF"  stopOpacity={1}    />
            <Stop offset="18%"  stopColor={core}     stopOpacity={1}    />
            <Stop offset="55%"  stopColor={primary}  stopOpacity={0.95} />
            <Stop offset="100%" stopColor={glow}     stopOpacity={0}    />
          </RadialGradient>
          <RadialGradient id="haloGrad" cx="50%" cy="50%" r="50%">
            <Stop offset="0%"   stopColor={glow}     stopOpacity={0.3}  />
            <Stop offset="60%"  stopColor={glow}     stopOpacity={0.08} />
            <Stop offset="100%" stopColor={glow}     stopOpacity={0}    />
          </RadialGradient>
          <LinearGradient id="barGrad" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%"   stopColor={core}    stopOpacity={1}   />
            <Stop offset="100%" stopColor={primary} stopOpacity={0.3} />
          </LinearGradient>
        </Defs>

        {/* ── Outer atmosphere halo ── */}
        <AnimatedCircle cx={cx} cy={cy} r={R * 0.95} fill="url(#haloGrad)" opacity={haloOpacity} />

        {/* ── Depth layers ── */}
        <Circle cx={cx} cy={cy} r={R * 0.70} fill={primary}   opacity={0.028} />
        <Circle cx={cx} cy={cy} r={R * 0.52} fill={primary}   opacity={0.050} />
        <Circle cx={cx} cy={cy} r={R * 0.36} fill={secondary} opacity={0.075} />

        {/* ── Neon audio bars ── */}
        {bars.map((h, i) => {
          const angle  = (i / NUM_BARS) * Math.PI * 2 - Math.PI / 2;
          const bLen   = barH * Math.max(0.03, h);
          const x1 = cx + barR * Math.cos(angle);
          const y1 = cy + barR * Math.sin(angle);
          const x2 = cx + (barR + bLen) * Math.cos(angle);
          const y2 = cy + (barR + bLen) * Math.sin(angle);
          const barOpacity = state === 'idle'
            ? 0.15 + h * 0.4
            : Math.min(0.92, 0.35 + h * 0.65);
          return (
            <G key={i}>
              <Line x1={x1} y1={y1} x2={x2} y2={y2}
                stroke={primary} strokeWidth={5} opacity={0.06} strokeLinecap="round" />
              <Line x1={x1} y1={y1} x2={x2} y2={y2}
                stroke={state === 'idle' ? secondary : primary}
                strokeWidth={state === 'idle' ? 1.2 : 2.0}
                opacity={barOpacity}
                strokeLinecap="round" />
            </G>
          );
        })}

        {/* ── Ring 1 — wide Saturn ring ── */}
        <AnimatedG origin={`${cx}, ${cy}`} rotation={d1 as any}>
          <Ellipse cx={cx} cy={cy} rx={r1x} ry={r1y}
            stroke={primary} strokeWidth={0.7} fill="none" opacity={0.35} />
          {ringLines(ring1Angles, r1x, r1y, primary)}
          {ring1Angles.map((a) => {
            const p = ato(a, r1x, r1y);
            return (
              <G key={a}>
                <Circle cx={p.x} cy={p.y} r={16}  fill={primary}  opacity={0.07} />
                <Circle cx={p.x} cy={p.y} r={8}   fill={primary}  opacity={0.22} />
                <Circle cx={p.x} cy={p.y} r={4.5} fill={primary}  opacity={1.00} />
                <Circle cx={p.x} cy={p.y} r={2}   fill={core}     opacity={1.00} />
                <Circle cx={p.x} cy={p.y} r={0.9} fill="#FFFFFF"  opacity={1.00} />
              </G>
            );
          })}
        </AnimatedG>

        {/* ── Ring 2 — counter ring ── */}
        <AnimatedG origin={`${cx}, ${cy}`} rotation={d2 as any}>
          <Ellipse cx={cx} cy={cy} rx={r2x} ry={r2y}
            stroke={secondary} strokeWidth={0.9} fill="none" opacity={0.45} />
          {ringLines(ring2Angles, r2x, r2y, secondary)}
          {ring2Angles.map((a) => {
            const p = ato(a, r2x, r2y);
            return (
              <G key={a}>
                <Circle cx={p.x} cy={p.y} r={17}  fill={secondary} opacity={0.07} />
                <Circle cx={p.x} cy={p.y} r={9}   fill={secondary} opacity={0.22} />
                <Circle cx={p.x} cy={p.y} r={5.5} fill={secondary} opacity={1.00} />
                <Circle cx={p.x} cy={p.y} r={2.4} fill={core}      opacity={1.00} />
                <Circle cx={p.x} cy={p.y} r={1.0} fill="#FFFFFF"   opacity={1.00} />
              </G>
            );
          })}
        </AnimatedG>

        {/* ── Ring 3 — inner fast ring ── */}
        <AnimatedG origin={`${cx}, ${cy}`} rotation={d3 as any}>
          <Ellipse cx={cx} cy={cy} rx={r3x} ry={r3y}
            stroke={tertiary} strokeWidth={1.1} fill="none" opacity={0.50} />
          {ringLines(ring3Angles, r3x, r3y, tertiary)}
          {ring3Angles.map((a) => {
            const p = ato(a, r3x, r3y);
            return (
              <G key={a}>
                <Circle cx={p.x} cy={p.y} r={13}  fill={tertiary}  opacity={0.09} />
                <Circle cx={p.x} cy={p.y} r={7}   fill={tertiary}  opacity={0.25} />
                <Circle cx={p.x} cy={p.y} r={4}   fill={tertiary}  opacity={1.00} />
                <Circle cx={p.x} cy={p.y} r={1.7} fill={core}      opacity={1.00} />
                <Circle cx={p.x} cy={p.y} r={0.7} fill="#FFFFFF"   opacity={1.00} />
              </G>
            );
          })}
        </AnimatedG>

        {/* ── Soul Core ── */}
        <Circle cx={cx} cy={cy} r={coreR * 5.5} fill="url(#coreGrad)" opacity={0.06} />
        <Circle cx={cx} cy={cy} r={coreR * 3.8} fill={glow}    opacity={0.10} />
        <Circle cx={cx} cy={cy} r={coreR * 2.6} fill={glow}    opacity={0.18} />
        <Circle cx={cx} cy={cy} r={coreR * 1.8} fill={primary} opacity={0.35} />
        <Circle cx={cx} cy={cy} r={coreR * 1.3} fill={primary} opacity={0.70} />
        <Circle cx={cx} cy={cy} r={coreR}        fill={primary} opacity={1.00} />
        <Circle cx={cx} cy={cy} r={coreR * 0.65} fill={core}    opacity={1.00} />
        <Circle cx={cx} cy={cy} r={coreR * 0.32} fill="#FFFFFF" opacity={1.00} />

      </Svg>
    </Animated.View>
  );
}
