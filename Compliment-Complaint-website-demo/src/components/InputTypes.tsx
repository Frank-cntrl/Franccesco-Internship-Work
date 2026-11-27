"use client";

import { Video, Mic, Type } from "lucide-react";

const types = [
  {
    icon: Video,
    title: "Video Submissions",
    description:
      "Record yourself explaining the experience. Jotto transcribes the video and extracts key points, tone, and context automatically.",
    tag: "Coming soon",
  },
  {
    icon: Mic,
    title: "Audio Submissions",
    description:
      "Leave a voice message. Jotto converts speech to text using AI transcription, then processes it into a structured report.",
    tag: "Coming soon",
  },
  {
    icon: Type,
    title: "Text Submissions",
    description:
      "Type your feedback directly. No formatting needed — write naturally, and Jotto's AI handles the rest.",
    tag: "Available",
  },
];

export default function InputTypes() {
  return (
    <section id="input-types" className="py-24 relative">
      <div className="max-w-7xl mx-auto px-6">
        <div className="text-center mb-16">
          <h2 className="text-3xl sm:text-4xl font-bold mb-4 text-white">
            Submit <span className="gradient-text">Your Way</span>
          </h2>
          <p className="text-white/60 max-w-2xl mx-auto">
            Video, audio, or text — use whatever feels natural. Jotto handles
            every format.
          </p>
        </div>

        <div className="grid sm:grid-cols-3 gap-6 max-w-4xl mx-auto">
          {types.map((t, i) => (
            <div
              key={i}
              className="glass-card glass-card-hover p-6 transition-all duration-300 group"
            >
              <div
                className="w-12 h-12 rounded-xl bg-[#00E5FF] flex items-center justify-center mb-5 group-hover:scale-105 transition-transform"
              >
                <t.icon className="w-6 h-6 text-[#112F4D]" />
              </div>
              <h3 className="text-lg font-semibold mb-2 text-white">{t.title}</h3>
              <p className="text-sm text-white/60 leading-relaxed mb-4">
                {t.description}
              </p>
              <span
                className={`inline-block text-xs px-2.5 py-1 rounded-full ${
                  t.tag === "Available"
                    ? "bg-[#00E5FF]/10 text-[#00E5FF] border border-[#00E5FF]/20"
                    : "bg-[#175D83]/20 text-white/50 border border-[#175D83]/30"
                }`}
              >
                {t.tag}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
