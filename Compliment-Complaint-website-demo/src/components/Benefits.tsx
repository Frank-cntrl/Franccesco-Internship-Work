"use client";

import {
  Eye,
  Zap,
  ArrowUpRight,
  FileCheck,
  Brain,
} from "lucide-react";

const benefits = [
  {
    icon: Eye,
    title: "Clearer Feedback",
    description:
      "No more deciphering rambling messages. Every report is structured and easy to understand.",
  },
  {
    icon: Zap,
    title: "Faster Internal Review",
    description:
      "Teams spend less time reading and more time acting. Reports are scan-ready in seconds.",
  },
  {
    icon: ArrowUpRight,
    title: "Better Routing",
    description:
      "AI identifies the right team or department so feedback reaches the people who can act on it.",
  },
  {
    icon: FileCheck,
    title: "Professional Reports",
    description:
      "Even the most emotional or unstructured input becomes a polished, professional document.",
  },
  {
    icon: Brain,
    title: "Handles Any Input",
    description:
      "Messy, emotional, or unstructured — Jotto's AI works with all types of raw submissions.",
  },
];

export default function Benefits() {
  return (
    <section id="benefits" className="py-24 relative">
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[500px] rounded-full bg-[#175D83]/10 blur-[120px] pointer-events-none" />

      <div className="max-w-7xl mx-auto px-6">
        <div className="text-center mb-16">
          <h2 className="text-3xl sm:text-4xl font-bold mb-4 text-white">
            Why It <span className="gradient-text-warm">Matters</span>
          </h2>
          <p className="text-white/60 max-w-2xl mx-auto">
            Better feedback processing means better outcomes for everyone.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6 max-w-5xl mx-auto">
          {benefits.map((b, i) => (
            <div
              key={i}
              className={`glass-card glass-card-hover p-6 transition-all duration-300 ${
                i === benefits.length - 1 && benefits.length % 3 !== 0
                  ? "sm:col-span-2 lg:col-span-1"
                  : ""
              }`}
            >
              <div className="w-10 h-10 rounded-lg bg-[#175D83]/30 border border-[#175D83]/50 flex items-center justify-center mb-4">
                <b.icon className="w-5 h-5 text-[#00E5FF]" />
              </div>
              <h3 className="text-base font-semibold mb-2 text-white">{b.title}</h3>
              <p className="text-sm text-white/60 leading-relaxed">
                {b.description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
