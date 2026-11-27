"use client";

import { ArrowRight, Sparkles } from "lucide-react";

export default function Hero() {
  return (
    <section id="examples" className="relative py-24 overflow-hidden">
      {/* Background gradient orbs */}
      <div className="absolute top-[-20%] left-[-10%] w-[600px] h-[600px] rounded-full bg-[#175D83]/15 blur-[120px] pointer-events-none" />
      <div className="absolute bottom-[-20%] right-[-10%] w-[500px] h-[500px] rounded-full bg-[#00E5FF]/10 blur-[120px] pointer-events-none" />

      <div className="max-w-7xl mx-auto px-6 pt-24 pb-16 w-full grid lg:grid-cols-2 gap-12 items-center">
        {/* Left: Copy */}
        <div className="max-w-xl">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#00E5FF]/10 border border-[#00E5FF]/20 text-[#00E5FF] text-xs font-medium mb-6">
            <Sparkles className="w-3.5 h-3.5" />
            AI-Powered Feedback Processing
          </div>
          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight leading-[1.1] mb-6 text-white">
            Turn raw feedback into{" "}
            <span className="gradient-text">actionable reports</span>
          </h1>
          <p className="text-lg text-white/60 leading-relaxed mb-8">
            Submit complaints or compliments through video, audio, or text.
            Jotto&apos;s AI transforms messy, emotional input into clear,
            structured reports — ready for the right team to act on.
          </p>
          <div className="flex flex-wrap gap-4">
            <a
              href="#demo"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#00E5FF] text-[#112F4D] font-medium hover:bg-[#00E5FF]/80 transition-all animate-pulse-glow"
            >
              See Demo
              <ArrowRight className="w-4 h-4" />
            </a>
            <a
              href="#how-it-works"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl border border-[#175D83]/50 text-white/80 font-medium hover:bg-[#175D83]/20 transition-all"
            >
              How It Works
            </a>
          </div>
        </div>

        {/* Right: Mock UI Preview */}
        <div className="hidden lg:block">
          <div className="glass-card p-6 glow-purple">
            <div className="flex items-center gap-2 mb-4">
              <div className="w-3 h-3 rounded-full bg-red-500/60" />
              <div className="w-3 h-3 rounded-full bg-yellow-500/60" />
              <div className="w-3 h-3 rounded-full bg-green-500/60" />
              <span className="text-xs text-white/40 ml-2 font-mono">
                jotto — report preview
              </span>
            </div>
            <div className="space-y-3 text-sm font-mono">
              <div className="flex gap-3">
                <span className="text-[#00E5FF] shrink-0">Type:</span>
                <span className="text-white/80">Complaint</span>
              </div>
              <div className="flex gap-3">
                <span className="text-[#00E5FF] shrink-0">Summary:</span>
                <span className="text-white/80">
                  Customer reports delayed service, cold food, and lack of staff
                  follow-up.
                </span>
              </div>
              <div>
                <span className="text-[#00E5FF]">Key Issues:</span>
                <ul className="mt-1.5 ml-4 space-y-1 text-white/60">
                  <li className="flex items-start gap-2">
                    <span className="text-[#00E5FF]/70 mt-0.5">&rarr;</span>
                    40-minute wait for order
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-[#00E5FF]/70 mt-0.5">&rarr;</span>
                    Food served cold
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-[#00E5FF]/70 mt-0.5">&rarr;</span>
                    No staff check-in
                  </li>
                </ul>
              </div>
              <div className="flex gap-3">
                <span className="text-[#00E5FF] shrink-0">Tone:</span>
                <span className="text-amber-300/80">Frustrated but constructive</span>
              </div>
              <div className="flex gap-3">
                <span className="text-[#00E5FF] shrink-0">Route to:</span>
                <span className="text-emerald-300/80">
                  Restaurant manager
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
