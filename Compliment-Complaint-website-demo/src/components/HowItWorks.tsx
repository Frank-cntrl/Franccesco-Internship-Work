"use client";

import {
  Send,
  Mic,
  BrainCircuit,
  FileText,
} from "lucide-react";

const steps = [
  {
    icon: Send,
    title: "Submit via Jotto",
    description: "A user opens Jotto and starts a new feedback submission — complaint or compliment.",
  },
  {
    icon: Mic,
    title: "Capture Input",
    description: "Record a video, audio clip, or type out your thoughts. Any format works.",
  },
  {
    icon: BrainCircuit,
    title: "AI Refines It",
    description: "Jotto's AI processes the raw input — transcribing, analyzing tone, and structuring key points.",
  },
  {
    icon: FileText,
    title: "Structured Report",
    description: "A concise, professional report is generated — ready for the right team to review and act on.",
  },
];

export default function HowItWorks() {
  return (
    <section id="how-it-works" className="py-24 relative">
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[800px] h-[400px] rounded-full bg-[#175D83]/10 blur-[100px] pointer-events-none" />
      <div className="max-w-7xl mx-auto px-6">
        <div className="text-center mb-16">
          <h2 className="text-3xl sm:text-4xl font-bold mb-4 text-white">
            How It <span className="gradient-text">Works</span>
          </h2>
          <p className="text-white/60 max-w-2xl mx-auto">
            Four simple steps from raw emotion to a polished, actionable report.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {steps.map((step, i) => (
            <div key={i} className="relative group">
              {/* Connector line */}
              {i < steps.length - 1 && (
                <div className="hidden lg:block absolute top-10 left-[calc(100%+0px)] w-full h-px bg-gradient-to-r from-[#175D83]/30 to-transparent z-0" />
              )}
              <div className="glass-card glass-card-hover p-6 h-full transition-all duration-300 relative z-10">
                <div className="flex items-center gap-3 mb-4">
                  <div
                    className="w-10 h-10 rounded-xl bg-[#00E5FF] flex items-center justify-center shrink-0"
                  >
                    <step.icon className="w-5 h-5 text-[#112F4D]" />
                  </div>
                  <span className="text-xs font-mono text-white/40">
                    Step {i + 1}
                  </span>
                </div>
                <h3 className="text-lg font-semibold mb-2 text-white">{step.title}</h3>
                <p className="text-sm text-white/60 leading-relaxed">
                  {step.description}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
