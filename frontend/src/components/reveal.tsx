"use client";
import { motion } from "motion/react";

export function Reveal({ children, delay = 0, className }: { children: React.ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-60px" }} transition={{ duration: 0.6, delay, ease: [0.2, 0.8, 0.2, 1] }}>
      {children}
    </motion.div>
  );
}

export function SpinningNeedle() {
  return (
    <motion.svg viewBox="0 0 200 200" className="size-full" aria-hidden initial={{ rotate: -40 }} animate={{ rotate: [-40, 18, -6, 4, 0] }} transition={{ duration: 2.4, ease: "easeOut" }}>
      <path d="M100 18 112 100 100 182 88 100Z" fill="var(--ink)" opacity=".1" />
      <path d="M100 18 112 100H88Z" fill="var(--accent)" />
      <circle cx="100" cy="100" r="7" fill="var(--surface)" stroke="var(--ink)" strokeWidth="2" />
    </motion.svg>
  );
}
