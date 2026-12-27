"use client";

import { motion } from "framer-motion";

import { pageVariants } from "@/lib/motion";

/**
 * Remounts whenever the route segment changes, giving every page a consistent
 * enter transition (fade + slight rise + gentle scale). Server Components stay
 * the children, so only the outer wrapper is animated on the client.
 */
export function PageTransition({ children }: { children: React.ReactNode }) {
  return (
    <motion.div
      variants={pageVariants}
      initial="initial"
      animate="animate"
      style={{ willChange: "transform, opacity" }}
    >
      {children}
    </motion.div>
  );
}
