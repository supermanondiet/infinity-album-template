import React, { useEffect, useState, useMemo } from 'react';
import { motion, MotionValue, useTransform, useMotionValue, useSpring } from 'framer-motion';
import { COARSE, REDUCED_MOTION } from '../device';

interface ParticleData {
  id: number;
  top: number;
  left: number;
  size: number;
  depth: number;
  blur: number;
}

interface BackgroundParticlesProps {
  scrollX: MotionValue<number>;
  isDragging?: boolean;
}

export const BackgroundParticles: React.FC<BackgroundParticlesProps> = React.memo(({ scrollX, isDragging }) => {
  const [particles, setParticles] = useState<ParticleData[]>([]);
  
  const mouseX = useMotionValue(50);
  const mouseY = useMotionValue(50);
  
  const springConfig = { stiffness: 40, damping: 25 };
  const smoothMouseX = useSpring(mouseX, springConfig);
  const smoothMouseY = useSpring(mouseY, springConfig);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      mouseX.set((e.clientX / window.innerWidth) * 100);
      mouseY.set((e.clientY / window.innerHeight) * 100);
    };

    window.addEventListener('mousemove', handleMouseMove);
    
    // Each mote is a composited layer, and each blurred one is its own filter
    // pass. At a couple of pixels across and a fifth of an inch of opacity the
    // blur is not perceptible on a phone anyway — it is pure cost, so a phone
    // gets a tenth of the dust and none of the blur.
    //
    // And none at all for anyone who has asked for less motion. Dust drifting
    // in parallax against the wall is the single most obviously moving thing on
    // screen when nothing is being dragged; the album is no worse without it.
    const count = REDUCED_MOTION ? 0 : COARSE ? 10 : 35;
    const newParticles = Array.from({ length: count }).map((_, i) => {
      const depth = Math.random() * 3.8 + 0.2;
      return {
        id: i,
        left: Math.random() * 100,
        top: Math.random() * 100,
        size: (depth * 1.4) + (Math.random() * 2),
        depth,
        blur: COARSE ? 0 : Math.max(0, (4 - depth) * 0.7),
      };
    });
    setParticles(newParticles);

    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, []);

  return (
    <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
      {/* Blending is a backdrop readback the compositor cannot fast-path. On a
          phone this tile is doing the same job the grain overlay already does. */}
      {/* One layer either way; only the blend mode is expensive, and only that
          is dropped on a phone. The opacity goes up to carry more of the paper
          now that it is compositing normally rather than multiplying. */}
      <div className={`absolute inset-0 bg-[url('/textures/cream-paper.png')] z-10 pointer-events-none ${COARSE ? 'opacity-[0.14]' : 'opacity-[0.15] mix-blend-multiply'}`}></div>
      <motion.div 
        animate={{ opacity: isDragging ? 0.3 : 1 }}
        transition={{ duration: 1.5 }}
        className="absolute inset-0"
      >
        {particles.map((p) => (
          <Particle 
            key={p.id} 
            data={p} 
            scrollX={scrollX} 
            mouseX={smoothMouseX} 
            mouseY={smoothMouseY} 
          />
        ))}
      </motion.div>
    </div>
  );
});

const Particle: React.FC<{ 
  data: ParticleData; 
  scrollX: MotionValue<number>;
  mouseX: MotionValue<number>;
  mouseY: MotionValue<number>;
}> = ({ data, scrollX, mouseX, mouseY }) => {
  // The callback parameters need annotating: without them the motion value's
  // type widens and the arithmetic below has been failing the type checker
  // since long before I got here, silently, because vite build does not run it.
  const baseScrollX = useTransform(scrollX, (v: number) => v * data.depth * 75);

  const rippleX = useTransform(mouseX, (mX: number) => {
    const dx = data.left - mX;
    const distance = Math.abs(dx);
    const radius = 15; 
    if (distance < radius) {
      const strength = (1 - distance / radius) * (data.depth * 0.6);
      return dx > 0 ? strength : -strength;
    }
    return 0;
  });

  const rippleY = useTransform(mouseY, (mY: number) => {
    const dy = data.top - mY;
    const distance = Math.abs(dy);
    const radius = 15;
    if (distance < radius) {
      const strength = (1 - distance / radius) * (data.depth * 0.6);
      return dy > 0 ? strength : -strength;
    }
    return 0;
  });

  const finalX = useTransform([baseScrollX, rippleX], ([sX, rX]) => (sX as number) + (rX as number));
  const baseOpacity = Math.min(0.25, data.depth * 0.07);

  return (
    <motion.div
      style={{
        position: 'absolute',
        top: `${data.top}vh`,
        left: `${data.left}vw`,
        width: data.size,
        height: data.size,
        x: finalX,
        y: rippleY,
        ...(data.blur > 0 ? { filter: `blur(${data.blur}px)` } : null),
        opacity: baseOpacity,
        background: 'rgba(0,0,0,0.12)',
        borderRadius: '50%',
        willChange: 'transform'
      }}
      animate={{
        translateY: [0, -8, 0],
      }}
      transition={{
        translateY: {
          duration: 5 + Math.random() * 5,
          repeat: Infinity,
          ease: "easeInOut"
        }
      }}
    />
  );
};